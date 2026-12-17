import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_LISTED_TOOLS,
  MAX_LISTINGS_PER_USER,
  MAX_NAME_LENGTH,
  type Category,
} from "./constants";
import { audit } from "./lib/audit";
import { forbidden, invalid, notFound, requireUser } from "./lib/auth";
import {
  activeLoansForTool,
  firstName,
  pendingLoansForTool,
  statusFromLoans,
} from "./lib/views";
import { enqueueLoanEvent } from "./notifications";
import { categoryValidator, conditionValidator } from "./schema";

function cleanFields(fields: { name: string; description: string }) {
  // One line of text: the name ends up in email subjects.
  const name = fields.name.replace(/\s+/g, " ").trim();
  const description = fields.description.trim();
  if (name.length < 2 || name.length > MAX_NAME_LENGTH) {
    invalid(`The name must be 2 to ${MAX_NAME_LENGTH} characters.`);
  }
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    invalid(`The description can be at most ${MAX_DESCRIPTION_LENGTH} characters.`);
  }
  return { name, description };
}

/**
 * The public landing page list. No sign-in needed, so it returns the two
 * fields the page shows and nothing else: no ids, no owner, no description.
 */
export const listPublic = query({
  args: {},
  returns: v.array(v.object({ name: v.string(), category: categoryValidator })),
  handler: async (ctx) => {
    const tools = await ctx.db.query("tools").order("desc").take(MAX_LISTED_TOOLS);
    const available: { name: string; category: Category }[] = [];
    for (const tool of tools) {
      const active = await activeLoansForTool(ctx, tool._id);
      if (statusFromLoans(active) === "available") {
        available.push({ name: tool.name, category: tool.category });
      }
    }
    return available.sort((a, b) => a.name.localeCompare(b.name));
  },
});

/** All tools with availability, for signed-in users. */
export const list = query({
  args: { category: v.optional(categoryValidator) },
  handler: async (ctx, { category }) => {
    const me = await requireUser(ctx);
    const tools =
      category === undefined
        ? await ctx.db.query("tools").order("desc").take(MAX_LISTED_TOOLS)
        : await ctx.db
            .query("tools")
            .withIndex("by_category", (q) => q.eq("category", category))
            .order("desc")
            .take(MAX_LISTED_TOOLS);

    return await Promise.all(
      tools.map(async (tool) => {
        const active = await activeLoansForTool(ctx, tool._id);
        const owner = await ctx.db.get("users", tool.ownerId);
        return {
          _id: tool._id,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
          status: statusFromLoans(active),
          // Dates only, so a borrower can pick a free range.
          booked: active
            .map((loan) => ({ startDate: loan.startDate, endDate: loan.endDate }))
            .sort((a, b) => a.startDate.localeCompare(b.startDate)),
          ownerName: firstName(owner),
          ownerTrusted: owner?.trustedLender ?? false,
          isMine: tool.ownerId === me._id,
        };
      }),
    );
  },
});

export const myListings = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", me._id))
      .collect();
    return await Promise.all(
      tools.map(async (tool) => ({
        _id: tool._id,
        name: tool.name,
        category: tool.category,
        condition: tool.condition,
        description: tool.description,
        status: statusFromLoans(await activeLoansForTool(ctx, tool._id)),
      })),
    );
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    const mine = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", me._id))
      .take(MAX_LISTINGS_PER_USER);
    if (mine.length >= MAX_LISTINGS_PER_USER) {
      invalid(`You can list at most ${MAX_LISTINGS_PER_USER} tools.`);
    }
    return await ctx.db.insert("tools", {
      ownerId: me._id,
      category: args.category,
      condition: args.condition,
      ...cleanFields(args),
    });
  },
});

export const update = mutation({
  args: {
    toolId: v.id("tools"),
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
  },
  handler: async (ctx, { toolId, ...fields }) => {
    const me = await requireUser(ctx);
    const tool = await ctx.db.get("tools", toolId);
    if (tool === null) notFound("That listing no longer exists.");
    // Editing is for the owner only. Admins may remove a listing, not rewrite it.
    if (tool.ownerId !== me._id) forbidden("You can only edit your own listings.");
    await ctx.db.patch("tools", toolId, {
      category: fields.category,
      condition: fields.condition,
      ...cleanFields(fields),
    });
  },
});

/** Owners remove their own listings; admins may remove any listing. */
export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    const me = await requireUser(ctx);
    const tool = await ctx.db.get("tools", toolId);
    if (tool === null) notFound("That listing no longer exists.");
    if (tool.ownerId !== me._id && me.role !== "admin") {
      forbidden("You can only delete your own listings.");
    }

    if ((await activeLoansForTool(ctx, toolId)).length > 0) {
      invalid("This tool has an approved loan. Mark it returned first.");
    }
    // Open requests cannot be fulfilled any more: decline them and tell the borrower.
    for (const loan of await pendingLoansForTool(ctx, toolId)) {
      await ctx.db.patch("loans", loan._id, { status: "declined", decidedAt: Date.now() });
      await enqueueLoanEvent(ctx, loan._id, "request.declined");
    }
    await ctx.db.delete("tools", toolId);
    if (tool.ownerId !== me._id) {
      await audit(ctx, {
        actorId: me._id,
        action: "listing.removed",
        target: toolId,
        detail: `owner ${tool.ownerId}`,
      });
    }
  },
});
