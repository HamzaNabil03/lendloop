"use client";

import "./globals.css";

/** Shown when the root layout itself fails, so it brings its own <html>. */
export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <html lang="en">
      <body>
        <main>
          <title>LendLoop is unavailable</title>
          <h1>LendLoop could not start</h1>
          <p>Try again. If it keeps happening, the app may not be configured correctly.</p>
          <button type="button" className="primary" onClick={reset}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
