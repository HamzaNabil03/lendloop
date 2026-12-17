// Functions behind the HTTP endpoints that n8n calls. All internal: the only
// way in is convex/http.ts, which checks the request signature first.

import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { daysBetween, todayUtc } from "./lib/dates";
import { canEmail, firstName } from "./lib/views";

// Loans already reminded today do not count towards this.
const MAX_REMINDERS_PER_RUN = 500;

const resultStatus = v.union(v.literal("sent"), v.literal("failed"));

type WriteResult =
  | { ok: true; recorded: boolean }
  | { ok: false; reason: string };

/**
 * Approved loans past their end date that have not had a successful
 * reminder today. Returns only what the reminder message needs.
 */
export const overdueLoans = internalQuery({
  args: {},
  handler: async (ctx) => {
    const today = todayUtc();
    const overdue = ctx.db
      .query("loans")
      .withIndex("by_status_and_end", (q) =>
        q.eq("status", "approved").lt("endDate", today),
      );

    const due = [];
    for await (const loan of overdue) {
      const idempotencyKey = `${loan._id}:overdue:${today}`;
      const already = await ctx.db
        .query("automationEvents")
        .withIndex("by_key", (q) => q.eq("idempotencyKey", idempotencyKey))
        .unique();
      if (already?.status === "sent") continue;

      const borrower = await ctx.db.get("users", loan.borrowerId);
      if (borrower === null || !canEmail(borrower)) continue;
      // Say so instead of silently leaving the rest without a reminder.
      if (due.length === MAX_REMINDERS_PER_RUN) {
        return { date: today, loans: due, hasMore: true };
      }
      due.push({
        loanId: loan._id,
        idempotencyKey,
        toolName: loan.toolName,
        dueDate: loan.endDate,
        daysOverdue: daysBetween(loan.endDate, today),
        borrowerName: firstName(borrower),
        borrowerEmail: borrower.email,
      });
    }
    return { date: today, loans: due, hasMore: false };
  },
});

/**
 * n8n reports the outcome of one reminder. Idempotent: the key is
 * `${loanId}:overdue:${date}`, so a retried call or a second run on the same
 * day never creates a second record.
 */
export const recordReminder = internalMutation({
  args: {
    loanId: v.string(),
    idempotencyKey: v.string(),
    status: resultStatus,
    channel: v.optional(v.string()),
    detail: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<WriteResult> => {
    const loanId = ctx.db.normalizeId("loans", args.loanId);
    if (loanId === null) return { ok: false, reason: "Unknown loan." };
    const loan = await ctx.db.get("loans", loanId);
    if (loan === null) return { ok: false, reason: "Unknown loan." };

    // The key must be for this loan and for today or yesterday (a run that
    // crosses midnight). Anything else was not issued by overdueLoans.
    const today = todayUtc();
    const yesterday = todayUtc(Date.now() - 24 * 60 * 60 * 1000);
    const allowed = [today, yesterday].map((d) => `${loanId}:overdue:${d}`);
    if (!allowed.includes(args.idempotencyKey)) {
      return { ok: false, reason: "Key does not match this loan and date." };
    }

    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_key", (q) => q.eq("idempotencyKey", args.idempotencyKey))
      .unique();
    if (existing !== null) {
      // A later success replaces an earlier failure; everything else is a repeat.
      if (existing.status === "failed" && args.status === "sent") {
        await ctx.db.patch("automationEvents", existing._id, {
          status: "sent",
          channel: args.channel,
          detail: undefined,
          at: Date.now(),
        });
        return { ok: true, recorded: true };
      }
      return { ok: true, recorded: false };
    }

    await ctx.db.insert("automationEvents", {
      loanId,
      kind: "overdue_reminder",
      idempotencyKey: args.idempotencyKey,
      status: args.status,
      channel: args.channel,
      detail: args.detail?.slice(0, 200),
      at: Date.now(),
    });
    return { ok: true, recorded: true };
  },
});

/**
 * n8n reports that a request notification went out (or failed in the
 * workflow). The eventId must be one this app actually emitted.
 */
export const recordNotification = internalMutation({
  args: {
    eventId: v.string(),
    status: resultStatus,
    channel: v.optional(v.string()),
    detail: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<WriteResult> => {
    const emitted = await ctx.db
      .query("outbox")
      .withIndex("by_event_id", (q) => q.eq("eventId", args.eventId))
      .unique();
    if (emitted === null) return { ok: false, reason: "Unknown event." };
    // n8n may report before `deliver` has recorded the 200, so any state but
    // confirmed moves on. A late "failed" never undoes a confirmed email.
    if (emitted.status !== "confirmed") {
      await ctx.db.patch("outbox", emitted._id, {
        status: args.status === "sent" ? "confirmed" : "failed",
        lastError: args.status === "sent" ? undefined : args.detail?.slice(0, 200),
      });
    }

    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_key", (q) => q.eq("idempotencyKey", args.eventId))
      .unique();
    if (existing !== null) {
      if (existing.status === "failed" && args.status === "sent") {
        await ctx.db.patch("automationEvents", existing._id, {
          status: "sent",
          channel: args.channel,
          detail: undefined,
          at: Date.now(),
        });
        return { ok: true, recorded: true };
      }
      return { ok: true, recorded: false };
    }

    await ctx.db.insert("automationEvents", {
      loanId: emitted.loanId,
      kind: "request_notification",
      idempotencyKey: args.eventId,
      status: args.status,
      channel: args.channel,
      detail: args.detail?.slice(0, 200),
      at: Date.now(),
    });
    return { ok: true, recorded: true };
  },
});
