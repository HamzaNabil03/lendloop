import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { audit } from "./lib/audit";
import { getCurrentUser } from "./lib/auth";
import { roleValidator } from "./schema";

/**
 * Called by the client right after sign-in. Creates the user's row on first
 * visit and keeps name and email in step with Clerk afterwards.
 * New users always start as "user"; the role is never taken from the client.
 */
export const store = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (identity === null) {
      throw new ConvexError({ code: "UNAUTHENTICATED", message: "Sign in first." });
    }
    // `||`, not `??`: Clerk sends an empty name when the user never set one.
    const name = identity.name?.trim() || identity.givenName?.trim() || "Neighbor";
    const email = identity.email ?? "";
    // Stays undefined when the token has no such claim: unknown is not "no".
    const { emailVerified } = identity;

    const existing = await ctx.db
      .query("users")
      .withIndex("by_token", (q) =>
        q.eq("tokenIdentifier", identity.tokenIdentifier),
      )
      .unique();
    if (existing !== null) {
      if (
        existing.name !== name ||
        existing.email !== email ||
        existing.emailVerified !== emailVerified
      ) {
        await ctx.db.patch("users", existing._id, { name, email, emailVerified });
      }
      return existing._id;
    }
    return await ctx.db.insert("users", {
      tokenIdentifier: identity.tokenIdentifier,
      name,
      email,
      emailVerified,
      role: "user",
      trustedLender: false,
    });
  },
});

/** The current user's own profile, for the UI. */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (user === null) return null;
    return {
      _id: user._id,
      name: user.name,
      role: user.role,
      trustedLender: user.trustedLender,
    };
  },
});

/**
 * Bootstraps or revokes an admin. Internal: it cannot be called from a
 * browser, only from the Convex CLI or dashboard by someone with deploy
 * access:  npx convex run users:setRole '{"email":"a@b.c","role":"admin"}'
 */
export const setRole = internalMutation({
  args: { email: v.string(), role: roleValidator },
  handler: async (ctx, { email, role }) => {
    const matches = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .collect();
    if (matches.length !== 1) {
      throw new ConvexError(
        `Expected exactly one user with that email, found ${matches.length}. ` +
          "The user must sign in once before a role can be set.",
      );
    }
    const [user] = matches;
    // Anyone can type someone else's address into a sign-up form. Without this
    // check, promoting "boss@example.com" could promote an impostor.
    if (role === "admin" && user.emailVerified !== true) {
      throw new ConvexError(
        "That email address is not verified, so this account cannot be made an " +
          "admin. Verify it in Clerk, sign in again, then retry.",
      );
    }
    await ctx.db.patch("users", user._id, { role });
    await audit(ctx, { action: "role.set", target: user._id, detail: role });
    return { userId: user._id, role };
  },
});
