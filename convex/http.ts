import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { env, httpAction } from "./_generated/server";
import { isFreshTimestamp, verifyHex } from "./lib/hmac";

/**
 * Endpoints for n8n. Each request must carry
 *   X-LendLoop-Timestamp: <unix seconds>
 *   X-LendLoop-Signature: sha256=<hex HMAC-SHA256>
 * where the signed string is  `${timestamp}.${METHOD}.${path}.${rawBody}`
 * and the key is N8N_TO_CONVEX_SECRET. Binding method and path into the
 * signature stops a captured GET from being replayed as a write.
 */

const MAX_BODY_BYTES = 10_000;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

// One answer for every authentication failure, so a caller learns nothing
// about which part was wrong.
const unauthorized = () => json({ error: "Unauthorized" }, 401);

async function readVerifiedBody(request: Request): Promise<string | null> {
  const path = new URL(request.url).pathname;
  // The caller only sees 401. The operator sees why, without the signature,
  // the body or anything else the caller chose.
  const reject = (reason: string) => {
    console.warn(
      JSON.stringify({ event: "n8n.request.rejected", method: request.method, path, reason }),
    );
    return null;
  };

  const secret = env.N8N_TO_CONVEX_SECRET;
  // Fail closed when the deployment is not configured.
  if (!secret) return reject("N8N_TO_CONVEX_SECRET is not set");

  const timestamp = request.headers.get("X-LendLoop-Timestamp") ?? "";
  const header = request.headers.get("X-LendLoop-Signature") ?? "";
  if (!isFreshTimestamp(timestamp)) return reject("missing or stale timestamp");
  if (!header.startsWith("sha256=")) return reject("missing signature");
  if (Number(request.headers.get("Content-Length") ?? 0) > MAX_BODY_BYTES) {
    return reject("body too large");
  }

  const body = await request.text();
  if (body.length > MAX_BODY_BYTES) return reject("body too large");

  const message = `${timestamp}.${request.method}.${path}.${body}`;
  const valid = await verifyHex(secret, message, header.slice("sha256=".length));
  return valid ? body : reject("wrong signature");
}

function parseObject(body: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(body);
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

const isResult = (value: unknown): value is "sent" | "failed" =>
  value === "sent" || value === "failed";
const optionalString = (value: unknown) =>
  typeof value === "string" ? value.slice(0, 200) : undefined;

const http = httpRouter();

// Daily workflow, step 1: which loans need a reminder today?
http.route({
  path: "/n8n/overdue-loans",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    if ((await readVerifiedBody(request)) === null) return unauthorized();
    return json(await ctx.runQuery(internal.automation.overdueLoans, {}));
  }),
});

// Daily workflow, step 2: write each reminder's outcome back.
http.route({
  path: "/n8n/reminder-status",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const body = await readVerifiedBody(request);
    if (body === null) return unauthorized();
    const data = parseObject(body);
    if (
      data === null ||
      typeof data.loanId !== "string" ||
      typeof data.idempotencyKey !== "string" ||
      !isResult(data.status)
    ) {
      return json({ error: "Invalid body" }, 400);
    }
    const result = await ctx.runMutation(internal.automation.recordReminder, {
      loanId: data.loanId,
      idempotencyKey: data.idempotencyKey,
      status: data.status,
      channel: optionalString(data.channel),
      detail: optionalString(data.detail),
    });
    return json(result, result.ok ? 200 : 422);
  }),
});

// Notification workflow: confirm that a request notification went out.
http.route({
  path: "/n8n/notification-status",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const body = await readVerifiedBody(request);
    if (body === null) return unauthorized();
    const data = parseObject(body);
    if (
      data === null ||
      typeof data.eventId !== "string" ||
      !isResult(data.status)
    ) {
      return json({ error: "Invalid body" }, 400);
    }
    const result = await ctx.runMutation(internal.automation.recordNotification, {
      eventId: data.eventId,
      status: data.status,
      channel: optionalString(data.channel),
      detail: optionalString(data.detail),
    });
    return json(result, result.ok ? 200 : 422);
  }),
});

export default http;
