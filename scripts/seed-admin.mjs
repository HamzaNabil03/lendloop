// Creates a test admin:  npm run seed:admin
//
// 1. Creates the account in Clerk, which is where passwords live.
// 2. Gives it the admin role in Convex, which is where roles live.
// The login is written to .env.admin, which git ignores. Safe to run again.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const LOGIN_FILE = ".env.admin";
const NAME = { first_name: "Test", last_name: "Admin" };

function fail(message) {
  console.error(`\n${message}\n`);
  process.exit(1);
}

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const secretKey = process.env.CLERK_SECRET_KEY ?? "";
const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";
if (!secretKey || !publishableKey) fail("The Clerk keys are missing from .env.local.");
// A known test admin must never exist where real people sign in.
if (!secretKey.startsWith("sk_test_") || !publishableKey.startsWith("pk_test_")) {
  fail("This only works with Clerk development keys (sk_test_ and pk_test_).");
}

async function clerk(method, path, body) {
  const response = await fetch(`https://api.clerk.com/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${secretKey}`, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) {
    fail(`Clerk refused: ${data.errors?.map((e) => e.long_message ?? e.message).join(" ")}`);
  }
  return data;
}

// Keep the login from an earlier run, or one the developer typed in the file.
const saved = existsSync(LOGIN_FILE)
  ? Object.fromEntries(
      readFileSync(LOGIN_FILE, "utf8")
        .split(/\r?\n/)
        .filter((line) => /^\w+=/.test(line))
        .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
    )
  : {};
// Clerk sends no mail to "+clerk_test" addresses; their code is always 424242.
const email = saved.ADMIN_EMAIL || "admin+clerk_test@example.com";
const password = saved.ADMIN_PASSWORD || randomBytes(12).toString("base64url");

const found = await clerk("GET", `/users?email_address=${encodeURIComponent(email)}`);
let user = found[0];
if (user && user.private_metadata?.seededBy !== "lendloop") {
  fail(`${email} belongs to an account this script did not create. Nothing was changed.`);
}
if (user && !saved.ADMIN_PASSWORD) {
  fail(`${email} exists, but ${LOGIN_FILE} with its password is gone. Delete that user in Clerk and run this again.`);
}
if (!user) {
  // Save first: an account whose password nobody knows is useless.
  writeFileSync(LOGIN_FILE, `# Test admin for local development. Do not share.\nADMIN_EMAIL=${email}\nADMIN_PASSWORD=${password}\n`);
  user = await clerk("POST", "/users", {
    ...NAME,
    email_address: [email],
    password,
    private_metadata: { seededBy: "lendloop" },
  });
}

// Convex identifies a user by the token's issuer and subject.
const host = Buffer.from(publishableKey.split("_")[2], "base64").toString().replace(/\$$/, "");
const args = {
  tokenIdentifier: `https://${host}|${user.id}`,
  name: `${NAME.first_name} ${NAME.last_name}`,
  email,
};
const run = spawnSync(
  process.execPath,
  ["node_modules/convex/bin/main.js", "run", "seed:admin", JSON.stringify(args)],
  { stdio: "inherit" },
);
if (run.status !== 0) fail("The Clerk account is ready, but Convex did not accept it. Fix the error above and run this again.");

console.log(`\nThe test admin is ready. Its email and password are in ${LOGIN_FILE}.`);
