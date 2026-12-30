import { defineConfig } from "drizzle-kit";
// Génération SQL uniquement (jamais push). Voir docs/e-learning.md.
export default defineConfig({ dialect: "postgresql", schema: "./shared/elearning-db.ts", out: "./migrations/elearning" });
