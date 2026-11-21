import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { agendaDossiers } from "./agenda-db";
import { spaces, trainings, users } from "./schema";
import type { ReviewKind, ReviewStatus } from "./reviews";

const instant = (name: string) => timestamp(name, { withTimezone: true });

export const reviewInvites = pgTable("review_invites", {
  id: uuid("id").primaryKey(),
  threadId: uuid("thread_id").notNull().unique().references(() => agendaDossiers.threadId),
  kind: text("kind").$type<ReviewKind>().notNull(),
  trainingId: integer("training_id").references(() => trainings.id),
  spaceId: integer("space_id").references(() => spaces.id),
  title: text("title").notNull(),
  experienceDate: instant("experience_date").notNull(),
  digest: text("digest").unique(),
  expiresAt: instant("expires_at"),
  usedAt: instant("used_at"),
  createdAt: instant("created_at").notNull().defaultNow(),
}, t => [check("review_invite_context", sql`(${t.kind} = 'training' and ${t.trainingId} is not null and ${t.spaceId} is null)
  or (${t.kind} = 'rental' and ${t.spaceId} is not null and ${t.trainingId} is null)`),
  check("review_invite_token_fields", sql`(${t.digest} is null and ${t.expiresAt} is null and ${t.usedAt} is null)
    or (${t.digest} is not null and ${t.expiresAt} is not null)`)]);

export const reviewEntries = pgTable("review_entries", {
  id: uuid("id").primaryKey(),
  inviteId: uuid("invite_id").notNull().unique().references(() => reviewInvites.id),
  note: integer("note").notNull(),
  comment: text("comment").notNull(),
  displayName: text("display_name").notNull(),
  profession: text("profession").notNull(),
  consent: boolean("consent").notNull(),
  consentVersion: text("consent_version").notNull(),
  status: text("status").$type<ReviewStatus>().notNull(),
  version: integer("version").notNull().default(0),
  createdAt: instant("created_at").notNull().defaultNow(),
  publishedAt: instant("published_at"),
  withdrawnAt: instant("withdrawn_at"),
}, t => [
  index("review_entries_public").on(t.status, t.publishedAt, t.id),
  check("review_entry_valid_note", sql`${t.note} between 1 and 5`),
  check("review_entry_publication", sql`${t.status} in ('pending','internal','published','hidden','withdrawn')
    and (${t.status} <> 'published' or (${t.consent} and ${t.publishedAt} is not null and ${t.withdrawnAt} is null))`),
]);

export const reviewEvents = pgTable("review_events", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  entryId: uuid("entry_id").notNull().references(() => reviewEntries.id),
  actorId: integer("actor_id").notNull().references(() => users.id),
  from: text("from").$type<ReviewStatus>().notNull(),
  to: text("to").$type<ReviewStatus>().notNull(),
  reason: text("reason").notNull(),
  note: text("note"),
  createdAt: instant("created_at").notNull().defaultNow(),
}, t => [index("review_events_entry").on(t.entryId, t.id)]);
