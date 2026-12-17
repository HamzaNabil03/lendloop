"use client";

import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "@/convex/_generated/api";

/**
 * Makes sure the signed-in user has a row in Convex, then returns it.
 * `undefined` while loading, `null` when Convex has no session for the visitor.
 * Throws to the nearest error page when the row cannot be written.
 */
export function useCurrentUser() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const store = useMutation(api.users.store);
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  const [failure, setFailure] = useState<unknown>(null);

  useEffect(() => {
    if (isAuthenticated) store({}).catch(setFailure);
  }, [isAuthenticated, store]);

  // Without this the page would say "Loading" forever.
  if (failure !== null && !me) throw failure;
  if (isLoading) return undefined;
  if (!isAuthenticated) return null;
  return me ?? undefined;
}
