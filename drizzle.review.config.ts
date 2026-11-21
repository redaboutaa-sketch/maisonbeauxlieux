import { defineConfig } from "drizzle-kit";
// Generation only. Never push a partial schema to an existing database.
export default defineConfig({ dialect: "postgresql", schema: "./shared/review-db.ts", out: "./migrations/review" });
