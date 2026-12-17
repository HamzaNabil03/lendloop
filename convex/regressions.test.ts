// One test per defect found in the audit. IDs refer to docs/code-review.md.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { drill, flush, setup, signIn, type T } from "./test.helpers";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-01T10:00:00Z"));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function neighbors(t: T) {
  const alice = await signIn(t, "Alice");
  const bob = await signIn(t, "Bob");
  const carol = await signIn(t, "Carol");
  const toolId = await alice.as.mutation(api.tools.create, drill);
  return { alice, bob, carol, toolId };
}

describe("borrowing rules", () => {
  test("BIZ-01: a tool that was never returned cannot be lent again today", async () => {
    const t = setup();
    const { alice, bob, carol, toolId } = await neighbors(t);
    const first = await bob.as.mutation(api.loans.request, {
      toolId, startDate: "2026-12-01", endDate: "2026-12-03",
    });
    // Asked for while Bob's booking still looked like it would end in time.
    const second = await carol.as.mutation(api.loans.request, {
      toolId, startDate: "2026-12-05", endDate: "2026-12-08",
    });
    await alice.as.mutation(api.loans.decide, { loanId: first, decision: "approved" });

    vi.setSystemTime(new Date("2026-12-06T09:00:00Z")); // Bob still has it.
    await expect(
      alice.as.mutation(api.loans.decide, { loanId: second, decision: "approved" }),
    ).rejects.toThrow("not been returned");
    await expect(
      carol.as.mutation(api.loans.request, {
        toolId, startDate: "2026-12-06", endDate: "2026-12-07",
      }),
    ).rejects.toThrow("not been returned");
    // A later range is still bookable, and returning the tool frees it.
    await carol.as.mutation(api.loans.request, {
      toolId, startDate: "2026-12-20", endDate: "2026-12-21",
    });
    await alice.as.mutation(api.loans.markReturned, { loanId: first });
    await alice.as.mutation(api.loans.decide, { loanId: second, decision: "approved" });
    await flush(t);
  });

  test("BIZ-02: a request whose dates have passed cannot be approved", async () => {
    const t = setup();
    const { alice, bob, toolId } = await neighbors(t);
    const loanId = await bob.as.mutation(api.loans.request, {
      toolId, startDate: "2026-12-02", endDate: "2026-12-04",
    });
    vi.setSystemTime(new Date("2026-12-10T09:00:00Z"));
    await expect(
      alice.as.mutation(api.loans.decide, { loanId, decision: "approved" }),
    ).rejects.toThrow("already passed");
    // Bob must not be chased for a tool he never received.
    expect((await t.query(internal.automation.overdueLoans, {})).loans).toEqual([]);
    await alice.as.mutation(api.loans.decide, { loanId, decision: "declined" });
    await flush(t);
  });

  test("SEC-02: request and cancel cannot be repeated to flood the owner's inbox", async () => {
    const t = setup();
    const { bob, toolId } = await neighbors(t);
    const spam = async () => {
      for (let i = 0; i < 60; i++) {
        const loanId = await bob.as.mutation(api.loans.request, {
          toolId, startDate: "2026-12-02", endDate: "2026-12-04",
        });
        await bob.as.mutation(api.loans.cancel, { loanId });
      }
    };
    await expect(spam()).rejects.toThrow("Try again tomorrow");
    vi.setSystemTime(new Date("2026-12-02T11:00:00Z"));
    await bob.as.mutation(api.loans.request, {
      toolId, startDate: "2026-12-02", endDate: "2026-12-04",
    });
    await flush(t);
  });
});

describe("identity", () => {
  test("SEC-01: an unverified email cannot be made admin", async () => {
    const t = setup();
    await signIn(t, "Mallory", { email: "boss@example.com", emailVerified: false });
    await expect(
      t.mutation(internal.users.setRole, { email: "boss@example.com", role: "admin" }),
    ).rejects.toThrow("not verified");
  });

  test("SEC-01: only an explicitly unverified address is left out of emails", async () => {
    vi.stubEnv("N8N_WEBHOOK_URL", "https://n8n.test/webhook/lendloop");
    vi.stubEnv("CONVEX_TO_N8N_SECRET", "secret");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 200 })));
    for (const [emailVerified, status] of [
      [undefined, "delivered"],
      [false, "skipped"],
    ] as const) {
      const t = setup();
      const owner = await signIn(t, "Owner", { emailVerified });
      const bob = await signIn(t, "Bob");
      const toolId = await owner.as.mutation(api.tools.create, drill);
      await bob.as.mutation(api.loans.request, {
        toolId, startDate: "2026-12-02", endDate: "2026-12-04",
      });
      await flush(t);
      expect((await t.run((ctx) => ctx.db.query("outbox").collect()))[0].status).toBe(status);
    }
  });

  test("AUTH-04: an account without a name is still greeted as a neighbor", async () => {
    const t = setup();
    const nameless = await signIn(t, "Nameless", { name: "" });
    expect((await nameless.as.query(api.users.me, {}))?.name).toBe("Neighbor");
  });
});

describe("automation", () => {
  test("N8N-01: loans beyond the first hundred are reminded too", async () => {
    const t = setup();
    const { alice, bob, toolId } = await neighbors(t);
    await t.run(async (ctx) => {
      for (let i = 0; i < 130; i++) {
        const loanId = await ctx.db.insert("loans", {
          toolId, toolName: `Tool ${i}`, ownerId: alice.userId, borrowerId: bob.userId,
          startDate: "2026-11-01", endDate: "2026-11-05", status: "approved",
        });
        if (i < 100) {
          await ctx.db.insert("automationEvents", {
            loanId, kind: "overdue_reminder", status: "sent", at: Date.now(),
            idempotencyKey: `${loanId}:overdue:2026-12-01`,
          });
        }
      }
    });
    const { loans } = await t.query(internal.automation.overdueLoans, {});
    expect(loans).toHaveLength(30);
  });

  async function oneRequest(t: T) {
    const { bob, toolId } = await neighbors(t);
    await bob.as.mutation(api.loans.request, {
      toolId, startDate: "2026-12-02", endDate: "2026-12-04",
    });
    await flush(t);
    return (await t.run((ctx) => ctx.db.query("outbox").collect()))[0];
  }

  test("WH-03: a missing signing secret is a failure, not a silent skip", async () => {
    vi.stubEnv("N8N_WEBHOOK_URL", "https://n8n.test/webhook/lendloop");
    vi.stubEnv("CONVEX_TO_N8N_SECRET", "");
    expect((await oneRequest(setup())).status).toBe("failed");
  });

  test("WH-04: the signed body is never re-sent to a redirect target", async () => {
    vi.stubEnv("N8N_WEBHOOK_URL", "https://n8n.test/webhook/lendloop");
    vi.stubEnv("CONVEX_TO_N8N_SECRET", "secret");
    const inits: RequestInit[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      inits.push(init);
      return new Response(null, { status: 200 });
    }));
    await oneRequest(setup());
    expect(inits[0].redirect).toBe("manual");
  });
});
