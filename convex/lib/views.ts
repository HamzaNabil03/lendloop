import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { todayUtc } from "./dates";

/** Other neighbors see a first name only, never an email or full name. */
export function firstName(user: Doc<"users"> | null): string {
  if (user === null) return "A neighbor";
  return user.name.trim().split(/\s+/)[0] || "A neighbor";
}

/** Never write to an address its owner has not confirmed. */
export function canEmail(user: Doc<"users">): boolean {
  return user.email !== "" && user.emailVerified !== false;
}

export type ToolStatus = "available" | "on loan" | "reserved";

/** Approved loans that have not been returned yet, for one tool. */
export async function activeLoansForTool(ctx: QueryCtx, toolId: Id<"tools">) {
  return await ctx.db
    .query("loans")
    .withIndex("by_tool_and_status", (q) =>
      q.eq("toolId", toolId).eq("status", "approved"),
    )
    .collect();
}

/** Requests for one tool that its owner has not decided on yet. */
export async function pendingLoansForTool(ctx: QueryCtx, toolId: Id<"tools">) {
  return await ctx.db
    .query("loans")
    .withIndex("by_tool_and_status", (q) =>
      q.eq("toolId", toolId).eq("status", "pending"),
    )
    .collect();
}

export function statusFromLoans(
  active: Doc<"loans">[],
  today: string = todayUtc(),
): ToolStatus {
  if (active.some((loan) => loan.startDate <= today)) return "on loan";
  if (active.length > 0) return "reserved";
  return "available";
}

/** The latest automation activity on a loan, for the "Reminder sent…" line. */
export async function recentActivity(ctx: QueryCtx, loanId: Id<"loans">) {
  const events = await ctx.db
    .query("automationEvents")
    .withIndex("by_loan", (q) => q.eq("loanId", loanId))
    .order("desc")
    .take(3);
  return events.map((event) => ({
    kind: event.kind,
    status: event.status,
    channel: event.channel ?? null,
    at: event.at,
  }));
}
