import { defineConfig } from "drizzle-kit";
// Génération SQL uniquement (jamais push). Voir docs/photos-espaces.md.
export default defineConfig({ dialect: "postgresql", schema: "./shared/media-db.ts", out: "./migrations/media" });
