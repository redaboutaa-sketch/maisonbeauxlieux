import { index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./schema";
import type { GoogleReviewsSettings, RequestKind, RequestState } from "./google-reviews";

// Avis Google · tables additives. Les avis eux-mêmes ne sont JAMAIS enregistrés (règles de Google) : seulement réglages, compteurs et demandes.
const instant = (name: string) => timestamp(name, { withTimezone: true });
export const googleSettings = pgTable("google_settings", {
  id: integer("id").primaryKey(),
  value: jsonb("value").$type<GoogleReviewsSettings>().notNull(),
  /** Seules les prestations terminées après cette date peuvent recevoir une demande : jamais de rattrapage. */
  requestsSince: instant("requests_since"),
  updatedBy: integer("updated_by").references(() => users.id),
  updatedAt: instant("updated_at").notNull().defaultNow(),
});
export const googleUsage = pgTable("google_usage", {
  month: text("month").notNull(), source: text("source").notNull(),
  calls: integer("calls").notNull().default(0),
  lastSuccessAt: instant("last_success_at"),
  lastError: text("last_error"),
}, t => [primaryKey({ columns: [t.month, t.source] })]);
/** Une demande par prestation. L'adresse n'est pas recopiée : seule une empreinte sert à éviter les doublons. */
export const googleRequests = pgTable("google_requests", {
  id: uuid("id").primaryKey(),
  kind: text("kind").$type<RequestKind>().notNull(),
  subjectId: uuid("subject_id").notNull().unique(),
  personHash: text("person_hash").notNull(),
  status: text("status").$type<RequestState>().notNull().default("queued"),
  reason: text("reason"),
  attempts: integer("attempts").notNull().default(0),
  dueAt: instant("due_at").notNull(),
  startedAt: instant("started_at"), sentAt: instant("sent_at"),
  createdAt: instant("created_at").notNull().defaultNow(),
}, t => [index("google_requests_ready").on(t.status, t.dueAt), index("google_requests_person").on(t.personHash)]);
export const googleOptouts = pgTable("google_optouts", {
  personHash: text("person_hash").primaryKey(),
  createdAt: instant("created_at").notNull().defaultNow(),
});
