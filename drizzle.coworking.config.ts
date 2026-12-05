import { defineConfig } from "drizzle-kit";
// Génération SQL uniquement (jamais push). Voir docs/coworking.md.
export default defineConfig({ dialect: "postgresql", schema: "./shared/coworking-db.ts", out: "./migrations/coworking" });
