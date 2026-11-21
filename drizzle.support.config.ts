import { defineConfig } from "drizzle-kit";

// Snapshot generation only. Do not run introspection/push with this partial
// schema: the rest of the application's tables and enum types are not listed.
export default defineConfig({
  dialect: "postgresql",
  schema: "./shared/support-db.ts",
  out: "./migrations/support",
});
