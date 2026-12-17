import { defineApp } from "convex/server";
import { v } from "convex/values";

// All optional: the app runs without n8n. The code that reads a value decides
// what its absence means (deliveries are skipped, n8n's requests are refused).
const app = defineApp({
  env: {
    N8N_WEBHOOK_URL: v.optional(v.string()),
    CONVEX_TO_N8N_SECRET: v.optional(v.string()),
    N8N_TO_CONVEX_SECRET: v.optional(v.string()),
  },
});

export default app;
