import { boolean, index, integer, jsonb, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { trainings, users } from "./schema";
import { agendaSessions } from "./agenda-db";
import type { TrainingCategory } from "./training-categories";
import type { BookingState, ModelQuestion } from "./modeles";

const instant = (name: string) => timestamp(name, { withTimezone: true });
const price = (name: string) => numeric(name, { precision: 8, scale: 2 });

/** Prestations proposées aux modèles (tarif TTC, questionnaire). */
export const modelesPrestations = pgTable("modeles_prestations", {
  id: uuid("id").primaryKey(),
  title: text("title").notNull(),
  technique: text("technique").$type<TrainingCategory>().notNull(),
  trainingId: integer("training_id").references(() => trainings.id),
  description: text("description").notNull().default(""),
  conditions: text("conditions").notNull().default(""),
  duration: integer("duration").notNull(),
  price: price("price").notNull(),
  questions: jsonb("questions").notNull().$type<ModelQuestion[]>().default([]),
  active: boolean("active").notNull().default(false),
  updatedBy: integer("updated_by").references(() => users.id),
  updatedAt: instant("updated_at").notNull().defaultNow(),
});
/** Rendez-vous ouverts aux modèles : toujours pendant une session de formation (salle et formatrice déjà réservées). */
export const modelesCreneaux = pgTable("modeles_creneaux", {
  id: uuid("id").primaryKey(),
  serviceId: uuid("service_id").notNull().references(() => modelesPrestations.id),
  sessionId: uuid("session_id").notNull().references(() => agendaSessions.id),
  startAt: instant("start_at").notNull(), endAt: instant("end_at").notNull(),
  capacity: integer("capacity").notNull(),
  lastMinutePrice: price("last_minute_price"),
  status: text("status").$type<"open" | "cancelled">().notNull().default("open"),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: instant("created_at").notNull().defaultNow(),
}, t => [index("modeles_creneaux_start").on(t.status, t.startAt), index("modeles_creneaux_session").on(t.sessionId)]);
export const modelesReservations = pgTable("modeles_reservations", {
  id: uuid("id").primaryKey(),
  slotId: uuid("slot_id").notNull().references(() => modelesCreneaux.id),
  status: text("status").$type<BookingState>().notNull(),
  firstName: text("first_name").notNull(), lastName: text("last_name").notNull(),
  email: text("email").notNull(), phone: text("phone").notNull(),
  /** Tarif annoncé au moment de la réservation. */
  price: price("price").notNull(),
  /** Réponses (identifiants des questions répondues « oui ») et précisions : effacées à l'annulation ou 30 jours après le rendez-vous. */
  answers: jsonb("answers").$type<{ yes: { id: string; label: string }[]; note: string }>(),
  consentAt: instant("consent_at"),
  needsCheck: boolean("needs_check").notNull().default(false),
  offeredUntil: instant("offered_until"),
  source: text("source").$type<"site" | "team">().notNull().default("site"),
  cancelledBy: text("cancelled_by").$type<"client" | "team" | "slot" | "delay">(),
  reason: text("reason"),
  handledBy: integer("handled_by").references(() => users.id),
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
}, t => [index("modeles_reservations_slot").on(t.slotId, t.status),
  uniqueIndex("modeles_reservations_once").on(t.slotId, t.email).where(sql`status in ('review', 'confirmed', 'offered', 'waitlist')`)]);
export const modelesMails = pgTable("modeles_mails", {
  id: uuid("id").primaryKey(),
  bookingId: uuid("booking_id").notNull().references(() => modelesReservations.id),
  kind: text("kind").$type<"confirmed" | "review" | "waitlist" | "offer" | "reminder" | "cancelled" | "moved" | "team">().notNull(),
  eventKey: text("event_key").notNull().unique(),
  status: text("status").$type<"queued" | "sending" | "sent" | "failed" | "uncertain" | "skipped">().notNull().default("queued"),
  attempts: integer("attempts").notNull().default(0),
  nextAt: instant("next_at").notNull().defaultNow(),
  startedAt: instant("started_at"), sentAt: instant("sent_at"),
  errorKind: text("error_kind"),
  createdAt: instant("created_at").notNull().defaultNow(),
}, t => [index("modeles_mails_ready").on(t.status, t.nextAt), index("modeles_mails_booking").on(t.bookingId)]);
