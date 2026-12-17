import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { Suspense } from "react";
import { Dashboard } from "@/components/Dashboard";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  await auth.protect();
  return (
    <Suspense fallback={<p className="muted">Loading your dashboard…</p>}>
      <Dashboard />
    </Suspense>
  );
}
