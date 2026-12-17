import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { audit } from "./lib/audit";
import { invalid, notFound, requireAdmin } from "./lib/auth";
import { redeliverEvent } from "./notifications";

/** Admin: lenders with their trust flag. Emails are shown to admins only. */
export const listUsers = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const users = await ctx.db.query("users").take(500);
    return await Promise.all(
      users.map(async (user) => {
        const listings = await ctx.db
          .query("tools")
          .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
          .collect();
        return {
          _id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          trustedLender: user.trustedLender,
          listings: listings.length,
        };
      }),
    );
  },
});

/** Admin: every listing, including who owns it. */
export const listListings = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const tools = await ctx.db.query("tools").take(500);
    return await Promise.all(
      tools.map(async (tool) => {
        const owner = await ctx.db.get("users", tool.ownerId);
        return {
          _id: tool._id,
          name: tool.name,
          category: tool.category,
          ownerName: owner?.name ?? "Unknown",
        };
      }),
    );
  },
});

export const setTrustedLender = mutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, { userId, trusted }) => {
    const admin = await requireAdmin(ctx);
    const user = await ctx.db.get("users", userId);
    if (user === null) notFound("That user no longer exists.");
    await ctx.db.patch("users", userId, { trustedLender: trusted });
    await audit(ctx, {
      actorId: admin._id,
      action: "trusted_lender.set",
      target: userId,
      detail: String(trusted),
    });
  },
});

/** Admin: notifications that were given up on, newest first. */
export const listFailedNotifications = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const rows = await ctx.db
      .query("outbox")
      .withIndex("by_status_and_check", (q) => q.eq("status", "failed"))
      .order("desc")
      .take(50);
    return await Promise.all(
      rows.map(async (row) => ({
        _id: row._id,
        event: row.event,
        toolName: (await ctx.db.get("loans", row.loanId))?.toolName ?? "Unknown",
        error: row.lastError ?? null,
      })),
    );
  },
});

/** Admin: send a failed notification again. */
export const redeliverNotification = mutation({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, { outboxId }) => {
    const admin = await requireAdmin(ctx);
    const row = await ctx.db.get("outbox", outboxId);
    if (row === null) notFound("That notification no longer exists.");
    if (row.status !== "failed") {
      invalid("Only a failed notification can be sent again.");
    }
    await redeliverEvent(ctx, row);
    await audit(ctx, {
      actorId: admin._id,
      action: "notification.redelivered",
      target: outboxId,
      detail: row.event,
    });
  },
});
