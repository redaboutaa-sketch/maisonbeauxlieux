import { index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./schema";
import { supportThreads } from "./support-db";
import { agendaDossiers } from "./agenda-db";
import { paymentSettlements } from "./payment-db";
import type { ActionKind, Outcome, Source } from "./commercial";

const instant = (name: string) => timestamp(name, { withTimezone: true });

/** Une ligne par demande suivie : provenance déclarée (demandeur ou équipe), prochaine relance, issue. */
export const commercialSuivi = pgTable("commercial_suivi", {
  threadId: uuid("thread_id").primaryKey().references(() => supportThreads.id),
  source: text("source").$type<Source>(),
  nextOn: text("next_on"),
  outcome: text("outcome").$type<Outcome>().notNull().default("open"),
  reason: text("reason"),
  updatedBy: integer("updated_by").references(() => users.id),
  updatedAt: instant("updated_at").notNull().defaultNow(),
});
/** Journal des relances faites par l'équipe (aucun envoi automatique). */
export const commercialActions = pgTable("commercial_actions", {
  id: uuid("id").primaryKey(),
  threadId: uuid("thread_id").notNull().references(() => supportThreads.id),
  kind: text("kind").$type<ActionKind>().notNull(),
  note: text("note").notNull().default(""),
  actorId: integer("actor_id").notNull().references(() => users.id),
  at: instant("at").notNull().defaultNow(),
}, t => [index("commercial_actions_thread").on(t.threadId, t.at)]);
/** Heures offertes avec une inscription en formation : registre séparé des packs payants. */
export const commercialHeures = pgTable("commercial_heures", {
  id: uuid("id").primaryKey(),
  /** Dossier d'inscription : une seule attribution par inscription. */
  dossierId: uuid("dossier_id").notNull().unique().references(() => agendaDossiers.threadId),
  hours: integer("hours").notNull(),
  validityDays: integer("validity_days").notNull(),
  scope: text("scope").$type<"poste" | "salle">().notNull(),
  grantedBy: integer("granted_by").notNull().references(() => users.id),
  grantedAt: instant("granted_at").notNull().defaultNow(),
  cancelledAt: instant("cancelled_at"),
  cancelledBy: integer("cancelled_by").references(() => users.id),
  reason: text("reason"),
});
/** Locations couvertes par des heures offertes : la durée est toujours relue sur la réservation. */
export const commercialUtilisations = pgTable("commercial_utilisations", {
  rentalId: uuid("rental_id").primaryKey().references(() => agendaDossiers.threadId),
  grantId: uuid("grant_id").notNull().references(() => commercialHeures.id),
  /** Dispense de règlement enregistrée avec l'utilisation (levée si la location est détachée). */
  settlementId: uuid("settlement_id").references(() => paymentSettlements.id),
  actorId: integer("actor_id").notNull().references(() => users.id),
  at: instant("at").notNull().defaultNow(),
}, t => [index("commercial_utilisations_grant").on(t.grantId)]);
