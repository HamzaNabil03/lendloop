import type { AuthConfig } from "convex/server";

// Convex validates every request's JWT against Clerk's issuer.
// CLERK_JWT_ISSUER_DOMAIN is set on the Convex deployment (see README).
export default {
  providers: [
    {
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN!,
      applicationID: "convex",
    },
  ],
} satisfies AuthConfig;
