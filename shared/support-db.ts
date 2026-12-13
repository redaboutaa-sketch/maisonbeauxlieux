import { index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { spaces, trainings, trainingSessions, users } from "./schema";
import type { RequestKind, SupportCategory, SupportStatus } from "./support";

const instant = (name: string) => timestamp(name, { withTimezone: true });

export const supportAgents = pgTable("support_agents", {
  userId: integer("user_id").primaryKey().references(() => users.id),
  grantedBy: integer("granted_by").notNull().references(() => users.id),
  grantedAt: instant("granted_at").defaultNow().notNull(),
  revokedAt: instant("revoked_at"),
});

export const supportThreads = pgTable("support_threads", {
  id: uuid("id").primaryKey(),
  submissionKey: uuid("submission_key").unique().notNull(),
  submissionHash: text("submission_hash").notNull(),
  reference: text("reference").unique().notNull(),
  kind: text("kind").$type<RequestKind>().notNull().default("question"),
  category: text("category").$type<SupportCategory>().notNull(),
  status: text("status").$type<SupportStatus>().notNull().default("new"),
  subject: text("subject").notNull(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  phone: text("phone"),
  trainingId: integer("training_id").references(() => trainings.id),
  spaceId: integer("space_id").references(() => spaces.id),
  sessionId: integer("session_id").references(() => trainingSessions.id),
  contextLabel: text("context_label"),
  clientId: integer("client_id").references(() => users.id),
  assigneeId: integer("assignee_id").references(() => users.id),
  createdAt: instant("created_at").defaultNow().notNull(),
  updatedAt: instant("updated_at").defaultNow().notNull(),
}, t => [
  index("support_threads_client").on(t.clientId, t.updatedAt),
  index("support_threads_assignee").on(t.assigneeId, t.updatedAt),
  index("support_threads_status").on(t.status, t.updatedAt),
]);

export const supportMessages = pgTable("support_messages", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  threadId: uuid("thread_id").notNull().references(() => supportThreads.id),
  key: uuid("key").notNull(),
  authorId: integer("author_id").references(() => users.id),
  author: text("author").$type<"client" | "team" | "note">().notNull(),
  body: text("body").notNull(),
  createdAt: instant("created_at").defaultNow().notNull(),
}, t => [uniqueIndex("support_messages_key").on(t.threadId, t.key), index("support_messages_thread").on(t.threadId, t.id)]);

export const supportHistory = pgTable("support_history", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  threadId: uuid("thread_id").notNull().references(() => supportThreads.id),
  actorId: integer("actor_id").references(() => users.id),
  action: text("action").$type<"created" | "status" | "assignment" | "claimed" | "converted">().notNull(),
  fromValue: text("from_value"),
  toValue: text("to_value"),
  createdAt: instant("created_at").defaultNow().notNull(),
}, t => [index("support_history_thread").on(t.threadId, t.id)]);

export const supportClaims = pgTable("support_claims", {
  id: uuid("id").primaryKey(),
  threadId: uuid("thread_id").notNull().references(() => supportThreads.id),
  digest: text("digest").unique().notNull(),
  expiresAt: instant("expires_at").notNull(),
  revokedAt: instant("revoked_at"),
  createdAt: instant("created_at").defaultNow().notNull(),
}, t => [index("support_claims_thread").on(t.threadId, t.createdAt)]);

export const supportNotifications = pgTable("support_notifications", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  threadId: uuid("thread_id").notNull().references(() => supportThreads.id),
  audience: text("audience").$type<"client" | "team">().notNull(),
  recipientId: integer("recipient_id").references(() => users.id),
  kind: text("kind").$type<"created" | "message" | "status" | "assignment">().notNull(),
  eventKey: text("event_key").unique().notNull(),
  readAt: instant("read_at"),
  createdAt: instant("created_at").defaultNow().notNull(),
}, t => [
  index("support_notifications_thread").on(t.threadId, t.audience, t.readAt),
  index("support_notifications_recipient").on(t.recipientId, t.readAt),
]);

export const supportMail = pgTable("support_mail", {
  id: uuid("id").primaryKey(),
  threadId: uuid("thread_id").notNull().references(() => supportThreads.id),
  claimId: uuid("claim_id").references(() => supportClaims.id),
  eventKey: text("event_key").unique().notNull(),
  kind: text("kind").$type<"receipt" | "claim" | "team" | "reply" | "status" | "review" | "payment" | "payment_link">().notNull(),
  status: text("status").$type<"queued" | "sending" | "sent" | "failed" | "uncertain" | "expired">().notNull().default("queued"),
  attempts: integer("attempts").notNull().default(0),
  nextAt: instant("next_at").notNull().defaultNow(),
  startedAt: instant("started_at"),
  sentAt: instant("sent_at"),
  errorKind: text("error_kind"),
  createdAt: instant("created_at").defaultNow().notNull(),
}, t => [index("support_mail_ready").on(t.status, t.nextAt), index("support_mail_thread").on(t.threadId)]);

export const supportLimits = pgTable("support_limits", {
  key: text("key").primaryKey(),
  hits: integer("hits").notNull().default(1),
  expiresAt: instant("expires_at").notNull(),
}, t => [index("support_limits_expiry").on(t.expiresAt)]);

export const supportMailEvents = pgTable("support_mail_events", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  mailId: uuid("mail_id").notNull().references(() => supportMail.id),
  status: text("status").notNull(),
  reason: text("reason"),
  actorId: integer("actor_id").references(() => users.id),
  createdAt: instant("created_at").defaultNow().notNull(),
}, t => [index("support_mail_events_mail").on(t.mailId, t.id)]);
