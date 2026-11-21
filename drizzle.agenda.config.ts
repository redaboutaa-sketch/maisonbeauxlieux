import { defineConfig } from "drizzle-kit";
// Generation only. See docs/agenda.md for the additive development rollout.
export default defineConfig({ dialect: "postgresql", schema: "./shared/agenda-db.ts", out: "./migrations/agenda" });
