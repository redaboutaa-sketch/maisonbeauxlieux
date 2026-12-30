import { boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { trainings, users } from "./schema";
import type { LessonKind, QuizQuestion } from "./elearning";

const instant = (name: string) => timestamp(name, { withTimezone: true });

/** Module en ligne d'une formation du catalogue. Fermé par défaut ; ouvert, il n'est visible que des personnes inscrites. */
export const elearningModules = pgTable("elearning_modules", {
  id: uuid("id").primaryKey(),
  trainingId: integer("training_id").notNull().references(() => trainings.id),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  open: boolean("open").notNull().default(false),
  /** Journées pratiques à valider par l'équipe avant l'attestation. */
  practical: boolean("practical").notNull().default(true),
  updatedBy: integer("updated_by").references(() => users.id),
  updatedAt: instant("updated_at").notNull().defaultNow(),
});
export const elearningLessons = pgTable("elearning_lessons", {
  id: uuid("id").primaryKey(),
  moduleId: uuid("module_id").notNull().references(() => elearningModules.id),
  position: integer("position").notNull(),
  kind: text("kind").$type<LessonKind>().notNull(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  videoUrl: text("video_url"),
  fileName: text("file_name"),
  /** PDF en base64, servi uniquement aux personnes inscrites et à l'équipe. */
  fileData: text("file_data"),
  questions: jsonb("questions").notNull().$type<QuizQuestion[]>().default([]),
  passMark: integer("pass_mark").notNull().default(70),
  removedAt: instant("removed_at"),
}, t => [index("elearning_lessons_module").on(t.moduleId, t.position)]);
export const elearningAccess = pgTable("elearning_access", {
  id: uuid("id").primaryKey(),
  moduleId: uuid("module_id").notNull().references(() => elearningModules.id),
  userId: integer("user_id").notNull().references(() => users.id),
  grantedBy: integer("granted_by").references(() => users.id),
  grantedAt: instant("granted_at").notNull().defaultNow(),
  revokedAt: instant("revoked_at"),
  practicalAt: instant("practical_at"),
  practicalBy: integer("practical_by").references(() => users.id),
  certificateName: text("certificate_name"),
  certificateData: text("certificate_data"),
  certificateAt: instant("certificate_at"),
  certificateBy: integer("certificate_by").references(() => users.id),
}, t => [uniqueIndex("elearning_access_once").on(t.moduleId, t.userId)]);
export const elearningProgress = pgTable("elearning_progress", {
  accessId: uuid("access_id").notNull().references(() => elearningAccess.id),
  lessonId: uuid("lesson_id").notNull().references(() => elearningLessons.id),
  doneAt: instant("done_at"),
  bestScore: integer("best_score"),
  attempts: integer("attempts").notNull().default(0),
  updatedAt: instant("updated_at").notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.accessId, t.lessonId] })]);
/** Historique des connexions au module : une ligne par visite, sans adresse IP ni appareil. */
export const elearningVisits = pgTable("elearning_visits", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  accessId: uuid("access_id").notNull().references(() => elearningAccess.id),
  startedAt: instant("started_at").notNull().defaultNow(),
  lastAt: instant("last_at").notNull().defaultNow(),
}, t => [index("elearning_visits_access").on(t.accessId, t.lastAt)]);
