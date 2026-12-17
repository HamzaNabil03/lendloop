import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// The landing page is public; everything under /dashboard and /admin needs a
// session. This is an early redirect, not the control: each page calls
// auth.protect() itself, and the Convex functions check user and role again.
// Clerk deprecated createRouteMatcher in favor of exactly those page checks:
// https://clerk.com/docs/guides/development/upgrading/upgrade-guides/migrate-from-create-route-matcher
const isProtectedRoute = createRouteMatcher(["/dashboard(.*)", "/admin(.*)"]);

/** The browser talks to Convex directly, over HTTPS and a WebSocket. */
function convexOrigins(): string[] {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url) return [];
  const { origin } = new URL(url);
  return [origin, origin.replace(/^http/, "ws")];
}

export default clerkMiddleware(
  async (auth, request) => {
    if (isProtectedRoute(request)) await auth.protect();
  },
  {
    // Clerk supplies the sources it needs itself. `strict` allows scripts by
    // nonce instead of 'unsafe-inline', which is why <ClerkProvider> is
    // `dynamic` in app/layout.tsx.
    contentSecurityPolicy: {
      strict: true,
      directives: {
        "connect-src": convexOrigins(),
        // Clerk's sign-in form draws its button texture from a data: image.
        "img-src": ["data:"],
        "base-uri": ["self"],
        "object-src": ["none"],
        "frame-ancestors": ["none"],
      },
    },
  },
);

export const config = {
  matcher: [
    // Skip Next.js internals and static files.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
    // Clerk's own frontend API routes, whatever their extension.
    "/__clerk/(.*)",
  ],
};
