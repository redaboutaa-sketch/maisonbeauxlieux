import { defineConfig } from "drizzle-kit";
// Génération SQL uniquement (jamais push). Voir docs/suivi-commercial.md.
export default defineConfig({ dialect: "postgresql", schema: "./shared/commercial-db.ts", out: "./migrations/commercial" });
