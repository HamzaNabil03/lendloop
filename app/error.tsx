"use client";

import { useEffect } from "react";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <section className="hero" role="alert">
      <h1>This page could not be loaded</h1>
      <p>Your listings and requests are safe. Check your connection, then try again.</p>
      <button type="button" className="primary" onClick={reset}>
        Try again
      </button>
      {error.digest && <p className="small muted">Error reference: {error.digest}</p>}
    </section>
  );
}
