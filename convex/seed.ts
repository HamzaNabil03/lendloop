import { ConvexError, v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { audit } from "./lib/audit";

/**
 * Gives a seeded Clerk account its admin row, before its first visit.
 * Internal, like users.setRole: only someone with deploy access can call it.
 * Run it through `npm run seed:admin`, which creates the Clerk account first.
 */
export const admin = internalMutation({
  args: { tokenIdentifier: v.string(), name: v.string(), email: v.string() },
  handler: async (ctx, { tokenIdentifier, name, email }) => {
    const sameEmail = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .collect();
    if (sameEmail.some((user) => user.tokenIdentifier !== tokenIdentifier)) {
      throw new ConvexError("Another account already uses that email address.");
    }
    const existing = await ctx.db
      .query("users")
      .withIndex("by_token", (q) => q.eq("tokenIdentifier", tokenIdentifier))
      .unique();
    if (existing?.role === "admin") return { created: false };

    // Clerk marks addresses created through its Backend API as verified.
    const fields = { name, email, emailVerified: true, role: "admin" as const };
    let userId = existing?._id;
    if (userId) {
      await ctx.db.patch("users", userId, fields);
    } else {
      userId = await ctx.db.insert("users", {
        ...fields,
        tokenIdentifier,
        trustedLender: false,
      });
    }
    await audit(ctx, { action: "role.set", target: userId, detail: "admin" });
    return { created: existing === null };
  },
});
