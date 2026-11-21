import { readFile } from "node:fs/promises";
import { sql } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import * as support from "../shared/support-db";

if (process.env.REPLIT_DEPLOYMENT === "1" || process.env.NODE_ENV === "production" || !process.env.DATABASE_URL) {
  throw new Error("La mise à jour de la messagerie est réservée à la base de développement.");
}
const { db } = await import("../server/db");
try {
  const migration = await readFile(new URL("../migrations/support/0000_support_inbox.sql", import.meta.url), "utf8");
  const tables = Object.values(support).map(getTableConfig);
  await db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('maison-support-dev-schema'))`);
    const existing = await tx.execute<{ table_name: string; column_name: string }>(sql`
      select table_name, column_name from information_schema.columns where table_schema = 'public'
        and table_name like 'support\\_%'
    `);
    const present = tables.filter(table => existing.rows.some(row => row.table_name === table.name));
    if (present.length === 0) {
      for (const statement of migration.split("--> statement-breakpoint").map(s => s.trim()).filter(Boolean)) {
        if (!/^(?:CREATE TABLE "support_|ALTER TABLE "support_[a-z_]+" ADD CONSTRAINT|CREATE (?:UNIQUE )?INDEX "support_)/.test(statement)) {
          throw new Error("Instruction inattendue dans la mise à jour de la messagerie.");
        }
        await tx.execute(sql.raw(statement));
      }
      return;
    }
    if (present.length !== tables.length || tables.some(table =>
      table.columns.some(column => !existing.rows.some(row => row.table_name === table.name && row.column_name === column.name)))) {
      throw new Error("Le schéma de messagerie est incomplet. Aucun changement appliqué.");
    }
  });
  console.log("Schéma de messagerie disponible (développement).");
} finally {
  await db.$client.end();
}
