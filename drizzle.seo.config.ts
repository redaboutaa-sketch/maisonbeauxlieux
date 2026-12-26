import { defineConfig } from "drizzle-kit";
// Génération SQL uniquement (jamais push). Voir docs/visibilite-referencement.md.
export default defineConfig({ dialect: "postgresql", schema: "./shared/seo-db.ts", out: "./migrations/seo" });
