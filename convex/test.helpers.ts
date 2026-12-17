// Shared helpers for the convex-test suites. Not deployed: Convex skips files
// whose name has more than one dot.
import { convexTest } from "convex-test";
import { vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

export function setup() {
  return convexTest(schema, modules);
}
export type T = ReturnType<typeof setup>;

/** Signs in the way a Clerk token does; pass claims to override. */
export async function signIn(
  t: T,
  name: string,
  claims: { name?: string; email?: string; emailVerified?: boolean } = {},
) {
  const email = claims.email ?? `${name.toLowerCase()}@example.com`;
  const as = t.withIdentity({
    tokenIdentifier: `https://clerk.test|${name}`,
    subject: name,
    name: `${name} Lastname`,
    emailVerified: true,
    ...claims,
    email,
  });
  const userId = await as.mutation(api.users.store, {});
  return { as, userId, email };
}

export const drill = {
  name: "Cordless drill",
  category: "power tools" as const,
  condition: "good" as const,
  description: "18V with two batteries.",
};

export async function flush(t: T) {
  await t.finishAllScheduledFunctions(vi.runAllTimers);
}
