import { index, integer, jsonb, numeric, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { bookings, spaces, trainings, users } from "./schema";
import { supportThreads } from "./support-db";
import type { AgendaQuote, Schedule, Slot } from "./agenda";

const instant = (name: string) => timestamp(name, { withTimezone: true });
export const agendaPolicies = pgTable("agenda_policies", {
  spaceId: integer("space_id").primaryKey().references(() => spaces.id),
  data: jsonb("data").notNull().$type<Schedule>(),
  editorId: integer("editor_id").notNull().references(() => users.id),
  updatedAt: instant("updated_at").notNull().defaultNow(),
});
export const agendaSessions = pgTable("agenda_sessions", {
  id: uuid("id").primaryKey(),
  trainingId: integer("training_id").notNull().references(() => trainings.id),
  spaceId: integer("space_id").references(() => spaces.id),
  variant: text("variant"),
  capacity: integer("capacity").notNull(),
  slots: jsonb("slots").notNull().$type<Slot[]>(),
  firstAt: instant("first_at").notNull(),
  lastAt: instant("last_at").notNull(),
  deadline: instant("deadline"),
  location: text("location").notNull(),
  trainer: text("trainer"),
  status: text("status").notNull().default("draft"),
  priceOverride: numeric("price_override", { precision: 10, scale: 2 }),
  overrideReason: text("override_reason"),
  scheduleReason: text("schedule_reason"),
  /** Intervenant·e·s (formateur·rice, assistant·e·s) comptés dans la capacité totale de la salle ; null = non renseigné. */
  staff: integer("staff"),
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
}, t => [index("agenda_sessions_dates").on(t.status, t.firstAt, t.lastAt), index("agenda_sessions_training").on(t.trainingId)]);
export const agendaDossiers = pgTable("agenda_dossiers", {
  threadId: uuid("thread_id").primaryKey().references(() => supportThreads.id),
  kind: text("kind").$type<"training" | "interest" | "rental">().notNull(),
  sessionId: uuid("session_id").references(() => agendaSessions.id),
  trainingId: integer("training_id").references(() => trainings.id),
  spaceId: integer("space_id").references(() => spaces.id),
  status: text("status").notNull().default("received"),
  funding: text("funding"), fundingStatus: text("funding_status"),
  form: jsonb("form").notNull().$type<Record<string, string | number | null>>(),
  snapshot: jsonb("snapshot").notNull().$type<Omit<AgendaQuote, "fingerprint">>(),
  current: jsonb("current_slot").$type<Slot>(),
  proposal: jsonb("proposal").$type<Slot>(),
  proposalQuote: jsonb("proposal_quote").$type<Omit<AgendaQuote, "fingerprint">>(),
  validatedPrice: numeric("validated_price", { precision: 10, scale: 2 }),
  validatedReason: text("validated_reason"),
  updatedAt: instant("updated_at").notNull().defaultNow(),
  completedAt: instant("completed_at"),
}, t => [index("agenda_dossiers_session_state").on(t.sessionId, t.status), index("agenda_dossiers_space_state").on(t.spaceId, t.status)]);
export const agendaOccupations = pgTable("agenda_occupations", {
  id: uuid("id").primaryKey(),
  spaceId: integer("space_id").notNull().references(() => spaces.id),
  sessionId: uuid("session_id").references(() => agendaSessions.id),
  threadId: uuid("thread_id").references(() => agendaDossiers.threadId),
  type: text("type").$type<"training" | "rental" | "block" | "closure">().notNull(),
  startsAt: instant("starts_at").notNull(), endsAt: instant("ends_at").notNull(),
  before: integer("before").notNull().default(0), after: integer("after").notNull().default(0),
  note: text("note"),
  releasedAt: instant("released_at"),
}, t => [index("agenda_occupations_space_time").on(t.spaceId, t.releasedAt, t.startsAt, t.endsAt),
  index("agenda_occupations_session").on(t.sessionId), index("agenda_occupations_thread").on(t.threadId)]);
export const agendaEvents = pgTable("agenda_events", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  threadId: uuid("thread_id").references(() => agendaDossiers.threadId),
  sessionId: uuid("session_id").references(() => agendaSessions.id),
  spaceId: integer("space_id").references(() => spaces.id),
  occupationId: uuid("occupation_id").references(() => agendaOccupations.id),
  actorId: integer("actor_id").references(() => users.id),
  field: text("field").notNull(),
  from: text("from_value"),
  to: text("to_value"),
  reason: text("reason"),
  data: jsonb("data").$type<Record<string, unknown>>(),
  at: instant("at").notNull().defaultNow(),
}, t => [index("agenda_events_thread").on(t.threadId, t.id), index("agenda_events_session").on(t.sessionId, t.id)]);
