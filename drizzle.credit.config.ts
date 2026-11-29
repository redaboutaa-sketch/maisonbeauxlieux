import { defineConfig } from "drizzle-kit";
// Génération SQL uniquement (jamais push). Voir docs/planning.md.
export default defineConfig({ dialect: "postgresql", schema: "./shared/credit-db.ts", out: "./migrations/credit" });
