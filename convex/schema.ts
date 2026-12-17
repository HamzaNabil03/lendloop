import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { CATEGORIES, CONDITIONS } from "./constants";

// Builds a v.union of string literals from one of the shared constant lists,
// so the schema and the UI cannot drift apart.
function literalUnion<T extends string>(values: readonly [T, T, ...T[]]) {
  const [first, second, ...rest] = values.map((value) => v.literal(value));
  return v.union(first, second, ...rest);
}

export const categoryValidator = literalUnion(CATEGORIES);
export const conditionValidator = literalUnion(CONDITIONS);

export const roleValidator = v.union(v.literal("user"), v.literal("admin"));

export const loanStatusValidator = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("cancelled"),
  v.literal("returned"),
);

export const loanEventValidator = v.union(
  v.literal("request.created"),
  v.literal("request.approved"),
  v.literal("request.declined"),
  v.literal("request.cancelled"),
  v.literal("loan.returned"),
);

export default defineSchema({
  users: defineTable({
    // Stable identifier from the Clerk-issued JWT (issuer + subject).
    tokenIdentifier: v.string(),
    name: v.string(),
    email: v.string(),
    // Clerk's `email_verified` claim. Missing on rows from before it was stored.
    emailVerified: v.optional(v.boolean()),
    // The role lives here, not in the client or in editable Clerk metadata:
    // every Convex function re-reads it before acting.
    role: roleValidator,
    trustedLender: v.boolean(),
  })
    .index("by_token", ["tokenIdentifier"])
    .index("by_email", ["email"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
  })
    .index("by_owner", ["ownerId"])
    .index("by_category", ["category"]),

  loans: defineTable({
    toolId: v.id("tools"),
    // Snapshot so loan history still reads well after a listing is removed.
    toolName: v.string(),
    ownerId: v.id("users"),
    borrowerId: v.id("users"),
    // Calendar dates as YYYY-MM-DD (UTC). Lexicographic order == date order.
    startDate: v.string(),
    endDate: v.string(),
    status: loanStatusValidator,
    decidedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
  })
    .index("by_tool_and_status", ["toolId", "status"])
    .index("by_owner", ["ownerId"])
    .index("by_borrower", ["borrowerId"])
    .index("by_status_and_end", ["status", "endDate"]),

  // Outbox for webhooks sent to n8n. A row is written in the same transaction
  // as the state change, so an event is never lost and never sent for a
  // change that rolled back.
  outbox: defineTable({
    loanId: v.id("loans"),
    event: loanEventValidator,
    // `${loanId}:${event}` – each transition happens at most once per loan,
    // so this doubles as the idempotency key on the n8n side.
    eventId: v.string(),
    //   pending   -> waiting for a delivery attempt
    //   delivered -> n8n accepted it, but has not reported the email yet
    //   confirmed -> n8n reported that the email went out
    //   failed    -> gave up; an admin can send it again
    //   skipped   -> nothing to send (n8n not set up, or no usable address)
    status: v.union(
      v.literal("pending"),
      v.literal("delivered"),
      v.literal("confirmed"),
      v.literal("failed"),
      v.literal("skipped"),
    ),
    attempts: v.number(),
    // How often an admin asked to send it again. Part of the delivery id, so
    // n8n's de-duplication lets a deliberate redelivery through.
    redeliveries: v.optional(v.number()),
    // pending: when the next attempt is due. delivered: when to stop waiting
    // for n8n's confirmation. The sweep in notifications.ts acts on both.
    checkAt: v.optional(v.number()),
    lastError: v.optional(v.string()),
  })
    .index("by_event_id", ["eventId"])
    .index("by_status_and_check", ["status", "checkAt"]),

  // What the automations did, written back by n8n (and by the outbox when a
  // delivery finally fails). Unique per idempotencyKey.
  automationEvents: defineTable({
    loanId: v.id("loans"),
    kind: v.union(
      v.literal("request_notification"),
      v.literal("overdue_reminder"),
    ),
    idempotencyKey: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
    channel: v.optional(v.string()),
    detail: v.optional(v.string()),
    at: v.number(),
  })
    .index("by_key", ["idempotencyKey"])
    .index("by_loan", ["loanId"]),

  // Append-only record of privileged actions: who did what to which record.
  auditLog: defineTable({
    // Missing when the action came from the Convex CLI or dashboard.
    actorId: v.optional(v.id("users")),
    action: v.union(
      v.literal("role.set"),
      v.literal("trusted_lender.set"),
      v.literal("listing.removed"),
      v.literal("notification.redelivered"),
    ),
    target: v.string(),
    detail: v.string(),
  }),
});
