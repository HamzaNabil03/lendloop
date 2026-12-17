"use client";

import { Show, SignInButton, UserButton } from "@clerk/nextjs";
import { Authenticated, useQuery } from "convex/react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { api } from "@/convex/_generated/api";

function NavLink({ href, children }: { href: string; children: string }) {
  const current = usePathname().startsWith(href);
  return (
    <Link href={href} aria-current={current ? "page" : undefined}>
      {children}
    </Link>
  );
}

function AdminLink() {
  const me = useQuery(api.users.me);
  // Hiding the link is a convenience. The admin queries check the role again.
  return me?.role === "admin" ? <NavLink href="/admin">Admin</NavLink> : null;
}

export function Header() {
  return (
    <header className="header">
      <Link href="/" className="brand">
        <Image src="/logo.svg" alt="LendLoop" width={138} height={42} loading="eager" />
      </Link>
      <nav aria-label="Main">
        <Authenticated>
          <NavLink href="/dashboard">Dashboard</NavLink>
          <AdminLink />
        </Authenticated>
      </nav>
      {/* Clerk's state, not Convex's: whoever is signed in must be able to
          sign out, even when Convex does not accept the session. */}
      <Show when="signed-in">
        <UserButton />
      </Show>
      <Show when="signed-out">
        <SignInButton mode="modal" forceRedirectUrl="/dashboard">
          <button type="button">Sign in</button>
        </SignInButton>
      </Show>
    </header>
  );
}
