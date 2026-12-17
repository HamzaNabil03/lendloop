import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { AdminPanel } from "@/components/AdminPanel";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function AdminPage() {
  // A session is enough to load this page. Who is an admin is stored in
  // Convex, and every admin query and mutation checks it there.
  await auth.protect();
  return <AdminPanel />;
}
