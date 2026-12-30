import { defineConfig } from "drizzle-kit";
// Génération SQL uniquement (jamais push). Voir docs/modeles.md.
export default defineConfig({ dialect: "postgresql", schema: "./shared/modeles-db.ts", out: "./migrations/modeles" });
