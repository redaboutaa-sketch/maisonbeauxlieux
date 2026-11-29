import { boolean, index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./schema";
import { supportThreads } from "./support-db";

const instant = (name: string) => timestamp(name, { withTimezone: true });

// Rôle d'équipe explicite, en plus d'un accès actif à la messagerie (support_agents).
// Sans ligne ici, un membre garde l'ancien périmètre « agent » (fils attribués seulement).
export const planningRoles = pgTable("planning_roles", {
  userId: integer("user_id").primaryKey().references(() => users.id),
  role: text("role").$type<"planning" | "accueil">().notNull(),
  grantedBy: integer("granted_by").notNull().references(() => users.id),
  grantedAt: instant("granted_at").notNull().defaultNow(),
  revokedAt: instant("revoked_at"),
});

// Réglages des décisions de la direction (D3). Absence de ligne = valeur décidée par défaut (voir server/planning/permissions.ts).
export const planningSettings = pgTable("planning_settings", {
  key: text("key").primaryKey(),
  enabled: boolean("enabled").notNull().default(false),
  reason: text("reason").notNull(),
  updatedBy: integer("updated_by").notNull().references(() => users.id),
  updatedAt: instant("updated_at").notNull().defaultNow(),
});

// Clé d'idempotence par décision d'équipe : un rejeu (double clic, perte de réponse) ne produit aucun effet.
export const planningDecisions = pgTable("planning_decisions", {
  key: uuid("key").primaryKey(),
  threadId: uuid("thread_id").notNull().references(() => supportThreads.id),
  actorId: integer("actor_id").notNull().references(() => users.id),
  action: text("action").notNull(),
  fingerprint: text("fingerprint").notNull(),
  result: jsonb("result").$type<Record<string, unknown>>(),
  createdAt: instant("created_at").notNull().defaultNow(),
}, t => [index("planning_decisions_thread").on(t.threadId, t.createdAt)]);

// Alertes durables visibles par l'équipe (proposition devenue impossible, conflit à l'acceptation…).
export const planningAlerts = pgTable("planning_alerts", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  threadId: uuid("thread_id").references(() => supportThreads.id),
  kind: text("kind").notNull(),
  message: text("message").notNull(),
  data: jsonb("data").$type<Record<string, unknown>>(),
  createdAt: instant("created_at").notNull().defaultNow(),
  resolvedAt: instant("resolved_at"),
  resolvedBy: integer("resolved_by").references(() => users.id),
}, t => [index("planning_alerts_open").on(t.resolvedAt, t.createdAt), index("planning_alerts_thread").on(t.threadId)]);
