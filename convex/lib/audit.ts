import type { WithoutSystemFields } from "convex/server";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/**
 * Records a privileged action in the same transaction as the action itself.
 * Ids only: names and emails would make the log a second copy of user data.
 */
export async function audit(
  ctx: MutationCtx,
  entry: WithoutSystemFields<Doc<"auditLog">>,
): Promise<void> {
  await ctx.db.insert("auditLog", entry);
}
