import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { signHex } from "./lib/hmac";
import schema from "./schema";
import { modules } from "./test.setup";

const INBOUND_SECRET = "test-inbound-secret";
const OUTBOUND_SECRET = "test-outbound-secret";

function setup() {
  return convexTest(schema, modules);
}
type T = ReturnType<typeof setup>;

async function signIn(t: T, name: string) {
  const email = `${name.toLowerCase()}@example.com`;
  const as = t.withIdentity({
    tokenIdentifier: `https://clerk.test|${name}`,
    subject: name,
    name: `${name} Lastname`,
    email,
    emailVerified: true, // Clerk's Convex integration always sends this claim.
  });
  const userId = await as.mutation(api.users.store, {});
  return { as, userId, email };
}

const drill = {
  name: "Cordless drill",
  category: "power tools" as const,
  condition: "good" as const,
  description: "18V with two batteries.",
};

async function flush(t: T) {
  await t.finishAllScheduledFunctions(vi.runAllTimers);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-01T10:00:00Z"));
  vi.stubEnv("N8N_TO_CONVEX_SECRET", INBOUND_SECRET);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("public page", () => {
  test("lists available tools with name and category only", async () => {
    const t = setup();
    const alice = await signIn(t, "Alice");
    await alice.as.mutation(api.tools.create, drill);

    const result = await t.query(api.tools.listPublic, {});
    expect(result).toEqual([{ name: "Cordless drill", category: "power tools" }]);
  });

  test("hides tools that are on loan", async () => {
    const t = setup();
    const alice = await signIn(t, "Alice");
    const bob = await signIn(t, "Bob");
    const toolId = await alice.as.mutation(api.tools.create, drill);
    const loanId = await bob.as.mutation(api.loans.request, {
      toolId,
      startDate: "2026-12-01",
      endDate: "2026-12-03",
    });
    await alice.as.mutation(api.loans.decide, { loanId, decision: "approved" });
    await flush(t);

    expect(await t.query(api.tools.listPublic, {})).toEqual([]);
  });

  test("signed-out visitors cannot read or write anything else", async () => {
    const t = setup();
    await expect(t.query(api.tools.list, {})).rejects.toThrow("Sign in first");
    await expect(t.mutation(api.tools.create, drill)).rejects.toThrow("Sign in first");
    await expect(t.query(api.loans.myRequests, {})).rejects.toThrow("Sign in first");
  });
});

describe("role-based access control", () => {
  test("users can change only their own listings", async () => {
    const t = setup();
    const alice = await signIn(t, "Alice");
    const bob = await signIn(t, "Bob");
    const toolId = await alice.as.mutation(api.tools.create, drill);

    await expect(
      bob.as.mutation(api.tools.update, { toolId, ...drill, name: "Mine now" }),
    ).rejects.toThrow("only edit your own");
    await expect(bob.as.mutation(api.tools.remove, { toolId })).rejects.toThrow(
      "only delete your own",
    );

    await alice.as.mutation(api.tools.update, { toolId, ...drill, name: "Hammer drill" });
    await alice.as.mutation(api.tools.remove, { toolId });
    expect(await alice.as.query(api.tools.myListings, {})).toEqual([]);
  });

  test("admins can remove any listing but not edit it", async () => {
    const t = setup();
    const alice = await signIn(t, "Alice");
    const admin = await signIn(t, "Root");
    await t.mutation(internal.users.setRole, { email: admin.email, role: "admin" });
    const toolId = await alice.as.mutation(api.tools.create, drill);

    await expect(
      admin.as.mutation(api.tools.update, { toolId, ...drill, name: "Edited" }),
    ).rejects.toThrow("only edit your own");
    await admin.as.mutation(api.tools.remove, { toolId });
    expect(await alice.as.query(api.tools.myListings, {})).toEqual([]);
  });

  test("admin-only functions reject ordinary users", async () => {
    const t = setup();
    const alice = await signIn(t, "Alice");
    const bob = await signIn(t, "Bob");

    await expect(alice.as.query(api.loans.listAll, {})).rejects.toThrow("Admins only");
    await expect(alice.as.query(api.admin.listUsers, {})).rejects.toThrow("Admins only");
    await expect(alice.as.query(api.admin.listListings, {})).rejects.toThrow("Admins only");
    await expect(
      alice.as.mutation(api.admin.setTrustedLender, { userId: bob.userId, trusted: true }),
    ).rejects.toThrow("Admins only");
  });

  test("an admin can mark a lender as trusted", async () => {
    const t = setup();
    const alice = await signIn(t, "Alice");
    const admin = await signIn(t, "Root");
    await t.mutation(internal.users.setRole, { email: admin.email, role: "admin" });

    await admin.as.mutation(api.admin.setTrustedLender, {
      userId: alice.userId,
      trusted: true,
    });
    expect((await alice.as.query(api.users.me, {}))?.trustedLender).toBe(true);
  });

  test("signing in again never changes a role", async () => {
    const t = setup();
    const admin = await signIn(t, "Root");
    await t.mutation(internal.users.setRole, { email: admin.email, role: "admin" });
    await admin.as.mutation(api.users.store, {});
    expect((await admin.as.query(api.users.me, {}))?.role).toBe("admin");

    const alice = await signIn(t, "Alice");
    expect((await alice.as.query(api.users.me, {}))?.role).toBe("user");
  });
});

describe("borrowing", () => {
  async function scenario() {
    const t = setup();
    const alice = await signIn(t, "Alice");
    const bob = await signIn(t, "Bob");
    const carol = await signIn(t, "Carol");
    const admin = await signIn(t, "Root");
    await t.mutation(internal.users.setRole, { email: admin.email, role: "admin" });
    const toolId = await alice.as.mutation(api.tools.create, drill);
    const loanId = await bob.as.mutation(api.loans.request, {
      toolId,
      startDate: "2026-12-02",
      endDate: "2026-12-04",
    });
    return { t, alice, bob, carol, admin, toolId, loanId };
  }

  test("only the owner decides on a request", async () => {
    const { t, alice, bob, carol, admin, loanId } = await scenario();
    for (const other of [bob, carol, admin]) {
      await expect(
        other.as.mutation(api.loans.decide, { loanId, decision: "approved" }),
      ).rejects.toThrow("Only the tool's owner");
    }
    await alice.as.mutation(api.loans.decide, { loanId, decision: "approved" });
    await flush(t);
    const [mine] = await bob.as.query(api.loans.myRequests, {});
    expect(mine.status).toBe("approved");
  });

  test("rejects own tools, bad ranges and overlapping bookings", async () => {
    const { t, alice, bob, carol, toolId, loanId } = await scenario();
    await expect(
      alice.as.mutation(api.loans.request, {
        toolId,
        startDate: "2026-12-02",
        endDate: "2026-12-03",
      }),
    ).rejects.toThrow("your own tool");
    await expect(
      carol.as.mutation(api.loans.request, {
        toolId,
        startDate: "2026-12-05",
        endDate: "2026-12-03",
      }),
    ).rejects.toThrow("before the start date");
    await expect(
      carol.as.mutation(api.loans.request, {
        toolId,
        startDate: "2026-11-20",
        endDate: "2026-12-03",
      }),
    ).rejects.toThrow("in the past");
    await expect(
      carol.as.mutation(api.loans.request, {
        toolId,
        startDate: "2026-02-31",
        endDate: "2026-12-03",
      }),
    ).rejects.toThrow("not a real calendar date");

    // Two pending requests may overlap; only one can be approved.
    const second = await carol.as.mutation(api.loans.request, {
      toolId,
      startDate: "2026-12-04",
      endDate: "2026-12-06",
    });
    await alice.as.mutation(api.loans.decide, { loanId, decision: "approved" });
    await expect(
      alice.as.mutation(api.loans.decide, { loanId: second, decision: "approved" }),
    ).rejects.toThrow("overlaps");
    await expect(
      bob.as.mutation(api.loans.request, {
        toolId,
        startDate: "2026-12-03",
        endDate: "2026-12-03",
      }),
    ).rejects.toThrow("already booked");
    await flush(t);
  });

  test("only the owner marks a loan returned, and only the borrower cancels", async () => {
    const { t, alice, bob, carol, loanId } = await scenario();
    await expect(carol.as.mutation(api.loans.cancel, { loanId })).rejects.toThrow(
      "not your request",
    );
    await alice.as.mutation(api.loans.decide, { loanId, decision: "approved" });
    await expect(bob.as.mutation(api.loans.markReturned, { loanId })).rejects.toThrow(
      "Only the tool's owner",
    );
    await alice.as.mutation(api.loans.markReturned, { loanId });
    await flush(t);
    const [incoming] = await alice.as.query(api.loans.incoming, {});
    expect(incoming.status).toBe("returned");
  });

  test("other users see a first name only", async () => {
    const { t, alice, bob } = await scenario();
    const [incoming] = await alice.as.query(api.loans.incoming, {});
    expect(incoming.counterpartName).toBe("Bob");
    const [tool] = await bob.as.query(api.tools.list, {});
    expect(tool.ownerName).toBe("Alice");
    expect(JSON.stringify([incoming, tool])).not.toContain("example.com");
    await flush(t);
  });
});

describe("n8n endpoints", () => {
  async function signed(method: string, path: string, body = "", secret = INBOUND_SECRET) {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const signature = await signHex(secret, `${timestamp}.${method}.${path}.${body}`);
    return {
      method,
      headers: {
        "X-LendLoop-Timestamp": timestamp,
        "X-LendLoop-Signature": `sha256=${signature}`,
      },
      ...(body === "" ? {} : { body }),
    };
  }

  async function overdueScenario() {
    const t = setup();
    const alice = await signIn(t, "Alice");
    const bob = await signIn(t, "Bob");
    const toolId = await alice.as.mutation(api.tools.create, drill);
    const loanId = await bob.as.mutation(api.loans.request, {
      toolId,
      startDate: "2026-12-01",
      endDate: "2026-12-03",
    });
    await alice.as.mutation(api.loans.decide, { loanId, decision: "approved" });
    await flush(t);
    vi.setSystemTime(new Date("2026-12-06T09:00:00Z"));
    return { t, alice, bob, loanId };
  }

  test("rejects unsigned, wrongly signed and stale requests", async () => {
    const { t } = await overdueScenario();
    const path = "/n8n/overdue-loans";

    expect((await t.fetch(path, { method: "GET" })).status).toBe(401);
    expect((await t.fetch(path, await signed("GET", path, "", "wrong"))).status).toBe(401);

    const stale = await signed("GET", path);
    vi.setSystemTime(new Date("2026-12-06T09:10:00Z"));
    expect((await t.fetch(path, stale)).status).toBe(401);
  });

  test("a signature for one endpoint cannot be replayed on another", async () => {
    const { t, loanId } = await overdueScenario();
    const body = JSON.stringify({
      loanId,
      idempotencyKey: `${loanId}:overdue:2026-12-06`,
      status: "sent",
    });
    const forOtherPath = await signed("POST", "/n8n/notification-status", body);
    expect((await t.fetch("/n8n/reminder-status", forOtherPath)).status).toBe(401);
  });

  test("fails closed when the secret is not configured", async () => {
    const { t } = await overdueScenario();
    const request = await signed("GET", "/n8n/overdue-loans");
    vi.stubEnv("N8N_TO_CONVEX_SECRET", "");
    expect((await t.fetch("/n8n/overdue-loans", request)).status).toBe(401);
  });

  test("returns overdue loans with only the fields a reminder needs", async () => {
    const { t, loanId } = await overdueScenario();
    const path = "/n8n/overdue-loans";
    const response = await t.fetch(path, await signed("GET", path));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      date: "2026-12-06",
      hasMore: false,
      loans: [
        {
          loanId,
          idempotencyKey: `${loanId}:overdue:2026-12-06`,
          toolName: "Cordless drill",
          dueDate: "2026-12-03",
          daysOverdue: 3,
          borrowerName: "Bob",
          borrowerEmail: "bob@example.com",
        },
      ],
    });
  });

  test("reminder write-back is idempotent and shows up on the loan", async () => {
    const { t, bob, loanId } = await overdueScenario();
    const path = "/n8n/reminder-status";
    const body = JSON.stringify({
      loanId,
      idempotencyKey: `${loanId}:overdue:2026-12-06`,
      status: "sent",
      channel: "email",
    });

    const first = await t.fetch(path, await signed("POST", path, body));
    expect(await first.json()).toEqual({ ok: true, recorded: true });
    const retry = await t.fetch(path, await signed("POST", path, body));
    expect(await retry.json()).toEqual({ ok: true, recorded: false });

    const records = await t.run((ctx) => ctx.db.query("automationEvents").collect());
    expect(records).toHaveLength(1);

    // Reminded today: the daily list is now empty, so a second run sends nothing.
    const list = await t.fetch(
      "/n8n/overdue-loans",
      await signed("GET", "/n8n/overdue-loans"),
    );
    expect((await list.json()).loans).toEqual([]);

    const [mine] = await bob.as.query(api.loans.myRequests, {});
    expect(mine.overdue).toBe(true);
    expect(mine.activity).toMatchObject([
      { kind: "overdue_reminder", status: "sent", channel: "email" },
    ]);
  });

  test("a failed reminder is retried and then replaced by the success", async () => {
    const { t, loanId } = await overdueScenario();
    const path = "/n8n/reminder-status";
    const key = `${loanId}:overdue:2026-12-06`;
    const failed = JSON.stringify({ loanId, idempotencyKey: key, status: "failed" });
    const sent = JSON.stringify({ loanId, idempotencyKey: key, status: "sent" });

    await t.fetch(path, await signed("POST", path, failed));
    const list = await t.fetch(
      "/n8n/overdue-loans",
      await signed("GET", "/n8n/overdue-loans"),
    );
    expect((await list.json()).loans).toHaveLength(1);

    await t.fetch(path, await signed("POST", path, sent));
    const records = await t.run((ctx) => ctx.db.query("automationEvents").collect());
    expect(records).toHaveLength(1);
    expect(records[0].status).toBe("sent");
  });

  test("rejects keys and events the app did not issue", async () => {
    const { t, loanId } = await overdueScenario();
    const reminder = JSON.stringify({
      loanId,
      idempotencyKey: `${loanId}:overdue:2026-11-01`,
      status: "sent",
    });
    const r1 = await t.fetch(
      "/n8n/reminder-status",
      await signed("POST", "/n8n/reminder-status", reminder),
    );
    expect(r1.status).toBe(422);

    const notification = JSON.stringify({ eventId: "made-up", status: "sent" });
    const r2 = await t.fetch(
      "/n8n/notification-status",
      await signed("POST", "/n8n/notification-status", notification),
    );
    expect(r2.status).toBe(422);

    const r3 = await t.fetch(
      "/n8n/reminder-status",
      await signed("POST", "/n8n/reminder-status", "not json"),
    );
    expect(r3.status).toBe(400);
  });
});

describe("webhooks to n8n", () => {
  function captureFetch(status: number) {
    const calls: { url: string; headers: Record<string, string>; body: string }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push({
          url,
          headers: init.headers as Record<string, string>,
          body: init.body as string,
        });
        return new Response(null, { status });
      }),
    );
    return calls;
  }

  async function requestScenario(status: number) {
    vi.stubEnv("N8N_WEBHOOK_URL", "https://n8n.test/webhook/lendloop");
    vi.stubEnv("CONVEX_TO_N8N_SECRET", OUTBOUND_SECRET);
    const calls = captureFetch(status);
    const t = setup();
    const alice = await signIn(t, "Alice");
    const bob = await signIn(t, "Bob");
    const toolId = await alice.as.mutation(api.tools.create, drill);
    const loanId = await bob.as.mutation(api.loans.request, {
      toolId,
      startDate: "2026-12-02",
      endDate: "2026-12-04",
    });
    return { t, alice, bob, loanId, calls };
  }

  test("sends a signed, minimal payload to the one user who needs it", async () => {
    const { t, loanId, calls } = await requestScenario(200);
    await flush(t);

    expect(calls).toHaveLength(1);
    const { headers, body } = calls[0];
    expect(JSON.parse(body)).toEqual({
      sentAt: Math.floor(Date.now() / 1000),
      eventId: `${loanId}:request.created`,
      deliveryId: `${loanId}:request.created`,
      event: "request.created",
      loan: {
        id: loanId,
        toolName: "Cordless drill",
        startDate: "2026-12-02",
        endDate: "2026-12-04",
      },
      recipient: { name: "Alice", email: "alice@example.com" },
      actorName: "Bob",
    });
    // The borrower's email is not in a message meant for the owner.
    expect(body).not.toContain("bob@example.com");

    const expected = await signHex(OUTBOUND_SECRET, body);
    expect(headers["X-LendLoop-Signature"]).toBe(`sha256=${expected}`);

    const [row] = await t.run((ctx) => ctx.db.query("outbox").collect());
    expect(row.status).toBe("delivered");
  });

  test("notifies the borrower when the owner decides", async () => {
    const { t, alice, loanId, calls } = await requestScenario(200);
    await alice.as.mutation(api.loans.decide, { loanId, decision: "approved" });
    await flush(t);

    const approved = JSON.parse(calls[1].body);
    expect(approved.event).toBe("request.approved");
    expect(approved.recipient).toEqual({ name: "Bob", email: "bob@example.com" });
  });

  test("retries with backoff, then records a visible failure", async () => {
    const { t, bob, calls } = await requestScenario(500);
    await flush(t);

    expect(calls).toHaveLength(5); // first try + 4 retries
    const [row] = await t.run((ctx) => ctx.db.query("outbox").collect());
    expect(row).toMatchObject({ status: "failed", attempts: 5 });

    const [mine] = await bob.as.query(api.loans.myRequests, {});
    expect(mine.activity).toMatchObject([
      { kind: "request_notification", status: "failed" },
    ]);
  });

  test("n8n's confirmation is recorded once", async () => {
    const { t, bob, loanId } = await requestScenario(200);
    await flush(t);
    const path = "/n8n/notification-status";
    const body = JSON.stringify({
      eventId: `${loanId}:request.created`,
      status: "sent",
      channel: "email",
    });
    const sign = async () => {
      const timestamp = Math.floor(Date.now() / 1000).toString();
      const signature = await signHex(INBOUND_SECRET, `${timestamp}.POST.${path}.${body}`);
      return {
        method: "POST",
        headers: {
          "X-LendLoop-Timestamp": timestamp,
          "X-LendLoop-Signature": `sha256=${signature}`,
        },
        body,
      };
    };
    expect(await (await t.fetch(path, await sign())).json()).toEqual({ ok: true, recorded: true });
    expect(await (await t.fetch(path, await sign())).json()).toEqual({ ok: true, recorded: false });

    const [mine] = await bob.as.query(api.loans.myRequests, {});
    expect(mine.activity).toHaveLength(1);
  });

  test("does nothing harmful when n8n is not configured", async () => {
    const calls = captureFetch(200);
    const t = setup();
    const alice = await signIn(t, "Alice");
    const bob = await signIn(t, "Bob");
    const toolId = await alice.as.mutation(api.tools.create, drill);
    await bob.as.mutation(api.loans.request, {
      toolId,
      startDate: "2026-12-02",
      endDate: "2026-12-04",
    });
    await flush(t);
    expect(calls).toHaveLength(0);
    const [row] = await t.run((ctx) => ctx.db.query("outbox").collect());
    expect(row.status).toBe("skipped");
  });
});
