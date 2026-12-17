import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { MAX_REQUESTS_PER_DAY } from "./constants";
import { forbidden, invalid, notFound, requireAdmin, requireUser } from "./lib/auth";
import { assertValidRange, heldRange, rangesOverlap, todayUtc } from "./lib/dates";
import {
  activeLoansForTool,
  firstName,
  pendingLoansForTool,
  recentActivity,
} from "./lib/views";
import { enqueueLoanEvent } from "./notifications";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Throws when an approved loan keeps the tool away during these dates. */
async function assertToolIsFree(
  ctx: QueryCtx,
  toolId: Id<"tools">,
  range: { startDate: string; endDate: string },
): Promise<void> {
  const active = await activeLoansForTool(ctx, toolId);
  if (active.some((loan) => rangesOverlap(loan, range))) {
    invalid("The tool is already booked: an approved loan overlaps these dates.");
  }
  if (active.some((loan) => rangesOverlap(heldRange(loan), range))) {
    invalid("The tool has not been returned yet. Try again once it is back.");
  }
}

async function toView(
  ctx: QueryCtx,
  loan: Doc<"loans">,
  counterpart: "owner" | "borrower",
) {
  const other = await ctx.db.get(
    "users", counterpart === "owner" ? loan.ownerId : loan.borrowerId,
  );
  return {
    _id: loan._id,
    toolName: loan.toolName,
    startDate: loan.startDate,
    endDate: loan.endDate,
    status: loan.status,
    overdue: loan.status === "approved" && loan.endDate < todayUtc(),
    counterpartName: firstName(other),
    counterpartTrusted: other?.trustedLender ?? false,
    activity: await recentActivity(ctx, loan._id),
  };
}

/** Requests I made to borrow other people's tools. */
export const myRequests = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", me._id))
      .order("desc")
      .collect();
    return await Promise.all(loans.map((loan) => toView(ctx, loan, "owner")));
  },
});

/** Requests other people made for my tools. */
export const incoming = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_owner", (q) => q.eq("ownerId", me._id))
      .order("desc")
      .collect();
    return await Promise.all(loans.map((loan) => toView(ctx, loan, "borrower")));
  },
});

/** Admin: every loan with both parties. */
export const listAll = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const loans = await ctx.db.query("loans").order("desc").take(200);
    return await Promise.all(
      loans.map(async (loan) => {
        const view = await toView(ctx, loan, "borrower");
        return {
          ...view,
          borrowerName: view.counterpartName,
          ownerName: firstName(await ctx.db.get("users", loan.ownerId)),
        };
      }),
    );
  },
});

export const request = mutation({
  args: { toolId: v.id("tools"), startDate: v.string(), endDate: v.string() },
  handler: async (ctx, { toolId, startDate, endDate }) => {
    const me = await requireUser(ctx);
    assertValidRange(startDate, endDate);

    const tool = await ctx.db.get("tools", toolId);
    if (tool === null) notFound("That listing no longer exists.");
    if (tool.ownerId === me._id) invalid("You cannot borrow your own tool.");

    const range = { startDate, endDate };
    await assertToolIsFree(ctx, toolId, range);
    const pending = await pendingLoansForTool(ctx, toolId);
    if (pending.some((l) => l.borrowerId === me._id && rangesOverlap(l, range))) {
      invalid("You already have a pending request for these dates.");
    }

    // Cancelled requests count too: each one has already emailed an owner.
    const recent = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) =>
        q.eq("borrowerId", me._id).gt("_creationTime", Date.now() - DAY_MS),
      )
      .take(MAX_REQUESTS_PER_DAY);
    if (recent.length >= MAX_REQUESTS_PER_DAY) {
      invalid(
        `You can send at most ${MAX_REQUESTS_PER_DAY} requests a day. Try again tomorrow.`,
      );
    }

    const loanId = await ctx.db.insert("loans", {
      toolId,
      toolName: tool.name,
      ownerId: tool.ownerId,
      borrowerId: me._id,
      startDate,
      endDate,
      status: "pending",
    });
    await enqueueLoanEvent(ctx, loanId, "request.created");
    return loanId;
  },
});

/** The tool's owner approves or declines a pending request. */
export const decide = mutation({
  args: {
    loanId: v.id("loans"),
    decision: v.union(v.literal("approved"), v.literal("declined")),
  },
  handler: async (ctx, { loanId, decision }) => {
    const me = await requireUser(ctx);
    const loan = await ctx.db.get("loans", loanId);
    if (loan === null) notFound("That request no longer exists.");
    // Not even an admin decides on someone else's tool.
    if (loan.ownerId !== me._id) {
      forbidden("Only the tool's owner can decide on this request.");
    }
    if (loan.status !== "pending") invalid("This request was already handled.");

    if (decision === "approved") {
      if (loan.endDate < todayUtc()) {
        invalid("These dates have already passed. Decline the request instead.");
      }
      // Re-check inside the transaction: another request may have been
      // approved since this one was made.
      await assertToolIsFree(ctx, loan.toolId, loan);
    }

    await ctx.db.patch("loans", loanId, { status: decision, decidedAt: Date.now() });
    await enqueueLoanEvent(
      ctx,
      loanId,
      decision === "approved" ? "request.approved" : "request.declined",
    );
  },
});

/** The borrower withdraws a request that has not been decided yet. */
export const cancel = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const me = await requireUser(ctx);
    const loan = await ctx.db.get("loans", loanId);
    if (loan === null) notFound("That request no longer exists.");
    if (loan.borrowerId !== me._id) forbidden("This is not your request.");
    if (loan.status !== "pending") invalid("Only pending requests can be cancelled.");
    await ctx.db.patch("loans", loanId, { status: "cancelled", decidedAt: Date.now() });
    await enqueueLoanEvent(ctx, loanId, "request.cancelled");
  },
});

/** The owner confirms the tool came back. */
export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const me = await requireUser(ctx);
    const loan = await ctx.db.get("loans", loanId);
    if (loan === null) notFound("That loan no longer exists.");
    if (loan.ownerId !== me._id) {
      forbidden("Only the tool's owner can mark it returned.");
    }
    if (loan.status !== "approved") invalid("Only an approved loan can be returned.");
    await ctx.db.patch("loans", loanId, { status: "returned", returnedAt: Date.now() });
    await enqueueLoanEvent(ctx, loanId, "loan.returned");
  },
});
