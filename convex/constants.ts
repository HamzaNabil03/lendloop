// Shared between the Convex backend and the Next.js UI.

export const CATEGORIES = [
  "power tools",
  "hand tools",
  "garden",
  "kitchen",
  "camping",
  "cleaning",
  "other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CONDITIONS = ["like new", "good", "fair", "worn"] as const;
export type Condition = (typeof CONDITIONS)[number];

export const MAX_LOAN_DAYS = 30;
export const MAX_NAME_LENGTH = 80;
export const MAX_DESCRIPTION_LENGTH = 500;

// Every request emails the tool's owner, so requests are limited per borrower.
export const MAX_REQUESTS_PER_DAY = 20;
export const MAX_LISTINGS_PER_USER = 100;
/** Upper bound on what one list query reads. The newest tools win. */
export const MAX_LISTED_TOOLS = 200;
