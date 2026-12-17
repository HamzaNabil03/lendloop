// Recovery paths of the notification outbox, and the admin audit trail.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { drill, flush, setup, signIn, type T } from "./test.helpers";

const MINUTE = 60_000;
let bodies: { deliveryId: string; eventId: string }[];

function n8nAnswers(status: number) {
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)));
    return new Response(null, { status });
  }));
}

beforeEach(() => {
  bodies = [];
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-01T10:00:00Z"));
  vi.stubEnv("N8N_WEBHOOK_URL", "https://n8n.test/webhook/lendloop");
  vi.stubEnv("CONVEX_TO_N8N_SECRET", "secret");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function oneRequest(t: T) {
  const alice = await signIn(t, "Alice");
  const bob = await signIn(t, "Bob");
  const toolId = await alice.as.mutation(api.tools.create, drill);
  const loanId = await bob.as.mutation(api.loans.request, {
    toolId, startDate: "2026-12-02", endDate: "2026-12-04",
  });
  return { alice, bob, toolId, loanId };
}

async function outbox(t: T) {
  return (await t.run((ctx) => ctx.db.query("outbox").collect()))[0];
}
async function events(t: T) {
  return await t.run((ctx) => ctx.db.query("automationEvents").collect());
}
async function admin(t: T) {
  const root = await signIn(t, "Root");
  await t.mutation(internal.users.setRole, { email: root.email, role: "admin" });
  return root;
}

describe("outbox recovery", () => {
  test("WH-01: an attempt that died is picked up by the sweep", async () => {
    n8nAnswers(200);
    const t = setup();
    await oneRequest(t);
    await flush(t);
    // What a crash leaves behind: pending, overdue, nothing scheduled.
    const { _id } = await outbox(t);
    await t.run((ctx) => ctx.db.patch("outbox", _id, {
      status: "pending", attempts: 0, checkAt: Date.now(),
    }));
    expect(await t.mutation(internal.notifications.sweep, {})).toMatchObject({ retried: 0 });
    vi.advanceTimersByTime(6 * MINUTE);
    expect(await t.mutation(internal.notifications.sweep, {})).toMatchObject({ retried: 1 });
    // The retry is now in the future, so a second sweep leaves it alone.
    expect(await t.mutation(internal.notifications.sweep, {})).toMatchObject({ retried: 0 });
    await flush(t);
    expect(await outbox(t)).toMatchObject({ status: "delivered", attempts: 1 });
  });

  test("WH-02: a 400 is final, a 500 is retried", async () => {
    n8nAnswers(400);
    const rejected = setup();
    await oneRequest(rejected);
    await flush(rejected);
    expect(await outbox(rejected)).toMatchObject({ status: "failed", attempts: 1 });

    bodies = [];
    n8nAnswers(500);
    const broken = setup();
    await oneRequest(broken);
    await flush(broken);
    expect((await outbox(broken)).status).toBe("failed");
    expect(bodies.length).toBeGreaterThan(1);
    expect(new Set(bodies.map((b) => b.deliveryId)).size).toBe(1);
  });

  test("WH-06: an event n8n accepted but never confirmed becomes a visible failure", async () => {
    n8nAnswers(200);
    const t = setup();
    await oneRequest(t);
    await flush(t);
    expect((await outbox(t)).status).toBe("delivered");
    vi.advanceTimersByTime(31 * MINUTE);
    await t.mutation(internal.notifications.sweep, {});
    expect((await outbox(t)).status).toBe("failed");
    expect(await events(t)).toMatchObject([{ status: "failed" }]);
  });

  test("n8n's confirmation settles the event, whichever report arrives first", async () => {
    const t = setup();
    const { loanId } = await oneRequest(t);
    const eventId = `${loanId}:request.created`;
    await t.mutation(internal.automation.recordNotification, {
      eventId, status: "sent",
    });
    const row = await outbox(t);
    await t.mutation(internal.notifications.recordResult, {
      outboxId: row._id, outcome: "error", error: "timeout",
    });
    expect((await outbox(t)).status).toBe("confirmed");
    vi.advanceTimersByTime(60 * MINUTE);
    expect(await t.mutation(internal.notifications.sweep, {})).toEqual({
      retried: 0, unconfirmed: 0,
    });
  });

  test("WH-05: an admin can send a failed event again, once, under a new delivery id", async () => {
    n8nAnswers(500);
    const t = setup();
    const { bob, loanId } = await oneRequest(t);
    await flush(t);
    const root = await admin(t);
    await expect(bob.as.query(api.admin.listFailedNotifications, {})).rejects.toThrow();
    const [failed] = await root.as.query(api.admin.listFailedNotifications, {});
    expect(failed).toMatchObject({ event: "request.created", toolName: drill.name });
    expect(JSON.stringify(failed)).not.toContain("@");

    await expect(
      bob.as.mutation(api.admin.redeliverNotification, { outboxId: failed._id }),
    ).rejects.toThrow();

    bodies = [];
    n8nAnswers(200);
    await root.as.mutation(api.admin.redeliverNotification, { outboxId: failed._id });
    await expect(
      root.as.mutation(api.admin.redeliverNotification, { outboxId: failed._id }),
    ).rejects.toThrow("Only a failed notification");
    await flush(t);
    expect(bodies).toMatchObject([
      { eventId: `${loanId}:request.created`, deliveryId: `${loanId}:request.created#1` },
    ]);

    // The earlier "failed" log entry gives way to the success.
    await t.mutation(internal.automation.recordNotification, {
      eventId: `${loanId}:request.created`, status: "sent",
    });
    expect(await events(t)).toMatchObject([{ status: "sent" }]);
    expect(await root.as.query(api.admin.listFailedNotifications, {})).toEqual([]);
  });
});

test("SEC-03: privileged actions leave an audit trail without personal data", async () => {
  vi.stubEnv("N8N_WEBHOOK_URL", "");
  const t = setup();
  const { bob, toolId, alice } = await oneRequest(t);
  const root = await admin(t);
  await root.as.mutation(api.admin.setTrustedLender, { userId: bob.userId, trusted: true });
  await root.as.mutation(api.tools.remove, { toolId });
  // An owner removing their own tool is not a privileged action.
  const own = await alice.as.mutation(api.tools.create, drill);
  await alice.as.mutation(api.tools.remove, { toolId: own });
  await flush(t);
  const log = await t.run((ctx) => ctx.db.query("auditLog").collect());
  expect(log.map((e) => e.action)).toEqual([
    "role.set", "trusted_lender.set", "listing.removed",
  ]);
  expect(log[1].actorId).toBe(root.userId);
  expect(JSON.stringify(log)).not.toContain("@");
});

test("a listing cap keeps one account from filling the board", async () => {
  const t = setup();
  const alice = await signIn(t, "Alice");
  for (let i = 0; i < 100; i++) await alice.as.mutation(api.tools.create, drill);
  await expect(alice.as.mutation(api.tools.create, drill)).rejects.toThrow("at most 100");
});
