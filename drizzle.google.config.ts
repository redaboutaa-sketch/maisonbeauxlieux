import { defineConfig } from "drizzle-kit";
// Génération SQL uniquement (jamais push). Voir docs/avis-google.md.
export default defineConfig({ dialect: "postgresql", schema: "./shared/google-db.ts", out: "./migrations/google" });
