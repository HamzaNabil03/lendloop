import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <section className="hero">
      <h1>There is nothing at this address</h1>
      <p>The link may be old, or mistyped.</p>
      <Link href="/" className="button primary">
        See the available tools
      </Link>
    </section>
  );
}
