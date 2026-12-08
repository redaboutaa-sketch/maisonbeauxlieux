import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { bookings, forfaitSlots, spaces, users } from "./schema";
import { supportThreads } from "./support-db";

const instant = (name: string) => timestamp(name, { withTimezone: true });

/**
 * Forfaits (D6/D7) · Une seule source de solde : crédit de l'offre − heures des anciens créneaux confirmés (forfait_slots)
 * − minutes des réservations du planning rattachées et actives (credit_uses). Le registre credit_movements trace chaque
 * mouvement (débit, ajustement, restitution, correction) mais n'entre jamais dans le calcul du solde.
 */
export const creditMovements = pgTable("credit_movements", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  bookingId: integer("booking_id").notNull().references(() => bookings.id),
  /** Ancien créneau de forfait (Mon compte). */
  slotId: integer("slot_id").references(() => forfaitSlots.id),
  /** Réservation du planning rattachée au forfait. */
  threadId: uuid("thread_id").references(() => supportThreads.id),
  kind: text("kind").$type<"debit" | "adjustment" | "restitution" | "correction" | "credit">().notNull(),
  /** Variation de consommation en minutes : positive = consommée, négative = rendue au solde. */
  minutes: integer("minutes").notNull(),
  /** credit : attribution d'un pack payé en ligne (minutes négatives = ajoutées ; trace seulement, jamais additionnée au solde). */
  /** reservation · constat (débit antérieur au registre) · deplacement · annulation · direction (correction explicite). */
  source: text("source").$type<"reservation" | "constat" | "deplacement" | "annulation" | "direction" | "achat">().notNull(),
  /** Clé d'idempotence : un mouvement au plus par fait (double clic, rejeu). */
  eventKey: text("event_key").notNull(),
  actorId: integer("actor_id").references(() => users.id),
  reason: text("reason"),
  data: jsonb("data").$type<Record<string, unknown>>(),
  at: instant("at").notNull().defaultNow(),
}, t => [uniqueIndex("credit_movements_event").on(t.eventKey), index("credit_movements_booking").on(t.bookingId, t.id)]);

/** Réservation du planning réglée par un forfait : consommation en minutes de temps client (marges exclues). */
export const creditUses = pgTable("credit_uses", {
  threadId: uuid("thread_id").primaryKey().references(() => supportThreads.id),
  bookingId: integer("booking_id").notNull().references(() => bookings.id),
  spaceId: integer("space_id").references(() => spaces.id),
  minutes: integer("minutes").notNull(),
  startsAt: instant("starts_at").notNull(),
  /** active : comptée dans la consommation ; released : rendue au solde (annulation avant le début ou correction). */
  status: text("status").$type<"active" | "released">().notNull().default("active"),
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
}, t => [index("credit_uses_booking").on(t.bookingId, t.status)]);

/**
 * Validité proposée : 12 mois calendaires depuis la date d'achat validée. Enregistrée seulement quand cette date est fiable
 * et postérieure à l'entrée en vigueur de la règle : aucun forfait existant n'expire rétroactivement.
 */
export const creditValidity = pgTable("credit_validity", {
  bookingId: integer("booking_id").primaryKey().references(() => bookings.id),
  purchasedOn: text("purchased_on").notNull(),
  expiresOn: text("expires_on").notNull(),
  source: text("source").notNull(),
  recordedBy: integer("recorded_by").references(() => users.id),
  reason: text("reason").notNull(),
  at: instant("at").notNull().defaultNow(),
});

/** Avis d'échéance J-30 / J-7 : un au plus par forfait, par échéance et par type. */
export const creditNotices = pgTable("credit_notices", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  bookingId: integer("booking_id").notNull().references(() => bookings.id),
  kind: text("kind").$type<"j30" | "j7">().notNull(),
  eventKey: text("event_key").notNull(),
  status: text("status").$type<"pending" | "sent" | "failed">().notNull().default("pending"),
  error: text("error"),
  at: instant("at").notNull().defaultNow(),
  sentAt: instant("sent_at"),
}, t => [uniqueIndex("credit_notices_event").on(t.eventKey)]);
