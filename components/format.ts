import { ConvexError } from "convex/values";

/** The message a Convex function threw on purpose, or a generic fallback. */
export function errorMessage(error: unknown): string {
  if (error instanceof ConvexError) {
    const data = error.data as { message?: unknown } | string;
    if (typeof data === "string") return data;
    if (typeof data?.message === "string") return data.message;
  }
  return "Something went wrong. Please try again.";
}

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

export function timeAgo(timestamp: number, now: number = Date.now()): string {
  const minutes = Math.round((timestamp - now) / 60_000);
  if (Math.abs(minutes) < 60) return relative.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relative.format(hours, "hour");
  return relative.format(Math.round(hours / 24), "day");
}

/** Loans count in UTC calendar days, like the rules in convex/lib/dates.ts. */
export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

const days = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** "Dec 5 – 8, 2026" */
export function formatRange(startDate: string, endDate: string): string {
  return days.formatRange(new Date(startDate), new Date(endDate));
}
