import convex from "@convex-dev/eslint-plugin";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import { defineConfig, globalIgnores } from "eslint/config";

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  ...convex.configs.recommended,
  {
    // Type information lets the Convex rules tell a tool id from a user id.
    files: ["convex/**/*.ts"],
    languageOptions: { parserOptions: { project: "./tsconfig.test.json" } },
  },
  {
    files: ["convex/**/*.ts"],
    rules: {
      // Loan status depends on the calendar day, so these queries need the
      // clock. The cost is known: a page left open over midnight shows
      // yesterday's status until the data changes or it is reloaded.
      "@convex-dev/no-time-or-random-in-queries": "off",
    },
  },
  {
    // The typed `env` only exists inside functions; auth config is evaluated
    // at deploy time.
    files: ["convex/auth.config.ts"],
    rules: { "@convex-dev/no-process-env": "off" },
  },
  { linterOptions: { reportUnusedDisableDirectives: "error" } },
  globalIgnores([
    ".*/**", // Build output and local tool folders.
    "out/**",
    "next-env.d.ts",
    "convex/_generated/**",
  ]),
]);
