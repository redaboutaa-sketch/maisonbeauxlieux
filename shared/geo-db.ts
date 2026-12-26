import { date, index, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./schema";

// Assistants IA (administration › Visibilité › Suivi) · tables additives, vides au départ.
/** Visites identifiables par leur provenance : un simple total par jour, assistant et page. Ni adresse IP, ni identifiant, ni parcours. */
export const geoVisits = pgTable("geo_visits", {
  day: date("day").notNull(),
  assistant: text("assistant").notNull(),
  path: text("path").notNull(),
  visits: integer("visits").notNull().default(0),
}, t => [primaryKey({ columns: [t.day, t.assistant, t.path] })]);

/** Réponses d'assistants relevées à la main par la direction : jamais mélangées aux visites. */
export const geoCitations = pgTable("geo_citations", {
  id: uuid("id").primaryKey(),
  observedOn: date("observed_on").notNull(),
  assistant: text("assistant").notNull(),
  question: text("question").notNull(),
  result: text("result").$type<"cited" | "mentioned" | "absent">().notNull(),
  note: text("note").notNull().default(""),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("geo_citations_day").on(t.observedOn)]);
