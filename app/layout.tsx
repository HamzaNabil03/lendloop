import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Header } from "@/components/Header";
import { ConvexClientProvider } from "./providers";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "LendLoop", template: "%s | LendLoop" },
  description:
    "A tool-lending board for the neighborhood. Borrow what you need. Lend what you don't.",
};

export const viewport: Viewport = { themeColor: "#f7f8f6" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        {/* `dynamic` hands Clerk the per-request CSP nonce set in proxy.ts. */}
        <ClerkProvider dynamic>
          <ConvexClientProvider>
            <Header />
            <main id="main" tabIndex={-1}>
              {children}
            </main>
          </ConvexClientProvider>
        </ClerkProvider>
      </body>
    </html>
  );
}
