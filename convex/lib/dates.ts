import { MAX_LOAN_DAYS } from "../constants";
import { invalid } from "./auth";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Today's calendar date in UTC as YYYY-MM-DD. */
export function todayUtc(now: number = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

function toMs(date: string): number {
  if (!DATE_RE.test(date)) invalid("Dates must be YYYY-MM-DD.");
  const ms = Date.parse(`${date}T00:00:00Z`);
  // Rejects impossible dates such as 2026-02-31, which Date.parse rolls over.
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== date) {
    invalid("That is not a real calendar date.");
  }
  return ms;
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toMs(to) - toMs(from)) / DAY_MS);
}

/** Validates a requested borrowing range. */
export function assertValidRange(startDate: string, endDate: string): void {
  const length = daysBetween(startDate, endDate);
  if (length < 0) invalid("The end date is before the start date.");
  if (startDate < todayUtc()) invalid("The start date is in the past.");
  if (length + 1 > MAX_LOAN_DAYS) {
    invalid(`A loan can last at most ${MAX_LOAN_DAYS} days.`);
  }
}

/**
 * The days an approved loan keeps the tool away. A loan past its end date that
 * was not marked returned still holds the tool today.
 */
export function heldRange(
  loan: { startDate: string; endDate: string },
  today: string = todayUtc(),
): { startDate: string; endDate: string } {
  return {
    startDate: loan.startDate,
    endDate: loan.endDate < today ? today : loan.endDate,
  };
}

/** Inclusive date ranges overlap. */
export function rangesOverlap(
  a: { startDate: string; endDate: string },
  b: { startDate: string; endDate: string },
): boolean {
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}
