import { defineConfig } from "drizzle-kit";

export default defineConfig({ dialect: "postgresql", schema: "./shared/tarif-db.ts", out: "./migrations/tarif" });
