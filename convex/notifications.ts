import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  env,
  internalAction,
  internalMutation,
  internalQuery,
  type MutationCtx,
} from "./_generated/server";
import { signHex } from "./lib/hmac";
import { canEmail, firstName } from "./lib/views";

type LoanEvent =
  | "request.created"
  | "request.approved"
  | "request.declined"
  | "request.cancelled"
  | "loan.returned";

/** Delay before retry n (1-based). After the last one the delivery is failed. */
const RETRY_DELAYS_MS = [60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000];
const REQUEST_TIMEOUT_MS = 10_000;

/** An attempt this far past due did not just run late: it died. */
const ATTEMPT_GRACE_MS = 5 * 60_000;
/** How long n8n has to report the email after accepting the event. */
const CONFIRMATION_TIMEOUT_MS = 30 * 60_000;
const SWEEP_BATCH = 100;

/** Answers that say the request itself is wrong. Repeating it cannot help. */
const PERMANENT_STATUSES = new Set([400, 413, 422]);

/** Ids and reasons only: never names, addresses or the payload. */
function logProblem(event: string, row: Doc<"outbox">, error: string): void {
  console.error(
    JSON.stringify({ event, eventId: row.eventId, attempts: row.attempts, error }),
  );
}

/**
 * Records "this loan changed" in the same transaction as the change itself
 * and schedules the webhook. Call from mutations only.
 */
export async function enqueueLoanEvent(
  ctx: MutationCtx,
  loanId: Id<"loans">,
  event: LoanEvent,
): Promise<void> {
  const eventId = `${loanId}:${event}`;
  const existing = await ctx.db
    .query("outbox")
    .withIndex("by_event_id", (q) => q.eq("eventId", eventId))
    .unique();
  if (existing !== null) return;
  const outboxId = await ctx.db.insert("outbox", {
    loanId,
    event,
    eventId,
    status: "pending",
    attempts: 0,
    checkAt: Date.now(),
  });
  await ctx.scheduler.runAfter(0, internal.notifications.deliver, { outboxId });
}

/**
 * Builds the webhook body. Data minimization: the workflow gets the one
 * recipient it has to notify and the facts for the message, nothing more.
 * No user ids, no second email address, no descriptions.
 */
export const getDelivery = internalQuery({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, { outboxId }) => {
    const row = await ctx.db.get("outbox", outboxId);
    if (row === null || row.status !== "pending") return null;
    const loan = await ctx.db.get("loans", row.loanId);
    if (loan === null) return null;
    const owner = await ctx.db.get("users", loan.ownerId);
    const borrower = await ctx.db.get("users", loan.borrowerId);

    // The owner hears about new and cancelled requests; the borrower hears
    // about decisions and the confirmed return.
    const toOwner =
      row.event === "request.created" || row.event === "request.cancelled";
    const recipient = toOwner ? owner : borrower;
    const actor = toOwner ? borrower : owner;
    if (recipient === null || !canEmail(recipient)) return null;

    return {
      eventId: row.eventId,
      // Automatic retries share this id, so n8n handles the event once. A
      // redelivery an admin asked for gets a new one.
      deliveryId: row.redeliveries
        ? `${row.eventId}#${row.redeliveries}`
        : row.eventId,
      event: row.event,
      loan: {
        id: loan._id,
        toolName: loan.toolName,
        startDate: loan.startDate,
        endDate: loan.endDate,
      },
      recipient: { name: firstName(recipient), email: recipient.email },
      actorName: firstName(actor),
    };
  },
});

/** Sends one signed webhook to n8n and records how it went. */
export const deliver = internalAction({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, { outboxId }): Promise<void> => {
    const payload = await ctx.runQuery(internal.notifications.getDelivery, {
      outboxId,
    });
    if (payload === null) {
      await ctx.runMutation(internal.notifications.recordResult, {
        outboxId,
        outcome: "skipped",
        error: "Nothing to deliver (already handled, or recipient has no email).",
      });
      return;
    }

    const url = env.N8N_WEBHOOK_URL;
    const secret = env.CONVEX_TO_N8N_SECRET;
    if (!url) {
      await ctx.runMutation(internal.notifications.recordResult, {
        outboxId,
        outcome: "skipped",
        error: "N8N_WEBHOOK_URL is not set.",
      });
      return;
    }
    // n8n is meant to be used but cannot be. That is an outage, not a choice.
    if (!secret) {
      await ctx.runMutation(internal.notifications.recordResult, {
        outboxId,
        outcome: "error",
        error: "CONVEX_TO_N8N_SECRET is not set.",
      });
      return;
    }

    // `sentAt` travels inside the signed body, so the receiver can reject
    // old deliveries. The signature covers the exact bytes of the body
    // (the same scheme as GitHub's X-Hub-Signature-256).
    const body = JSON.stringify({
      ...payload,
      sentAt: Math.floor(Date.now() / 1000),
    });
    const signature = await signHex(secret, body);

    let error: string | undefined;
    let permanent = false;
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-LendLoop-Signature": `sha256=${signature}`,
        },
        body,
        // The body names a person. It goes to the configured URL or nowhere.
        redirect: "manual",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) {
        error = `n8n answered HTTP ${response.status}`;
        permanent = PERMANENT_STATUSES.has(response.status);
      }
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "Network error";
    }

    await ctx.runMutation(internal.notifications.recordResult, {
      outboxId,
      outcome:
        error === undefined ? "delivered" : permanent ? "rejected" : "error",
      error,
    });
  },
});

/** Gives up on an event and makes that visible on the loan. */
async function fail(
  ctx: MutationCtx,
  row: Doc<"outbox">,
  error: string,
): Promise<void> {
  logProblem("outbox.failed", row, error);
  await ctx.db.patch("outbox", row._id, {
    status: "failed",
    attempts: row.attempts,
    lastError: error,
    checkAt: Date.now(),
  });
  const logged = await ctx.db
    .query("automationEvents")
    .withIndex("by_key", (q) => q.eq("idempotencyKey", row.eventId))
    .unique();
  if (logged === null) {
    await ctx.db.insert("automationEvents", {
      loanId: row.loanId,
      kind: "request_notification",
      idempotencyKey: row.eventId,
      status: "failed",
      detail: error.slice(0, 200),
      at: Date.now(),
    });
  }
}

/** Counts a failed attempt, then schedules the next one or gives up. */
async function retryOrFail(
  ctx: MutationCtx,
  row: Doc<"outbox">,
  error: string,
): Promise<void> {
  const attempts = row.attempts + 1;
  const delay = RETRY_DELAYS_MS[attempts - 1];
  if (delay === undefined) {
    await fail(ctx, { ...row, attempts }, error);
    return;
  }
  await ctx.db.patch("outbox", row._id, {
    attempts,
    lastError: error,
    checkAt: Date.now() + delay,
  });
  await ctx.scheduler.runAfter(delay, internal.notifications.deliver, {
    outboxId: row._id,
  });
}

export const recordResult = internalMutation({
  args: {
    outboxId: v.id("outbox"),
    outcome: v.union(
      v.literal("delivered"),
      v.literal("skipped"),
      v.literal("error"),
      v.literal("rejected"),
    ),
    error: v.optional(v.string()),
  },
  handler: async (ctx, { outboxId, outcome, error }) => {
    const row = await ctx.db.get("outbox", outboxId);
    // Not pending any more: n8n's own report got here first. It knows better.
    if (row === null || row.status !== "pending") return;

    switch (outcome) {
      case "delivered":
        await ctx.db.patch("outbox", outboxId, {
          status: "delivered",
          lastError: undefined,
          checkAt: Date.now() + CONFIRMATION_TIMEOUT_MS,
        });
        return;
      case "skipped":
        await ctx.db.patch("outbox", outboxId, { status: "skipped", lastError: error });
        return;
      case "rejected":
        await fail(
          ctx,
          { ...row, attempts: row.attempts + 1 },
          error ?? "n8n rejected the event.",
        );
        return;
      case "error":
        await retryOrFail(ctx, row, error ?? "Unknown error");
    }
  },
});

/**
 * Safety net, run by convex/crons.ts. Convex runs a scheduled action at most
 * once, so an attempt that dies (a crash, a deploy) leaves its row pending with
 * nothing scheduled. And n8n can accept an event and then go down before it
 * sends the email. Neither may go unnoticed.
 */
export const sweep = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const stuck = await ctx.db
      .query("outbox")
      .withIndex("by_status_and_check", (q) =>
        q.eq("status", "pending").lt("checkAt", now - ATTEMPT_GRACE_MS),
      )
      .take(SWEEP_BATCH);
    for (const row of stuck) {
      await retryOrFail(ctx, row, "The delivery attempt never finished.");
    }

    const unconfirmed = await ctx.db
      .query("outbox")
      .withIndex("by_status_and_check", (q) =>
        // The lower bound leaves out rows from before `checkAt` existed.
        q.eq("status", "delivered").gt("checkAt", 0).lt("checkAt", now),
      )
      .take(SWEEP_BATCH);
    for (const row of unconfirmed) {
      await fail(ctx, row, "n8n accepted the event but never confirmed the email.");
    }
    return { retried: stuck.length, unconfirmed: unconfirmed.length };
  },
});

/** Starts over with a failed event. Callers check who is asking. */
export async function redeliverEvent(
  ctx: MutationCtx,
  row: Doc<"outbox">,
): Promise<void> {
  await ctx.db.patch("outbox", row._id, {
    status: "pending",
    attempts: 0,
    redeliveries: (row.redeliveries ?? 0) + 1,
    checkAt: Date.now(),
  });
  await ctx.scheduler.runAfter(0, internal.notifications.deliver, {
    outboxId: row._id,
  });
}
