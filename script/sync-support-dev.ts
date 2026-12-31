import { readFile } from "node:fs/promises";
import { sql } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import * as support from "../shared/support-db";
import * as agenda from "../shared/agenda-db";
import * as review from "../shared/review-db";
import * as planning from "../shared/planning-db";
import * as credit from "../shared/credit-db";
import * as coworking from "../shared/coworking-db";
import * as media from "../shared/media-db";
import * as tarif from "../shared/tarif-db";
import * as payment from "../shared/payment-db";
import * as seo from "../shared/seo-db";
import * as geo from "../shared/geo-db";
import * as google from "../shared/google-db";
import * as modeles from "../shared/modeles-db";
import * as commercial from "../shared/commercial-db";
import * as elearning from "../shared/elearning-db";

if (process.env.REPLIT_DEPLOYMENT === "1" || process.env.NODE_ENV === "production" || !process.env.DATABASE_URL) {
  throw new Error("La mise à jour du schéma est réservée à la base de développement.");
}
const { db } = await import("../server/db");
const modules = {
  agenda: { tables: agenda, file: "agenda/0000_shared_agenda.sql", additions: ["agenda/0001_session_staff.sql"] },
  review: { tables: review, file: "review/0000_verified_reviews.sql" },
  support: { tables: support, file: "support/0000_support_inbox.sql" },
  planning: { tables: planning, file: "planning/0000_planning_accueil.sql" },
  credit: { tables: credit, file: "credit/0000_forfait_credit.sql" },
  coworking: { tables: coworking, file: "coworking/0000_coworking_favorites.sql" },
  media: { tables: media, file: "media/0000_space_photos.sql" },
  tarif: { tables: tarif, file: "tarif/0000_tarif_grids.sql" },
  payment: { tables: payment, file: "payment/0000_payment.sql" },
  seo: { tables: seo, file: "seo/0000_visibilite.sql", additions: ["seo/0001_materiel_formatrice.sql"] },
  geo: { tables: geo, file: "geo/0000_assistants.sql" },
  google: { tables: google, file: "google/0000_avis_google.sql" },
  modeles: { tables: modeles, file: "modeles/0000_modeles.sql" },
  commercial: { tables: commercial, file: "commercial/0000_commercial.sql" },
  elearning: { tables: elearning, file: "elearning/0000_elearning.sql" },
};
const module = process.argv[2] ?? "support";
const addColumn = /^ALTER TABLE "([a-z_]+)" ADD COLUMN "([a-z_]+)" [a-z ]+;?$/;
if (module !== "agenda" && module !== "review" && module !== "support" && module !== "planning" && module !== "credit" && module !== "coworking" && module !== "media" && module !== "tarif" && module !== "payment" && module !== "seo" && module !== "geo" && module !== "google" && module !== "modeles" && module !== "commercial" && module !== "elearning") throw new Error("Module inconnu.");
try {
  const config = modules[module];
  const migration = await readFile(new URL(`../migrations/${config.file}`, import.meta.url), "utf8");
  const tables = Object.values(config.tables).map(getTableConfig);
  const ddl = new RegExp(`^(?:CREATE TABLE "${module}_|ALTER TABLE "${module}_[a-z_]+" ADD CONSTRAINT|CREATE (?:UNIQUE )?INDEX "${module}_)`);
  await db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('maison-support-dev-schema'))`);
    const existing = await tx.execute<{ table_name: string; column_name: string }>(sql`
      select table_name, column_name from information_schema.columns where table_schema = 'public'
        and table_name like ${`${module}\\_%`}
    `);
    const present = tables.filter(table => existing.rows.some(row => row.table_name === table.name));
    // Ajouts ultérieurs : uniquement des colonnes facultatives (ADD COLUMN), appliquées si elles manquent.
    const additions: string[] = [];
    for (const file of ("additions" in config ? config.additions : []) as string[]) {
      for (const statement of (await readFile(new URL(`../migrations/${file}`, import.meta.url), "utf8")).split("--> statement-breakpoint").map(s => s.trim()).filter(Boolean)) {
        const match = addColumn.exec(statement);
        if (!match || !match[1].startsWith(`${module}_`) || / not null/i.test(statement)) throw new Error("Instruction inattendue dans la mise à jour additive.");
        additions.push(statement);
      }
    }
    if (present.length === 0) {
      for (const statement of migration.split("--> statement-breakpoint").map(s => s.trim()).filter(Boolean)) {
        if (!ddl.test(statement)) {
          throw new Error("Instruction inattendue dans la mise à jour additive.");
        }
        await tx.execute(sql.raw(statement));
      }
      for (const statement of additions) await tx.execute(sql.raw(statement));
      return;
    }
    for (const statement of additions) {
      const [, table, column] = addColumn.exec(statement)!;
      if (!existing.rows.some(row => row.table_name === table && row.column_name === column)) {
        await tx.execute(sql.raw(statement));
        existing.rows.push({ table_name: table, column_name: column });
      }
    }
    if (present.length !== tables.length || tables.some(table =>
      table.columns.some(column => !existing.rows.some(row => row.table_name === table.name && row.column_name === column.name)))) {
      throw new Error("Le schéma est incomplet. Aucun changement appliqué.");
    }
  });
  console.log(`Schéma ${module} disponible (développement).`);
} finally {
  await db.$client.end();
}
