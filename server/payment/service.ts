// Paiement en ligne (Stripe Checkout hébergé, paiement ponctuel) des locations acceptées et des packs d'heures.
import { type TaxBreakdown } from "@shared/vat";
const toCentsSafe = (v: string) => { try { return Number(toCents(v)); } catch { return null; } };
// Principes : le serveur calcule le montant ; une option temporaire protège le créneau (même contrôle de chevauchement que
// les réservations) ; la réalisation (réservation confirmée, pack attribué) n'a lieu qu'une fois, après un paiement vérifié
// auprès de Stripe, depuis le webhook, le retour client ou la réconciliation — jamais sur un simple clic ou une URL de retour.
import { randomBytes, randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, lte, sql } from "drizzle-orm";
import type Stripe from "stripe";
import {
  FORFAIT_HOURS, agendaDossiers, agendaEvents, agendaOccupations, bookings, creditMovements, creditValidity, paymentAttempts, paymentEvents,
  paymentJournal, paymentOrders, planningAlerts, spaces, supportThreads, tarifGrids, users,
} from "@shared/schema";
import { parisLocal, type Slot } from "@shared/agenda";
import type { TarifGridData } from "@shared/tarif";
import { db } from "../db";
import { limit, notifyClient, queueSupportMail, SupportError, type Tx } from "../support/service";
import { checkConflict, lockRooms, roomConfiguration } from "../agenda/rooms";
import { notifyAgendaClient } from "../agenda/sessions";
import { readSettings } from "../planning/permissions";
import { validityRuleFrom } from "../planning/credit";
import { forfaitBalances, validityEnd } from "../planning/balance";
import { currentTarif } from "../tarif/grid";
import { paymentConfig, stripeClient } from "./config";
import { settlementState } from "./settlement-state";

type Store = typeof db | Tx;
type Order = typeof paymentOrders.$inferSelect;
type Attempt = typeof paymentAttempts.$inferSelect;
export type Surface = "app" | "site";

const MAX_ATTEMPTS = 5;
const CREATING_GRACE_MS = 2 * 60_000;
const IDEMPOTENCY_WINDOW_MS = 23 * 3600_000;
/** Étiquette d'intégration (suivi des parcours dans le Dashboard). */
const INTEGRATION_ID = "mbl-checkout-vkqrtzmh";

/** Montant décimal exact (« 39.00 ») → centimes, sans arrondi flottant ni ajout de taxe (montants déjà TTC). */
export function toCents(amount: string | number | null | undefined) {
  const text = String(amount ?? "").trim();
  const match = /^(\d{1,8})(?:[.,](\d{1,2}))?$/.exec(text);
  if (!match) throw new SupportError(409, "Montant indisponible : le tarif doit être validé par l’équipe.");
  return Number(match[1]) * 100 + Number((match[2] ?? "0").padEnd(2, "0"));
}
export const euros = (cents: number) => `${(cents / 100).toFixed(2).replace(".", ",").replace(",00", "")} €`;
const reference = () => `MBL-P-${parisLocal(new Date()).slice(0, 10).replace(/-/g, "")}-${randomBytes(4).toString("hex").toUpperCase()}`;

async function journal(store: Store, orderId: string, action: string, source: string, data: Record<string, unknown> = {}, extra: { actorId?: number | null; reason?: string | null; eventKey?: string } = {}) {
  await store.insert(paymentJournal).values({ orderId, action, source, data, actorId: extra.actorId ?? null, reason: extra.reason ?? null, eventKey: extra.eventKey ?? null })
    .onConflictDoNothing();
}
async function alert(store: Store, order: Order, kind: string, message: string, data: Record<string, unknown> = {}) {
  await store.insert(planningAlerts).values({ threadId: order.threadId, kind, message: `${order.reference} : ${message}`, data: { order: order.id, ...data } });
}

// ——— Packs : vente en ligne seulement si la direction l'a activée et si la validité est établie ———

export type PackRule = { kind: "days"; days: number; label: string } | { kind: "months"; months: 12; label: string };
export async function packSales(store: Store = db) {
  const settings = await readSettings(store);
  const [grid] = await store.select({ data: tarifGrids.data }).from(tarifGrids).where(eq(tarifGrids.status, "active"));
  const packs = (grid?.data as TarifGridData | undefined)?.packs ?? [];
  const confirmed = packs.length > 0 && packs.every(p => p.validityStatus === "confirmed");
  const rule = (hours: number): PackRule | null => {
    const pack = packs.find(p => p.hours === hours);
    if (confirmed && pack) return { kind: "days", days: pack.validityDays, label: `${pack.validityDays} jours à compter de l’achat` };
    return validityRuleFrom() ? { kind: "months", months: 12, label: "12 mois calendaires à compter de l’achat" } : null;
  };
  const config = paymentConfig();
  const reason = !config.enabled ? "Le paiement en ligne n’est pas encore ouvert."
    : !settings.packOnlineSales ? "L’achat en ligne des packs ouvrira dès que leur durée de validité sera confirmée. En attendant, l’équipe vous renseigne."
    : !rule(10) ? "La règle de validité des packs n’est pas encore en vigueur." : null;
  // Catalogue public : nom de la grille, heures, validité réellement appliquée (jamais une durée seulement proposée).
  const catalog = [10, 30, 60, 90].map(hours => {
    const pack = packs.find(p => p.hours === hours);
    const applied = rule(hours);
    return { hours, name: pack?.name ?? `Pack ${hours} h`, enabled: reason === null && settings.packSale(hours) && applied !== null,
      validity: applied?.label ?? null, proposedValidityDays: !confirmed && pack ? pack.validityDays : null };
  });
  return { enabled: reason === null, reason, rule, catalog, gridValidities: confirmed ? "confirmed" as const : "proposed" as const };
}
const packExpiry = (rule: PackRule, purchasedOn: string) => rule.kind === "months" ? validityEnd(purchasedOn)
  : new Date(Date.parse(`${purchasedOn}T12:00:00Z`) + rule.days * 86_400_000).toISOString().slice(0, 10);

// ——— Location : option temporaire après acceptation de l'équipe ———

/**
 * Acceptation « sous réserve du paiement » : le créneau a été revérifié (assessRental, verrou de la salle) par l'appelant.
 * Crée l'occupation exclusive (même table et même contrôle que les réservations confirmées) et la commande à payer.
 */
export async function holdRental(tx: Tx, input: { threadId: string; clientId: number | null; spaceId: number; slot: Slot; price: string; label: string; formula: string | null; actorId: number; now?: Date; tax?: TaxBreakdown }) {
  const config = paymentConfig();
  if (!config.enabled) throw new SupportError(409, "Le paiement en ligne n’est pas ouvert : confirmez avec un règlement auprès de l’équipe.");
  if (!input.clientId) throw new SupportError(409, "Le demandeur n’a pas de compte client rattaché : il ne peut pas payer en ligne. Confirmez avec un règlement auprès de l’équipe ou invitez-le à rattacher sa demande.");
  const cents = toCents(input.price);
  if (cents <= 0) throw new SupportError(409, "Aucun montant à régler : confirmez directement la réservation.");
  const now = input.now ?? new Date();
  const start = Date.parse(input.slot.start);
  const holdUntil = new Date(Math.min(now.getTime() + config.holdHours * 3600_000, start - config.minutes * 60_000));
  if (holdUntil.getTime() < now.getTime() + config.minutes * 60_000) {
    throw new SupportError(409, "Créneau trop proche pour un paiement en ligne (le délai de paiement dépasserait le début) : confirmez avec un règlement auprès de l’équipe.");
  }
  const { policy } = await roomConfiguration(tx, input.spaceId);
  const occupationId = randomUUID();
  await tx.insert(agendaOccupations).values({ id: occupationId, type: "rental", threadId: input.threadId, spaceId: input.spaceId,
    startsAt: new Date(input.slot.start), endsAt: new Date(input.slot.end), before: policy?.before ?? 0, after: policy?.after ?? 0,
    note: "Option : paiement en ligne attendu" });
  const tarif = await currentTarif(tx);
  const id = randomUUID();
  const [order] = await tx.insert(paymentOrders).values({
    id, reference: reference(), kind: "rental", userId: input.clientId, threadId: input.threadId, spaceId: input.spaceId, amountCents: cents, currency: "eur",
    label: input.label, tarifVersion: tarif.version, tarifFingerprint: tarif.fingerprint, livemode: config.livemode, occupationId, holdUntil, createdBy: input.actorId,
    // Montant encaissé = price (TTC). Tarif horaire HT : décomposition du devis conservée telle quelle (aucun recalcul, jamais de TVA ajoutée ici).
    terms: { slot: input.slot, formula: input.formula, price: input.price, taxes: "TTC", ...(input.tax && toCentsSafe(input.price) === input.tax.ttcCents && { tax: input.tax }),
      acceptedBy: "équipe", conditions: "Réservation confirmée à réception du paiement." },
  }).returning();
  await journal(tx, id, "option_creee", "equipe", { holdUntil: holdUntil.toISOString(), amountCents: cents }, { actorId: input.actorId });
  return order;
}

// ——— Création ou reprise d'une session Checkout ———

const returnUrls = (order: Order, surface: Surface) => {
  const c = paymentConfig();
  const base = surface === "app" ? c.origins.app : c.origins.site;
  return { success_url: `${base}/paiement/retour?commande=${order.id}`, cancel_url: `${base}/paiement/retour?commande=${order.id}&abandon=1` };
};

function sessionParams(order: Order, email: string | null, surface: Surface, expiresAt: Date): Stripe.Checkout.SessionCreateParams {
  const c = paymentConfig();
  const metadata = { mbl_order: order.id, mbl_reference: order.reference, mbl_kind: order.kind, mbl_env: c.env };
  return {
    mode: "payment", locale: "fr", client_reference_id: order.id, metadata,
    line_items: [{ quantity: 1, price_data: { currency: "eur", unit_amount: order.amountCents, product_data: { name: order.label } } }],
    payment_intent_data: { description: `${order.reference} · ${order.label}`, metadata },
    ...(email ? { customer_email: email } : {}),
    expires_at: Math.floor(expiresAt.getTime() / 1000),
    submit_type: order.kind === "rental" ? "book" : "pay",
    ...(c.paymentMethodConfiguration ? { payment_method_configuration: c.paymentMethodConfiguration } : {}),
    integration_identifier: INTEGRATION_ID,
    ...returnUrls(order, surface),
  } as Stripe.Checkout.SessionCreateParams;
}

async function lockOrder(tx: Tx, id: string) {
  const [order] = await tx.select().from(paymentOrders).where(eq(paymentOrders.id, id)).for("update");
  if (!order) throw new SupportError(404, "Commande introuvable.");
  return order;
}

/** Vérifie que la commande peut encore être payée ; pour une location, que l'option protège toujours le créneau. */
async function payable(tx: Tx, order: Order, now: Date) {
  if (order.payment !== "due") throw new SupportError(409, order.payment === "succeeded" ? "Ce paiement a déjà été reçu." : "Ce paiement n’est plus ouvert. Actualisez la page.");
  if (order.livemode !== paymentConfig().livemode) throw new SupportError(409, "Commande créée dans un autre environnement de paiement.");
  if (order.kind === "rental") {
    const [dossier] = await tx.select().from(agendaDossiers).where(eq(agendaDossiers.threadId, order.threadId!)).for("update");
    const [occupation] = order.occupationId ? await tx.select().from(agendaOccupations).where(eq(agendaOccupations.id, order.occupationId)) : [];
    if (!dossier || dossier.status !== "payment" || !occupation || occupation.releasedAt) throw new SupportError(409, "Cette option n’est plus active. L’équipe revient vers vous.");
    if (!order.holdUntil || order.holdUntil.getTime() <= now.getTime() + 60_000) throw new SupportError(409, "Le délai de paiement de cette option est dépassé. L’équipe revient vers vous.");
    if (dossier.validatedPrice == null || toCents(dossier.validatedPrice) !== order.amountCents) {
      throw new SupportError(409, "Le montant de cette réservation a changé : l’équipe doit vous adresser une nouvelle proposition.");
    }
    return { start: occupation.startsAt };
  }
  if (order.kind === "settlement") {
    // Règlement d'une réservation confirmée : mêmes contrôles qu'à l'affichage, relus sous verrou du dossier.
    await tx.select({ id: agendaDossiers.threadId }).from(agendaDossiers).where(eq(agendaDossiers.threadId, order.threadId!)).for("update");
    const state = await settlementState(tx, order.threadId!, now);
    if (state.block) throw new SupportError(409, state.block);
    if (state.clientId !== order.userId) throw new SupportError(404, "Commande introuvable.");
    if (state.remainingCents !== order.amountCents) throw new SupportError(409, "Le montant à régler a changé. Actualisez la page.");
    return { start: null };
  }
  return { start: null };
}

export async function startCheckout(userId: number, orderId: string, surface: Surface) {
  const config = paymentConfig();
  if (!config.enabled) throw new SupportError(503, "Le paiement en ligne est momentanément indisponible. Contactez l’équipe.");
  await limit(db, "payment-checkout", String(userId), 12, 3600_000);
  const now = new Date();
  const prepared = await db.transaction(async tx => {
    const order = await lockOrder(tx, orderId);
    if (order.userId !== userId) throw new SupportError(404, "Commande introuvable.");
    const { start } = await payable(tx, order, now);
    const attempts = await tx.select().from(paymentAttempts).where(eq(paymentAttempts.orderId, order.id)).orderBy(desc(paymentAttempts.createdAt));
    // Réutilisation contrôlée : une session encore ouverte pour cet achat est renvoyée telle quelle.
    const open = attempts.find(a => a.status === "open" && a.url && a.expiresAt.getTime() > now.getTime() + 5 * 60_000);
    if (open) return { reuse: open };
    const creating = attempts.find(a => a.status === "creating" && now.getTime() - a.createdAt.getTime() < IDEMPOTENCY_WINDOW_MS);
    if (creating) {
      if (now.getTime() - creating.createdAt.getTime() < CREATING_GRACE_MS) throw new SupportError(409, "Le paiement est en cours de préparation. Réessayez dans un instant.");
      return { resume: creating };
    }
    if (attempts.length >= MAX_ATTEMPTS) throw new SupportError(429, "Nombre maximal de tentatives atteint pour ce paiement. Contactez l’équipe.");
    const expiresAt = new Date(now.getTime() + config.minutes * 60_000);
    if (start && expiresAt.getTime() > start.getTime()) throw new SupportError(409, "Le créneau commence trop tôt pour un paiement en ligne. Contactez l’équipe.");
    // L'option couvre au moins toute la durée de la session payable : jamais d'option libérée pendant qu'un paiement reste possible.
    if (order.kind === "rental" && order.holdUntil && order.holdUntil < expiresAt) {
      await tx.update(paymentOrders).set({ holdUntil: expiresAt, updatedAt: now }).where(eq(paymentOrders.id, order.id));
    }
    const [user] = await tx.select({ email: users.email }).from(users).where(eq(users.id, userId));
    const params = sessionParams(order, user?.email ?? null, surface, expiresAt);
    const [attempt] = await tx.insert(paymentAttempts).values({ id: randomUUID(), orderId: order.id, idempotencyKey: `mbl:${order.id}:${attempts.length + 1}`,
      status: "creating", params: params as unknown as Record<string, unknown>, expiresAt }).returning();
    await journal(tx, order.id, "session_demandee", surface, { attempt: attempt.id, expiresAt: expiresAt.toISOString() });
    return { create: attempt };
  });
  if ("reuse" in prepared && prepared.reuse) return { url: prepared.reuse.url!, reused: true };
  const attempt = ("resume" in prepared ? prepared.resume : prepared.create)!;
  const session = await createSession(attempt);
  if (!session.url) throw new SupportError(503, "Le paiement n’a pas pu être préparé. Réessayez dans quelques minutes.");
  return { url: session.url, reused: "resume" in prepared };
}

/** Appel Stripe avec la clé d'idempotence de la tentative, puis enregistrement ; compensation si Stripe refuse. */
async function createSession(attempt: Attempt) {
  let session: Stripe.Checkout.Session;
  try {
    session = await stripeClient().checkout.sessions.create(attempt.params as unknown as Stripe.Checkout.SessionCreateParams, { idempotencyKey: attempt.idempotencyKey });
  } catch (error) {
    const stripeError = error as { type?: string; statusCode?: number; code?: string };
    // Refus définitif (paramètres, clé) : tentative close, l'option reste protégée jusqu'à son échéance. Erreur réseau ou état
    // incertain : la tentative reste « creating » et sera reprise avec la même clé (aucune session en double).
    const definitive = stripeError.statusCode != null && stripeError.statusCode >= 400 && stripeError.statusCode < 500 && stripeError.statusCode !== 409 && stripeError.statusCode !== 429;
    if (definitive) {
      await db.update(paymentAttempts).set({ status: "failed", error: `${stripeError.type ?? "erreur"}${stripeError.code ? `:${stripeError.code}` : ""}`, updatedAt: new Date() })
        .where(and(eq(paymentAttempts.id, attempt.id), eq(paymentAttempts.status, "creating")));
      await journal(db, attempt.orderId, "session_refusee", "stripe", { attempt: attempt.id, type: stripeError.type, code: stripeError.code });
    }
    console.error(`Paiement : création de session impossible (${stripeError.type ?? "réseau"})`);
    throw new SupportError(503, "Le paiement n’a pas pu être préparé. Réessayez dans quelques minutes.");
  }
  await db.update(paymentAttempts).set({ status: session.status === "open" ? "open" : session.status === "complete" ? "complete" : "expired", sessionId: session.id, url: session.url,
    paymentStatus: session.payment_status, updatedAt: new Date() }).where(eq(paymentAttempts.id, attempt.id));
  return session;
}

// ——— Commande d'un pack ———

export async function startPackCheckout(userId: number, input: { spaceId: number; hours: number; accepted: boolean }, surface: Surface) {
  if (!input.accepted) throw new SupportError(400, "Acceptez les conditions du pack pour continuer.");
  const type = `forfait_${input.hours}h` as keyof typeof FORFAIT_HOURS;
  if (!(type in FORFAIT_HOURS)) throw new SupportError(400, "Pack inconnu.");
  await limit(db, "payment-pack", String(userId), 8, 3600_000);
  const orderId = await db.transaction(async tx => {
    const sales = await packSales(tx);
    if (!sales.enabled) throw new SupportError(409, sales.reason!);
    if (!sales.catalog.find(c => c.hours === input.hours)?.enabled) throw new SupportError(409, "Ce pack n’est pas proposé à la vente en ligne pour le moment.");
    const rule = sales.rule(input.hours)!;
    const [space] = await tx.select().from(spaces).where(and(eq(spaces.id, input.spaceId), eq(spaces.isActive, true)));
    if (!space) throw new SupportError(404, "Espace introuvable.");
    const price = { 10: space.price10h, 30: space.price30h, 60: space.price60h, 90: space.price90h }[input.hours as 10 | 30 | 60 | 90];
    const cents = toCents(price);
    // Une commande de pack ouverte identique est reprise (double clic, retour arrière du navigateur) au lieu d'en créer une autre.
    const [existing] = await tx.select().from(paymentOrders).where(and(eq(paymentOrders.userId, userId), eq(paymentOrders.kind, "pack"), eq(paymentOrders.spaceId, space.id),
      eq(paymentOrders.packHours, input.hours), eq(paymentOrders.payment, "due"), eq(paymentOrders.amountCents, cents))).orderBy(desc(paymentOrders.createdAt)).limit(1);
    if (existing && Date.now() - existing.createdAt.getTime() < 6 * 3600_000) return existing.id;
    const tarif = await currentTarif(tx);
    const id = randomUUID();
    await tx.insert(paymentOrders).values({ id, reference: reference(), kind: "pack", userId, spaceId: space.id, packHours: input.hours, amountCents: cents, currency: "eur",
      label: `Pack ${input.hours} h · ${space.name}`, tarifVersion: tarif.version, tarifFingerprint: tarif.fingerprint, livemode: paymentConfig().livemode, createdBy: userId,
      terms: { hours: input.hours, price, taxes: "TTC", validity: rule, space: space.name, conditions: "Heures utilisables dans cet espace, sans remise supplémentaire, pendant la durée de validité indiquée." } });
    await journal(tx, id, "commande_pack", surface, { amountCents: cents, validity: rule });
    return id;
  });
  return { orderId, ...(await startCheckout(userId, orderId, surface)) };
}

// ——— Rapprochement d'une session Stripe (webhook, retour client, réconciliation) ———

export type ApplyOutcome = "hors_perimetre" | "autre_environnement" | "fait" | "deja_fait" | "en_attente" | "expire" | "exception" | "aucun_changement";

/** Point unique de réalisation : verrou de la commande, contrôle du paiement réel, réalisation une seule fois. */
export async function applySession(session: Stripe.Checkout.Session, source: string, actorId: number | null = null): Promise<{ outcome: ApplyOutcome; orderId?: string }> {
  const orderId = session.metadata?.mbl_order ?? session.client_reference_id;
  if (!orderId || !/^[0-9a-f-]{36}$/.test(orderId)) return { outcome: "hors_perimetre" };
  return db.transaction(async tx => {
    const [order] = await tx.select().from(paymentOrders).where(eq(paymentOrders.id, orderId)).for("update");
    if (!order) return { outcome: "hors_perimetre" as const };
    const now = new Date();
    if (session.livemode !== order.livemode || session.livemode !== paymentConfig().livemode) {
      await journal(tx, order.id, "environnement_incoherent", source, { session: session.id, livemode: session.livemode }, { eventKey: `mode:${session.id}` });
      await alert(tx, order, "payment_mode", "événement d’un autre environnement Stripe ignoré (aucun droit attribué).", { session: session.id });
      return { outcome: "autre_environnement" as const, orderId: order.id };
    }
    let [attempt] = await tx.select().from(paymentAttempts).where(eq(paymentAttempts.sessionId, session.id)).for("update");
    if (!attempt) {
      // Session créée mais non enregistrée (coupure après l'appel Stripe) : rattachée à la tentative « creating » de la commande.
      [attempt] = await tx.select().from(paymentAttempts).where(and(eq(paymentAttempts.orderId, order.id), eq(paymentAttempts.status, "creating")))
        .orderBy(asc(paymentAttempts.createdAt)).limit(1).for("update");
      if (attempt) await tx.update(paymentAttempts).set({ sessionId: session.id, url: session.url ?? null }).where(eq(paymentAttempts.id, attempt.id));
    }
    if (!attempt || attempt.orderId !== order.id) {
      await journal(tx, order.id, "session_inconnue", source, { session: session.id }, { eventKey: `inconnue:${session.id}` });
      await tx.update(paymentOrders).set({ exception: "Session Stripe inconnue rattachée à cette commande : vérification manuelle.", updatedAt: now }).where(eq(paymentOrders.id, order.id));
      return { outcome: "exception" as const, orderId: order.id };
    }
    const intent = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id ?? null;
    const terminal = attempt.status === "complete" || attempt.status === "expired";
    const nextStatus = session.status === "complete" ? "complete" : session.status === "expired" ? "expired" : "open";
    if (!terminal || nextStatus === "complete") {
      await tx.update(paymentAttempts).set({ status: nextStatus, paymentStatus: session.payment_status, paymentIntentId: intent ?? attempt.paymentIntentId, updatedAt: now })
        .where(eq(paymentAttempts.id, attempt.id));
    }
    if (session.status === "complete" && session.payment_status === "paid") {
      if (order.payment === "succeeded" && order.fulfillment === "done") return { outcome: "deja_fait" as const, orderId: order.id };
      const coherent = session.amount_total === order.amountCents && session.currency === order.currency && session.metadata?.mbl_order === order.id;
      if (!coherent) {
        if (order.payment !== "exception") {
          await tx.update(paymentOrders).set({ payment: "exception", fulfillment: "exception", paidAt: now, updatedAt: now,
            exception: `Paiement reçu incohérent (montant ${session.amount_total ?? "?"} ${session.currency ?? "?"} pour ${order.amountCents} ${order.currency}) : aucune réalisation automatique.` })
            .where(eq(paymentOrders.id, order.id));
          await journal(tx, order.id, "paiement_incoherent", source, { session: session.id, amount: session.amount_total, currency: session.currency }, { eventKey: `incoherent:${session.id}` });
          await alert(tx, order, "payment_mismatch", "paiement reçu avec un montant, une devise ou une référence incohérents : à traiter par l’équipe.");
        }
        return { outcome: "exception" as const, orderId: order.id };
      }
      if (order.payment !== "succeeded") {
        await tx.update(paymentOrders).set({ payment: "succeeded", paidAt: now, updatedAt: now }).where(eq(paymentOrders.id, order.id));
        await journal(tx, order.id, "paiement_recu", source, { session: session.id, paymentIntent: intent }, { eventKey: `paye:${order.id}`, actorId });
      }
      const fresh = { ...order, payment: "succeeded" as const, paidAt: order.paidAt ?? now };
      const done = await fulfill(tx, fresh, { session: session.id, paymentIntent: intent }, source, actorId);
      return { outcome: done ? "fait" as const : "exception" as const, orderId: order.id };
    }
    if (session.status === "complete") {
      // Moyen de paiement différé (non pris en charge en V1) : pas de réalisation, option conservée, traitement par l'équipe.
      if (!order.exception) {
        await tx.update(paymentOrders).set({ exception: "Paiement à confirmation différée : non pris en charge automatiquement, vérification par l’équipe.", updatedAt: now })
          .where(eq(paymentOrders.id, order.id));
        await alert(tx, order, "payment_delayed", "paiement en attente de confirmation bancaire (moyen différé) : vérifiez dans Stripe.");
      }
      return { outcome: "en_attente" as const, orderId: order.id };
    }
    if (session.status === "expired") {
      const released = await releaseIfDue(tx, order, now, source);
      return { outcome: released ? "expire" as const : "aucun_changement" as const, orderId: order.id };
    }
    return { outcome: "en_attente" as const, orderId: order.id };
  });
}

/** Réalisation métier unique (verrou de la commande détenu par l'appelant). */
async function fulfill(tx: Tx, order: Order, refs: { session: string; paymentIntent: string | null }, source: string, actorId: number | null) {
  const now = new Date();
  if (order.fulfillment === "done") return true;
  const fail = async (message: string) => {
    await tx.update(paymentOrders).set({ fulfillment: "exception", exception: message, updatedAt: now }).where(eq(paymentOrders.id, order.id));
    await journal(tx, order.id, "realisation_a_reprendre", source, { message }, { eventKey: `exception:${order.id}:${order.fulfillment}` });
    await alert(tx, order, "payment_fulfillment", `paiement reçu, ${message}`);
    return false;
  };
  if (order.kind === "pack") {
    const sales = await packSales(tx);
    const rule = (order.terms as { validity?: PackRule }).validity ?? sales.rule(order.packHours ?? 0);
    if (!rule) return fail("validité du pack non établie : attribution à faire par la direction.");
    const purchasedOn = parisLocal(order.paidAt ?? now).slice(0, 10);
    const [booking] = await tx.insert(bookings).values({ userId: order.userId, spaceId: order.spaceId, bookingType: `forfait_${order.packHours}h`, amount: (order.amountCents / 100).toFixed(2),
      status: "confirmed", paymentStatus: "paid", stripeSessionId: refs.session, stripePaymentIntentId: refs.paymentIntent, paymentType: "full",
      notes: `Achat en ligne ${order.reference}` }).returning({ id: bookings.id });
    await tx.insert(creditValidity).values({ bookingId: booking.id, purchasedOn, expiresOn: packExpiry(rule, purchasedOn), source: "paiement_en_ligne",
      reason: `Paiement en ligne ${order.reference} (${rule.label})` });
    await tx.insert(creditMovements).values({ bookingId: booking.id, kind: "credit", minutes: -(order.packHours ?? 0) * 60, source: "achat",
      eventKey: `pack:${order.id}:credit`, data: { order: order.id, reference: order.reference, validity: rule } });
    await tx.update(paymentOrders).set({ fulfillment: "done", bookingId: booking.id, fulfilledAt: now, exception: null, updatedAt: now }).where(eq(paymentOrders.id, order.id));
    await journal(tx, order.id, "pack_attribue", source, { bookingId: booking.id, hours: order.packHours, expiresOn: packExpiry(rule, purchasedOn) }, { eventKey: `fait:${order.id}`, actorId });
    return true;
  }
  if (order.kind === "settlement") return settleBooking(tx, order, refs, source, actorId, fail);
  const [dossier] = await tx.select().from(agendaDossiers).where(eq(agendaDossiers.threadId, order.threadId!)).for("update");
  if (!dossier) return fail("dossier introuvable.");
  const slot = (order.terms as { slot: Slot }).slot;
  const [occupation] = order.occupationId ? await tx.select().from(agendaOccupations).where(eq(agendaOccupations.id, order.occupationId)) : [];
  let protectedSlot = Boolean(occupation && !occupation.releasedAt && dossier.status === "payment");
  if (!protectedSlot) {
    // Option libérée entre-temps (délai dépassé, retrait) : reprise seulement si le créneau est encore libre et la demande ouverte.
    if (!["payment", "review", "received"].includes(dossier.status) || Date.parse(slot.start) <= now.getTime()) {
      return fail(`la réservation ne peut plus être honorée automatiquement (demande « ${dossier.status} »). Décidez avec le client (créneau ou remboursement dans Stripe).`);
    }
    await lockRooms(tx, [order.spaceId]);
    const { policy } = await roomConfiguration(tx, order.spaceId!);
    try { await checkConflict(tx, order.spaceId!, slot, policy, { threadId: order.threadId! }); } catch {
      return fail("le créneau a été attribué entre-temps : aucune double réservation n’est créée. Proposez un autre créneau ou remboursez dans Stripe.");
    }
    const occupationId = randomUUID();
    await tx.insert(agendaOccupations).values({ id: occupationId, type: "rental", threadId: order.threadId, spaceId: order.spaceId!, startsAt: new Date(slot.start), endsAt: new Date(slot.end),
      before: policy?.before ?? 0, after: policy?.after ?? 0 });
    await tx.update(paymentOrders).set({ occupationId }).where(eq(paymentOrders.id, order.id));
    protectedSlot = true;
  }
  await tx.update(agendaOccupations).set({ note: null }).where(and(eq(agendaOccupations.threadId, order.threadId!), isNull(agendaOccupations.releasedAt)));
  await tx.update(agendaDossiers).set({ status: "confirmed", current: slot, validatedPrice: (order.amountCents / 100).toFixed(2), updatedAt: now }).where(eq(agendaDossiers.threadId, dossier.threadId));
  const [event] = await tx.insert(agendaEvents).values({ threadId: dossier.threadId, actorId, spaceId: order.spaceId, field: "status", from: dossier.status, to: "confirmed",
    reason: "Paiement en ligne reçu : réservation confirmée", data: { payment: { order: order.id, reference: order.reference, amountCents: order.amountCents, paymentIntent: refs.paymentIntent } } }).returning();
  await tx.update(paymentOrders).set({ fulfillment: "done", fulfilledAt: now, exception: null, updatedAt: now }).where(eq(paymentOrders.id, order.id));
  await journal(tx, order.id, "reservation_confirmee", source, { event: event.id }, { eventKey: `fait:${order.id}`, actorId });
  // Notification après l'écriture métier, par la file durable : une panne d'envoi n'annule ni ne rejoue le paiement.
  await notifyAgendaClient(tx, dossier.threadId, `event:${event.id}`);
  return true;
}

/**
 * Parcours A : paiement reçu pour une réservation déjà confirmée. Aucune nouvelle confirmation ni nouvelle occupation :
 * le statut de la réservation ne change pas, seul le règlement est enregistré. Une réservation devenue inéligible (annulée,
 * montant réduit) n'est jamais réactivée : anomalie signalée à l'équipe (remboursement ou régularisation dans Stripe).
 */
async function settleBooking(tx: Tx, order: Order, refs: { session: string; paymentIntent: string | null }, source: string, actorId: number | null, fail: (message: string) => Promise<boolean>) {
  const now = new Date();
  const [dossier] = await tx.select().from(agendaDossiers).where(eq(agendaDossiers.threadId, order.threadId!)).for("update");
  if (!dossier) return fail("dossier introuvable.");
  if (!["confirmed", "completed"].includes(dossier.status)) {
    return fail(`paiement reçu alors que la réservation est « ${dossier.status} » : elle n’est pas réactivée. Remboursez dans Stripe ou régularisez avec le client.`);
  }
  const state = await settlementState(tx, dossier.threadId, now);
  if (state.overpaid) {
    return fail(`paiement reçu au-delà du montant validé (${euros(state.paidCents)} réglés pour ${euros(state.dueCents)}) : remboursez l’excédent dans Stripe ou régularisez.`);
  }
  const [thread] = await tx.select().from(supportThreads).where(eq(supportThreads.id, dossier.threadId));
  const [event] = await tx.insert(agendaEvents).values({ threadId: dossier.threadId, actorId, spaceId: order.spaceId, field: "payment", from: null,
    to: state.remainingCents === 0 ? "paid" : "partial",
    reason: state.remainingCents === 0 ? "Paiement en ligne reçu : réservation réglée" : `Paiement en ligne reçu : ${euros(order.amountCents)} (reste ${euros(state.remainingCents)})`,
    data: { payment: { order: order.id, reference: order.reference, amountCents: order.amountCents, paymentIntent: refs.paymentIntent } } }).returning();
  await tx.update(paymentOrders).set({ fulfillment: "done", fulfilledAt: now, exception: null, updatedAt: now }).where(eq(paymentOrders.id, order.id));
  await journal(tx, order.id, "reglement_enregistre", source, { event: event.id, remainingCents: state.remainingCents }, { eventKey: `fait:${order.id}`, actorId });
  // Avis dans l'espace client et reçu de règlement (file durable, clé unique : un seul e-mail par paiement). Aucune nouvelle
  // confirmation de réservation n'est envoyée.
  if (thread) await notifyClient(tx, thread, "status", `payment:${order.id}`);
  await queueSupportMail(tx, dossier.threadId, "payment", `payment-mail:${order.id}`);
  return true;
}

/**
 * Libère l'option d'une commande impayée seulement si son échéance est passée ET qu'aucune session ne peut encore être payée
 * (toutes les tentatives sont expirées ou en échec, état vérifié auprès de Stripe par l'appelant).
 */
async function releaseIfDue(tx: Tx, order: Order, now: Date, source: string) {
  if (order.payment !== "due") return false;
  if (order.kind === "rental" && order.holdUntil && order.holdUntil > now) return false;
  const live = await tx.select({ id: paymentAttempts.id }).from(paymentAttempts)
    .where(and(eq(paymentAttempts.orderId, order.id), inArray(paymentAttempts.status, ["creating", "open"])));
  if (live.length) return false;
  if (order.kind === "pack" || order.kind === "settlement") {
    const attempts = await tx.select({ id: paymentAttempts.id }).from(paymentAttempts).where(eq(paymentAttempts.orderId, order.id));
    if (!attempts.length && now.getTime() - order.createdAt.getTime() < 3600_000) return false;
  }
  await closeOrder(tx, order, "expired", now, source, null, order.kind === "rental" ? "Délai de paiement dépassé : option libérée, la demande repasse en étude." : null, "review");
  return true;
}

async function closeOrder(tx: Tx, order: Order, payment: "expired" | "cancelled", now: Date, source: string, actorId: number | null, clientReason: string | null, dossierNext: "review" | "refused" | "cancelled", internal?: string) {
  await tx.update(paymentOrders).set({ payment, fulfillment: order.kind === "rental" ? "released" : "pending", updatedAt: now }).where(eq(paymentOrders.id, order.id));
  if (order.kind === "rental") {
    if (order.occupationId) await tx.update(agendaOccupations).set({ releasedAt: now }).where(and(eq(agendaOccupations.id, order.occupationId), isNull(agendaOccupations.releasedAt)));
    const [dossier] = await tx.select().from(agendaDossiers).where(eq(agendaDossiers.threadId, order.threadId!)).for("update");
    if (dossier?.status === "payment") {
      await tx.update(agendaDossiers).set({ status: dossierNext, updatedAt: now, ...(dossierNext === "review" ? {} : { validatedPrice: dossier.validatedPrice }) }).where(eq(agendaDossiers.threadId, dossier.threadId));
      const [event] = await tx.insert(agendaEvents).values({ threadId: dossier.threadId, actorId, spaceId: order.spaceId, field: "status", from: "payment", to: dossierNext,
        reason: clientReason, data: { payment: { order: order.id, reference: order.reference, closed: payment }, internalReason: internal } }).returning();
      await notifyAgendaClient(tx, dossier.threadId, `event:${event.id}`);
      if (payment === "expired") await alert(tx, order, "payment_expired", "option expirée sans paiement : la demande repasse en étude.");
    }
  }
  // Règlement d'une réservation confirmée : la réservation reste confirmée (aucun changement de statut, aucun e-mail).
  const action = order.kind === "settlement" ? (payment === "expired" ? "session_expiree" : "reglement_annule") : payment === "expired" ? "option_expiree" : "option_retiree";
  await journal(tx, order.id, action, source, order.kind === "settlement" ? {} : { dossierNext }, { actorId, reason: internal ?? clientReason, eventKey: `ferme:${order.id}` });
}

// ——— Synchronisation avec Stripe (retour client, réconciliation, action de l'équipe) ———

/** Relit chaque session non terminale de la commande auprès de Stripe et applique son état réel. */
export async function syncOrder(orderId: string, source: string, actorId: number | null = null) {
  const attempts = await db.select().from(paymentAttempts).where(eq(paymentAttempts.orderId, orderId)).orderBy(asc(paymentAttempts.createdAt));
  const results: ApplyOutcome[] = [];
  for (const attempt of attempts) {
    if (attempt.status === "creating") {
      if (Date.now() - attempt.createdAt.getTime() < CREATING_GRACE_MS) continue;
      if (Date.now() - attempt.createdAt.getTime() > IDEMPOTENCY_WINDOW_MS) {
        // Au-delà de la fenêtre d'idempotence, la clé ne garantit plus l'absence de doublon : la tentative est close et tracée.
        if (!attempt.sessionId) await db.update(paymentAttempts).set({ status: "failed", error: "création non confirmée", updatedAt: new Date() }).where(eq(paymentAttempts.id, attempt.id));
        continue;
      }
      try { await createSession(attempt); } catch { continue; }
      const [updated] = await db.select().from(paymentAttempts).where(eq(paymentAttempts.id, attempt.id));
      if (!updated?.sessionId) continue;
      attempt.sessionId = updated.sessionId; attempt.status = updated.status;
    }
    if (!attempt.sessionId || attempt.status === "failed") continue;
    if (attempt.status === "expired" || (attempt.status === "complete" && attempt.paymentStatus === "paid")) {
      // État final déjà connu : la réalisation est rejouée si elle n'a pas abouti (aucun nouvel appel de paiement).
      const [order] = await db.select().from(paymentOrders).where(eq(paymentOrders.id, orderId));
      if (attempt.status === "expired" || order?.fulfillment === "done") continue;
    }
    const session = await stripeClient().checkout.sessions.retrieve(attempt.sessionId);
    results.push((await applySession(session, source, actorId)).outcome);
  }
  // Échéance passée sans session payable : libération (après la vérification ci-dessus).
  await db.transaction(async tx => {
    const [order] = await tx.select().from(paymentOrders).where(eq(paymentOrders.id, orderId)).for("update");
    if (order) await releaseIfDue(tx, order, new Date(), source);
  });
  return results;
}

/** Retrait d'une option par l'équipe : la session Stripe est d'abord expirée, puis l'option libérée. Un paiement reçu entre-temps prévaut. */
export async function withdrawOrder(orderId: string, actorId: number, input: { next: "review" | "refused" | "cancelled"; reason: string; internalReason?: string }) {
  const attempts = await db.select().from(paymentAttempts).where(eq(paymentAttempts.orderId, orderId));
  if (attempts.some(a => a.status === "creating" && Date.now() - a.createdAt.getTime() < IDEMPOTENCY_WINDOW_MS)) {
    await syncOrder(orderId, "equipe", actorId);
    const again = await db.select().from(paymentAttempts).where(and(eq(paymentAttempts.orderId, orderId), eq(paymentAttempts.status, "creating")));
    if (again.length) throw new SupportError(409, "Une session de paiement est en cours de création : réessayez dans deux minutes.");
  }
  for (const attempt of await db.select().from(paymentAttempts).where(and(eq(paymentAttempts.orderId, orderId), eq(paymentAttempts.status, "open")))) {
    try {
      const session = await stripeClient().checkout.sessions.expire(attempt.sessionId!);
      await applySession(session, "equipe", actorId);
    } catch {
      // Session déjà payée ou expirée : son état réel est relu et appliqué avant toute libération.
      const session = await stripeClient().checkout.sessions.retrieve(attempt.sessionId!);
      await applySession(session, "equipe", actorId);
    }
  }
  return db.transaction(async tx => {
    const order = await lockOrder(tx, orderId);
    if (order.payment === "succeeded" || order.payment === "exception") throw new SupportError(409, "Un paiement a été reçu entre-temps : l’option ne peut pas être retirée. Voir la commande.");
    if (order.payment !== "due") return { ok: true, unchanged: true };
    const open = await tx.select({ id: paymentAttempts.id }).from(paymentAttempts).where(and(eq(paymentAttempts.orderId, orderId), inArray(paymentAttempts.status, ["creating", "open"])));
    if (open.length) throw new SupportError(409, "Une session de paiement est encore ouverte chez Stripe : réessayez dans un instant.");
    await closeOrder(tx, order, "cancelled", new Date(), "equipe", actorId, input.reason, input.next, input.internalReason);
    return { ok: true };
  });
}

// ——— Événements Stripe ———

const handled = new Set(["checkout.session.completed", "checkout.session.async_payment_succeeded", "checkout.session.async_payment_failed", "checkout.session.expired",
  "charge.refunded", "refund.created", "refund.updated", "refund.failed"]);
export const HANDLED_EVENTS = Array.from(handled);

/** Enregistrement durable avant l'accusé de réception (dédupliqué par identifiant d'événement). */
export async function recordEvent(event: Stripe.Event) {
  const object = event.data.object as unknown as { id?: string };
  const inScope = handled.has(event.type);
  const sameEnv = event.livemode === paymentConfig().livemode;
  await db.insert(paymentEvents).values({ id: event.id, type: event.type, livemode: event.livemode, objectId: object?.id ?? null,
    data: (inScope && sameEnv ? event.data.object : { id: object?.id ?? null }) as unknown as Record<string, unknown>,
    stripeCreated: new Date(event.created * 1000),
    ...(!inScope ? { processedAt: new Date(), outcome: "ignored:type" } : !sameEnv ? { processedAt: new Date(), outcome: "ignored:environnement" } : {}) })
    .onConflictDoNothing();
  return inScope && sameEnv;
}

/** Traitement rejouable d'un événement enregistré ; un échec reste en file pour la réconciliation. */
export async function processEvent(id: string) {
  const [row] = await db.select().from(paymentEvents).where(eq(paymentEvents.id, id));
  if (!row || row.processedAt) return row?.outcome ?? null;
  await db.update(paymentEvents).set({ tries: sql`${paymentEvents.tries} + 1` }).where(eq(paymentEvents.id, id));
  try {
    let outcome: string;
    let orderId: string | undefined;
    if (row.type.startsWith("checkout.session.")) {
      const data = row.data as unknown as Stripe.Checkout.Session;
      // Un événement de fin de session ne suffit pas : l'état réel de la session est relu auprès de Stripe.
      const fresh = data.metadata?.mbl_order || data.client_reference_id ? await stripeClient().checkout.sessions.retrieve(data.id) : data;
      ({ outcome, orderId } = await applySession(fresh, `webhook:${row.type}`));
    } else {
      ({ outcome, orderId } = await applyRefund(row.type, row.data as unknown as Stripe.Refund | Stripe.Charge, row.id));
    }
    await db.update(paymentEvents).set({ processedAt: new Date(), outcome, orderId: orderId ?? null, error: null }).where(eq(paymentEvents.id, id));
    return outcome;
  } catch (error) {
    const message = (error as { type?: string; message?: string }).type ?? "erreur de traitement";
    await db.update(paymentEvents).set({ error: message.slice(0, 200) }).where(eq(paymentEvents.id, id)).catch(() => undefined);
    console.error(`Paiement : événement ${row.type} en attente de reprise (${message.slice(0, 80)})`);
    return null;
  }
}

const rank = (status: string) => status === "pending" || status === "requires_action" ? 1 : 2;
/** Suivi des remboursements (déclenchés dans Stripe) : dédupliqué, sans régression d'un état final, sans effet sur la réservation ou les heures. */
async function applyRefund(type: string, object: Stripe.Refund | Stripe.Charge, eventId: string): Promise<{ outcome: string; orderId?: string }> {
  const intent = typeof object.payment_intent === "string" ? object.payment_intent : object.payment_intent?.id;
  if (!intent) return { outcome: "hors_perimetre" };
  return db.transaction(async tx => {
    const [attempt] = await tx.select().from(paymentAttempts).where(eq(paymentAttempts.paymentIntentId, intent));
    if (!attempt) return { outcome: "hors_perimetre" };
    const order = await lockOrder(tx, attempt.orderId);
    const refunds = { ...(order.refunds ?? {}) };
    const list: Stripe.Refund[] = type === "charge.refunded" ? ((object as Stripe.Charge).refunds?.data ?? []) : [object as Stripe.Refund];
    for (const refund of list) {
      const previous = refunds[refund.id];
      if (previous && rank(previous.status) > rank(refund.status ?? "pending")) continue;
      refunds[refund.id] = { status: refund.status ?? "pending", amount: refund.amount };
    }
    const states = Object.values(refunds);
    const succeeded = states.filter(r => r.status === "succeeded").reduce((sum, r) => sum + r.amount, 0);
    const refund = states.some(r => rank(r.status) === 1) ? "pending" : succeeded > 0 ? "succeeded" : states.some(r => ["failed", "canceled"].includes(r.status)) ? "failed" : order.refund;
    const changed = refund !== order.refund || succeeded !== order.refundedCents;
    await tx.update(paymentOrders).set({ refunds, refund, refundedCents: succeeded, updatedAt: new Date() }).where(eq(paymentOrders.id, order.id));
    // Pack intégralement remboursé et jamais utilisé : clôturé (aucune heure remboursée ne reste utilisable). Pack entamé ou
    // remboursement partiel : aucune décision automatique (conditions commerciales à valider), l'équipe tranche.
    let packClosed = false;
    if (changed && order.kind === "pack" && order.bookingId && refund === "succeeded" && succeeded >= order.amountCents) {
      const [pack] = await tx.select().from(bookings).where(eq(bookings.id, order.bookingId)).for("update");
      const used = (await forfaitBalances(tx, [order.bookingId])).get(order.bookingId)?.usedMinutes ?? 0;
      if (pack && pack.status === "confirmed" && used === 0) {
        await tx.update(bookings).set({ status: "refunded", paymentStatus: "refunded" }).where(eq(bookings.id, pack.id));
        await tx.insert(creditMovements).values({ bookingId: pack.id, kind: "correction", minutes: 0, source: "direction", reason: `Remboursement intégral ${order.reference} (pack non utilisé)`,
          eventKey: `pack-refund:${order.id}`, data: { from: "confirmed", to: "refunded", order: order.id } }).onConflictDoNothing();
        packClosed = true;
      }
    }
    if (changed) {
      await journal(tx, order.id, `remboursement_${refund}`, "stripe", { refundedCents: succeeded, event: eventId, packClosed }, { eventKey: `refund:${order.id}:${refund}:${succeeded}` });
      await alert(tx, order, "payment_refund", `remboursement ${refund === "succeeded" ? `abouti (${euros(succeeded)})` : refund === "pending" ? "en cours" : "en échec"} : ${packClosed
        ? "pack non utilisé clôturé automatiquement (plus aucune heure disponible)."
        : "la réservation ou les heures du pack ne sont pas modifiées automatiquement, décidez de la suite (Administration › Packs d’heures)."}`);
    }
    return { outcome: changed ? `remboursement_${refund}` : "aucun_changement", orderId: order.id };
  });
}

// ——— Réconciliation contrôlée ———

/** Reprend les événements non traités et les commandes ouvertes ou à finaliser. Ne crée aucun paiement. */
export async function reconcile(source = "reconciliation") {
  const config = paymentConfig();
  if (!config.receiving) return { skipped: "configuration Stripe absente" };
  const lock = await db.execute<{ ok: boolean }>(sql`select pg_try_advisory_lock(hashtext('maison-payment-reconcile')) as ok`);
  if (!lock.rows[0]?.ok) return { skipped: "réconciliation déjà en cours" };
  const report = { events: 0, orders: 0, errors: 0 };
  try {
    const pending = await db.select({ id: paymentEvents.id }).from(paymentEvents).where(and(isNull(paymentEvents.processedAt), lte(paymentEvents.tries, 20))).orderBy(asc(paymentEvents.receivedAt)).limit(100);
    for (const event of pending) { report.events++; if ((await processEvent(event.id)) == null) report.errors++; }
    const orders = await db.select({ id: paymentOrders.id, kind: paymentOrders.kind, threadId: paymentOrders.threadId }).from(paymentOrders)
      .where(sql`(${paymentOrders.payment} = 'due' or (${paymentOrders.payment} = 'succeeded' and ${paymentOrders.fulfillment} = 'pending')) and ${paymentOrders.livemode} = ${config.livemode}`).limit(200);
    for (const order of orders) {
      report.orders++;
      try {
        await syncOrder(order.id, source);
        // Règlement ouvert devenu obsolète (réservation annulée, montant modifié) : session close, commande annulée.
        if (order.kind === "settlement" && order.threadId) await (await import("./settlement")).reviewSettlement(order.threadId, source);
      } catch { report.errors++; }
    }
  } finally {
    await db.execute(sql`select pg_advisory_unlock(hashtext('maison-payment-reconcile'))`);
  }
  return report;
}

export async function retryFulfillment(orderId: string, actorId: number, reason: string) {
  const [order] = await db.select().from(paymentOrders).where(eq(paymentOrders.id, orderId));
  if (!order) throw new SupportError(404, "Commande introuvable.");
  if (order.payment !== "succeeded" || order.fulfillment === "done") throw new SupportError(409, "Rien à reprendre pour cette commande.");
  await journal(db, order.id, "reprise_demandee", "equipe", {}, { actorId, reason });
  await db.update(paymentOrders).set({ fulfillment: "pending", updatedAt: new Date() }).where(and(eq(paymentOrders.id, order.id), eq(paymentOrders.fulfillment, "exception")));
  const [attempt] = await db.select().from(paymentAttempts).where(and(eq(paymentAttempts.orderId, order.id), eq(paymentAttempts.status, "complete")));
  if (!attempt?.sessionId) throw new SupportError(409, "Session payée introuvable : vérifiez dans Stripe.");
  const session = await stripeClient().checkout.sessions.retrieve(attempt.sessionId);
  return applySession(session, "equipe", actorId);
}

// ——— Lecture ———

export function orderView(order: Order, attempts: Attempt[] = []) {
  const last = attempts.filter(a => a.sessionId || a.status === "creating").sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  return {
    id: order.id, reference: order.reference, kind: order.kind, label: order.label, amountCents: order.amountCents, currency: order.currency,
    payment: order.payment, fulfillment: order.fulfillment, refund: order.refund, refundedCents: order.refundedCents,
    threadId: order.threadId, bookingId: order.bookingId, holdUntil: order.holdUntil?.toISOString() ?? null,
    terms: order.terms, test: !order.livemode, createdAt: order.createdAt.toISOString(), paidAt: order.paidAt?.toISOString() ?? null,
    attempt: last ? { status: last.status, expiresAt: last.expiresAt.toISOString(), paymentStatus: last.paymentStatus } : null,
  };
}

export async function ownOrder(userId: number, orderId: string, refresh: boolean) {
  const [order] = await db.select().from(paymentOrders).where(and(eq(paymentOrders.id, orderId), eq(paymentOrders.userId, userId)));
  if (!order) throw new SupportError(404, "Commande introuvable.");
  if (refresh && (order.payment === "due" || (order.payment === "succeeded" && order.fulfillment === "pending")) && paymentConfig().receiving) {
    // Vérification serveur auprès de Stripe (le paramètre de retour du navigateur ne prouve rien), limitée par client.
    try { await limit(db, "payment-status", String(userId), 60, 600_000); await syncOrder(order.id, "retour_client"); } catch { /* état actuel renvoyé */ }
  }
  const [fresh] = await db.select().from(paymentOrders).where(eq(paymentOrders.id, orderId));
  return orderView(fresh, await db.select().from(paymentAttempts).where(eq(paymentAttempts.orderId, orderId)));
}

export async function threadOrder(threadId: string) {
  const [order] = await db.select().from(paymentOrders).where(eq(paymentOrders.threadId, threadId)).orderBy(desc(paymentOrders.createdAt)).limit(1);
  if (!order) return null;
  return orderView(order, await db.select().from(paymentAttempts).where(eq(paymentAttempts.orderId, order.id)));
}

export async function teamOrders(filter: string | undefined) {
  const where = filter === "attente" ? sql`${paymentOrders.payment} = 'due'`
    : filter === "reprendre" ? sql`${paymentOrders.fulfillment} = 'exception' or ${paymentOrders.payment} = 'exception' or ${paymentOrders.exception} is not null`
    : filter === "remboursement" ? sql`${paymentOrders.refund} <> 'none'`
    : filter === "payes" ? sql`${paymentOrders.payment} = 'succeeded'`
    : filter === "expirees" ? sql`${paymentOrders.payment} in ('expired', 'cancelled')` : sql`true`;
  const rows = await db.select({ order: paymentOrders, firstName: users.firstName, lastName: users.lastName, email: users.email, threadRef: supportThreads.reference }).from(paymentOrders)
    .innerJoin(users, eq(users.id, paymentOrders.userId)).leftJoin(supportThreads, eq(supportThreads.id, paymentOrders.threadId))
    .where(where).orderBy(desc(paymentOrders.createdAt)).limit(200);
  const ids = rows.map(r => r.order.id);
  const attempts = ids.length ? await db.select().from(paymentAttempts).where(inArray(paymentAttempts.orderId, ids)) : [];
  const journalRows = ids.length ? await db.select().from(paymentJournal).where(inArray(paymentJournal.orderId, ids)).orderBy(asc(paymentJournal.id)) : [];
  return rows.map(({ order, firstName, lastName, email, threadRef }) => {
    const own = attempts.filter(a => a.orderId === order.id);
    const paid = own.find(a => a.status === "complete") ?? own.find(a => a.sessionId);
    return { ...orderView(order, own), client: { name: `${firstName} ${lastName}`.trim(), email }, threadReference: threadRef, exception: order.exception, tarifVersion: order.tarifVersion,
      stripe: { session: paid?.sessionId ?? null, paymentIntent: paid?.paymentIntentId ?? null, livemode: order.livemode },
      journal: journalRows.filter(j => j.orderId === order.id).map(j => ({ action: j.action, source: j.source, at: j.at.toISOString(), reason: j.reason, actorId: j.actorId })) };
  });
}
