import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid, boolean } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { bookings, spaces, users } from "./schema";
import { supportThreads } from "./support-db";
import { agendaOccupations } from "./agenda-db";

const instant = (name: string) => timestamp(name, { withTimezone: true });

/**
 * Paiement en ligne (Stripe Checkout, paiement ponctuel). Trois états distincts, jamais un simple booléen :
 * - payment : à effectuer · réussi · expiré · annulé · exception (montant, devise ou référence incohérents) ;
 * - fulfillment : en attente · réalisé (réservation confirmée / pack attribué) · libéré (option rendue) · à reprendre ;
 * - refund : aucun · en attente · abouti · échoué (suivi seulement : aucun remboursement n'est déclenché par l'application).
 * Le montant est calculé par le serveur et figé avec la version de grille et les conditions acceptées.
 */
export const paymentOrders = pgTable("payment_orders", {
  id: uuid("id").primaryKey(),
  /** Référence lisible (rapprochement, Dashboard) : aucune donnée personnelle. */
  reference: text("reference").notNull(),
  /** rental : option sous réserve du paiement · pack : achat d'heures · settlement : règlement d'une réservation déjà confirmée. */
  kind: text("kind").$type<"rental" | "pack" | "settlement">().notNull(),
  userId: integer("user_id").notNull().references(() => users.id),
  threadId: uuid("thread_id").references(() => supportThreads.id),
  spaceId: integer("space_id").references(() => spaces.id),
  packHours: integer("pack_hours"),
  amountCents: integer("amount_cents").notNull(),
  currency: text("currency").notNull().default("eur"),
  label: text("label").notNull(),
  tarifVersion: text("tarif_version"),
  tarifFingerprint: text("tarif_fingerprint"),
  /** Conditions acceptées (créneau, format, validité du pack…) au moment de la commande. */
  terms: jsonb("terms").notNull().$type<Record<string, unknown>>(),
  /** Environnement Stripe de la commande : un événement d'un autre environnement n'est jamais appliqué. */
  livemode: boolean("livemode").notNull(),
  payment: text("payment").$type<"due" | "succeeded" | "expired" | "cancelled" | "exception">().notNull().default("due"),
  fulfillment: text("fulfillment").$type<"pending" | "done" | "released" | "exception">().notNull().default("pending"),
  refund: text("refund").$type<"none" | "pending" | "succeeded" | "failed">().notNull().default("none"),
  refundedCents: integer("refunded_cents").notNull().default(0),
  /** Dernier état connu de chaque remboursement Stripe (un état final ne régresse jamais vers « en attente »). */
  refunds: jsonb("refunds").notNull().default({}).$type<Record<string, { status: string; amount: number }>>(),
  /** Option temporaire (location) : occupation exclusive du créneau, libérée seulement après contrôle de l'état Stripe. */
  occupationId: uuid("occupation_id").references(() => agendaOccupations.id),
  holdUntil: instant("hold_until"),
  /** Pack attribué (ligne de forfait créée une seule fois). */
  bookingId: integer("booking_id").references(() => bookings.id),
  exception: text("exception"),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
  paidAt: instant("paid_at"),
  fulfilledAt: instant("fulfilled_at"),
}, t => [
  uniqueIndex("payment_orders_reference").on(t.reference),
  // Une seule commande ouverte par demande de location : pas de double option ni de double encaissement.
  uniqueIndex("payment_orders_open_thread").on(t.threadId).where(sql`payment = 'due' and thread_id is not null`),
  uniqueIndex("payment_orders_booking").on(t.bookingId),
  index("payment_orders_user").on(t.userId, t.createdAt),
  index("payment_orders_state").on(t.payment, t.fulfillment),
]);

/** Session Checkout : une ligne par tentative, créée avant l'appel Stripe (clé d'idempotence stable, paramètres rejouables). */
export const paymentAttempts = pgTable("payment_attempts", {
  id: uuid("id").primaryKey(),
  orderId: uuid("order_id").notNull().references(() => paymentOrders.id),
  idempotencyKey: text("idempotency_key").notNull(),
  /** creating : appel Stripe en cours ou résultat non enregistré (repris avec la même clé) · open · complete · expired · failed. */
  status: text("status").$type<"creating" | "open" | "complete" | "expired" | "failed">().notNull().default("creating"),
  params: jsonb("params").notNull().$type<Record<string, unknown>>(),
  sessionId: text("session_id"),
  url: text("url"),
  expiresAt: instant("expires_at").notNull(),
  paymentIntentId: text("payment_intent_id"),
  paymentStatus: text("payment_status"),
  error: text("error"),
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
}, t => [
  uniqueIndex("payment_attempts_key").on(t.idempotencyKey),
  uniqueIndex("payment_attempts_session").on(t.sessionId),
  index("payment_attempts_order").on(t.orderId, t.createdAt),
  index("payment_attempts_intent").on(t.paymentIntentId),
]);

/** Événements Stripe reçus (signature vérifiée) : enregistrés avant l'accusé de réception, dédupliqués par identifiant. */
export const paymentEvents = pgTable("payment_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  livemode: boolean("livemode").notNull(),
  objectId: text("object_id"),
  orderId: uuid("order_id").references(() => paymentOrders.id),
  /** Objet Stripe de l'événement (session, remboursement…) : rejouable sans dépendre d'un nouvel envoi. */
  data: jsonb("data").notNull().$type<Record<string, unknown>>(),
  stripeCreated: instant("stripe_created"),
  receivedAt: instant("received_at").notNull().defaultNow(),
  processedAt: instant("processed_at"),
  /** processed · ignored (hors périmètre ou autre environnement) · failed (repris par la réconciliation). */
  outcome: text("outcome"),
  error: text("error"),
  tries: integer("tries").notNull().default(0),
}, t => [index("payment_events_pending").on(t.processedAt, t.receivedAt)]);

/** Journal des transitions et des actions de l'équipe (reprise, retrait d'option) : auteur, date, motif. */
export const paymentJournal = pgTable("payment_journal", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  orderId: uuid("order_id").notNull().references(() => paymentOrders.id),
  actorId: integer("actor_id").references(() => users.id),
  action: text("action").notNull(),
  source: text("source").notNull(),
  reason: text("reason"),
  data: jsonb("data").$type<Record<string, unknown>>(),
  /** Clé d'idempotence : une même réalisation n'est journalisée qu'une fois. */
  eventKey: text("event_key"),
  at: instant("at").notNull().defaultNow(),
}, t => [index("payment_journal_order").on(t.orderId, t.id), uniqueIndex("payment_journal_event").on(t.eventKey)]);

/**
 * Décisions de l'équipe sur le règlement d'une réservation confirmée (hors Stripe), tracées et jamais supprimées :
 * - manual : règlement reçu hors ligne (espèces, carte sur place, virement…) : compté comme réglé, empêche un second encaissement ;
 * - exempt : aucun paiement en ligne requis (réglée autrement, geste commercial) : aucun bouton de paiement ;
 * - open : réservation antérieure à l'activation vérifiée par l'équipe (aucun règlement reçu) : ouverte au paiement en ligne.
 * Une saisie erronée est neutralisée (voidedAt, auteur, motif), jamais effacée.
 */
export const paymentSettlements = pgTable("payment_settlements", {
  id: uuid("id").primaryKey(),
  threadId: uuid("thread_id").notNull().references(() => supportThreads.id),
  /** verify : règlement déclaré « à vérifier » lors d'une régularisation rétroactive (aucun montant, aucune transaction). */
  kind: text("kind").$type<"manual" | "exempt" | "open" | "verify">().notNull(),
  amountCents: integer("amount_cents"),
  /** Règlement hors ligne : especes · carte · cheque · virement · autre. */
  method: text("method"),
  receivedOn: text("received_on"),
  reason: text("reason").notNull(),
  actorId: integer("actor_id").notNull().references(() => users.id),
  /** Clé d'idempotence de la saisie (double clic, nouvelle tentative réseau). */
  requestKey: text("request_key").notNull(),
  createdAt: instant("created_at").notNull().defaultNow(),
  voidedAt: instant("voided_at"),
  voidedBy: integer("voided_by").references(() => users.id),
  voidReason: text("void_reason"),
}, t => [uniqueIndex("payment_settlements_key").on(t.requestKey), index("payment_settlements_thread").on(t.threadId, t.createdAt)]);
