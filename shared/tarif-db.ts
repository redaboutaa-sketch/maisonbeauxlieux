import { sql } from "drizzle-orm";
import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import type { TarifGridData, TarifSnapshot } from "./tarif";

const instant = (name: string) => timestamp(name, { withTimezone: true });

/**
 * Versions de grille tarifaire. La grille active est recopiée dans le catalogue des espaces (spaces) et leurs règles
 * (agenda_policies), qui restent la seule source lue par le site, l'application et le calcul serveur. Cette table garde
 * la version, son statut, sa date d'effet et l'état précédent pour un retour arrière ciblé.
 */
export const tarifGrids = pgTable("tarif_grids", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  version: text("version").notNull(),
  /** draft : préparée, jamais appliquée · active : appliquée au catalogue · archived : remplacée ou retirée. */
  status: text("status").$type<"draft" | "active" | "archived">().notNull().default("draft"),
  /** Date d'effet (AAAA-MM-JJ, heure de Paris) fixée à l'activation ; jamais déduite de la date de lecture du document. */
  effectiveFrom: text("effective_from"),
  source: text("source").notNull(),
  data: jsonb("data").$type<TarifGridData>().notNull(),
  /** Valeurs remplacées lors de l'activation (prix, règles, contenus) : base du retour arrière. */
  previous: jsonb("previous").$type<TarifSnapshot>(),
  createdAt: instant("created_at").notNull().defaultNow(),
  activatedAt: instant("activated_at"),
  archivedAt: instant("archived_at"),
  note: text("note"),
}, t => [uniqueIndex("tarif_grids_version").on(t.version), index("tarif_grids_status").on(t.status),
  // Une seule grille active à la fois.
  uniqueIndex("tarif_grids_one_active").on(t.status).where(sql`status = 'active'`)]);
