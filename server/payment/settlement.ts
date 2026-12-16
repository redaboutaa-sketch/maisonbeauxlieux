// Parcours A : règlement en ligne (ou hors ligne) d'une location déjà confirmée par l'équipe.
// Réutilise la commande de paiement, les tentatives Checkout, le webhook et la réconciliation existants (aucune seconde
// intégration Stripe). Le serveur calcule le reste à régler ; le navigateur ne fournit jamais de montant.
import { randomBytes, randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { agendaEvents, paymentAttempts, paymentJournal, paymentOrders, paymentSettlements, spaces, supportThreads, users } from "@shared/schema";
import { parisLocal, shortSpaceName, type Slot } from "@shared/agenda";
import { db } from "../db";
import { createClaim, limit, queueSupportMail, SupportError, type Actor, type Tx } from "../support/service";
import { permissionsFor } from "../planning/permissions";
import { currentTarif } from "../tarif/grid";
import { paymentConfig, stripeClient } from "./config";
import { applySession, euros, startCheckout, syncOrder, toCents, type Surface } from "./service";
import { clientSettlementView, settlementState, type SettlementSnapshot } from "./settlement-state";

const IDEMPOTENCY_WINDOW_MS = 23 * 3600_000;
const reference = () => `MBL-P-${parisLocal(new Date()).slice(0, 10).replace(/-/g, "")}-${randomBytes(4).toString("hex").toUpperCase()}`;
async function journal(store: typeof db | Tx, orderId: string, action: string, source: string, data: Record<string, unknown> = {}, extra: { actorId?: number | null; reason?: string | null } = {}) {
  await store.insert(paymentJournal).values({ orderId, action, source, data, actorId: extra.actorId ?? null, reason: extra.reason ?? null });
}

/** Libellé Checkout et Dashboard : espace, date et horaires, sans donnée personnelle. */
function settlementLabel(spaceName: string, slot: Slot) {
  const start = parisLocal(new Date(slot.start));
  return `Réservation ${shortSpaceName(spaceName)} · ${start.slice(8, 10)}/${start.slice(5, 7)}/${start.slice(0, 4)} ${start.slice(11, 16)}–${parisLocal(new Date(slot.end)).slice(11, 16)}`.slice(0, 200);
}

// ——— Client ———

export async function clientSettlement(userId: number, threadId: string) {
  const [thread] = await db.select({ clientId: supportThreads.clientId }).from(supportThreads).where(eq(supportThreads.id, threadId));
  if (!thread || thread.clientId !== userId) throw new SupportError(404, "Dossier introuvable.");
  return clientSettlementView(await settlementState(db, threadId));
}

/**
 * « Payer ma réservation » : crée (ou reprend) la commande de règlement du reste à payer, puis la session Checkout.
 * Une seule commande ouverte par dossier (index unique) ; une commande devenue obsolète (montant modifié) est d'abord close
 * chez Stripe puis annulée. Une session encore ouverte est renvoyée telle quelle (double clic, retour arrière).
 */
export async function startSettlement(userId: number, threadId: string, surface: Surface) {
  if (!paymentConfig().enabled) throw new SupportError(503, "Le paiement en ligne est momentanément indisponible. Contactez l’équipe.");
  await limit(db, "payment-settlement", String(userId), 12, 3600_000);
  for (let round = 0; round < 2; round++) {
    const step = await db.transaction(async tx => {
      // Sérialise les actions sur le dossier (client, équipe) : verrou de la demande puis lecture de l'état.
      const [thread] = await tx.select({ clientId: supportThreads.clientId }).from(supportThreads).where(eq(supportThreads.id, threadId)).for("update");
      if (!thread || thread.clientId !== userId) throw new SupportError(404, "Dossier introuvable.");
      const state = await settlementState(tx, threadId);
      if (state.block) throw new SupportError(409, state.block);
      const due = state.dueOrder;
      if (due) {
        if (due.kind !== "settlement") throw new SupportError(409, "Un paiement est déjà attendu pour cette demande.");
        if (due.amountCents === state.remainingCents && due.userId === userId) return { orderId: due.id };
        return { stale: due.id };
      }
      const training = state.dossier!.kind === "training";
      const [space] = !training ? await tx.select({ name: spaces.name }).from(spaces).where(eq(spaces.id, state.dossier!.spaceId!)) : [];
      const days = (state.sessionSlots ?? []).map(s => parisLocal(s.start).slice(0, 10)).sort();
      const day = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
      const label = training ? `Formation ${state.dossier!.snapshot.title} · ${days.length > 1 ? `du ${day(days[0])} au ${day(days[days.length - 1])}` : day(days[0] ?? "")}`.slice(0, 200)
        : settlementLabel(space?.name ?? "espace", state.dossier!.current!);
      const tarif = await currentTarif(tx);
      const id = randomUUID();
      await tx.insert(paymentOrders).values({
        id, reference: reference(), kind: "settlement", userId, threadId, spaceId: state.dossier!.spaceId, amountCents: state.remainingCents, currency: "eur",
        label, tarifVersion: tarif.version, tarifFingerprint: tarif.fingerprint,
        livemode: paymentConfig().livemode, createdBy: userId,
        terms: { ...(training ? { sessionId: state.dossier!.sessionId, slots: state.sessionSlots } : { slot: state.dossier!.current }), validatedPrice: state.dossier!.validatedPrice, alreadyPaidCents: state.paidCents, remainingCents: state.remainingCents,
          taxes: "TTC", ...settlementTax(state.dossier!), conditions: "Règlement d’une réservation déjà confirmée : le paiement ne modifie pas la réservation." },
      });
      await journal(tx, id, "reglement_ouvert", surface, { amountCents: state.remainingCents, alreadyPaidCents: state.paidCents });
      return { orderId: id };
    });
    if ("orderId" in step) return startCheckout(userId, step.orderId!, surface);
    const closed = await cancelSettlementOrder(step.stale!, "client", null, "Montant à régler modifié : nouvelle commande");
    if (closed.pending) throw new SupportError(409, "Le paiement précédent est en cours de clôture. Réessayez dans deux minutes.");
  }
  throw new SupportError(409, "Le montant à régler a changé. Actualisez la page.");
}

/**
 * Ventilation HT / TVA / TTC de la réservation (tarif horaire HT) : reprise telle quelle du devis accepté, jamais recalculée,
 * et seulement si le montant validé est bien ce TTC. Un montant fixé autrement par l'équipe n'a pas de ventilation calculée.
 */
function settlementTax(dossier: { validatedPrice: string | null; snapshot: { tax?: { ttcCents: number } | null } }) {
  const tax = dossier.snapshot?.tax;
  if (!tax || dossier.validatedPrice == null) return {};
  try { return toCents(dossier.validatedPrice) === tax.ttcCents ? { tax } : {}; } catch { return {}; } // jamais bloquant pour le paiement
}

// ——— Invalidation d'une commande de règlement ———

/**
 * Close la commande de règlement ouverte : sessions Stripe expirées d'abord (un paiement reçu entre-temps prévaut et reste
 * enregistré), puis annulation. `pending` : une création de session est encore incertaine, la réconciliation reprendra.
 */
export async function cancelSettlementOrder(orderId: string, source: string, actorId: number | null, reason: string) {
  const attempts = await db.select().from(paymentAttempts).where(eq(paymentAttempts.orderId, orderId));
  if (attempts.some(a => a.status === "creating" && Date.now() - a.createdAt.getTime() < IDEMPOTENCY_WINDOW_MS)) {
    await syncOrder(orderId, source, actorId).catch(() => undefined);
  }
  for (const attempt of await db.select().from(paymentAttempts).where(and(eq(paymentAttempts.orderId, orderId), eq(paymentAttempts.status, "open")))) {
    try {
      await applySession(await stripeClient().checkout.sessions.expire(attempt.sessionId!), source, actorId);
    } catch {
      try { await applySession(await stripeClient().checkout.sessions.retrieve(attempt.sessionId!), source, actorId); } catch { /* reprise par la réconciliation */ }
    }
  }
  return db.transaction(async tx => {
    const [order] = await tx.select().from(paymentOrders).where(eq(paymentOrders.id, orderId)).for("update");
    if (!order || order.kind !== "settlement") throw new SupportError(404, "Commande introuvable.");
    if (order.payment !== "due") return { pending: false, closed: false, payment: order.payment };
    const open = await tx.select({ id: paymentAttempts.id }).from(paymentAttempts).where(and(eq(paymentAttempts.orderId, orderId), inArray(paymentAttempts.status, ["creating", "open"])));
    if (open.length) return { pending: true, closed: false, payment: order.payment };
    await tx.update(paymentOrders).set({ payment: "cancelled", updatedAt: new Date() }).where(eq(paymentOrders.id, orderId));
    await journal(tx, orderId, "reglement_annule", source, {}, { actorId, reason });
    return { pending: false, closed: true, payment: "cancelled" as const };
  });
}

/** Après toute modification du dossier (annulation, déplacement, montant) : la commande ouverte obsolète est close. */
export async function reviewSettlement(threadId: string, source: string) {
  const [due] = await db.select().from(paymentOrders).where(and(eq(paymentOrders.threadId, threadId), eq(paymentOrders.kind, "settlement"), eq(paymentOrders.payment, "due")));
  if (!due) return null;
  const state = await settlementState(db, threadId);
  const stillValid = (!state.block || state.block.startsWith("Rattachez")) && state.remainingCents === due.amountCents && state.dossier?.status === "confirmed";
  if (stillValid) return null;
  return cancelSettlementOrder(due.id, source, null, state.block ?? "Montant à régler modifié");
}

/** Appel non bloquant après une décision de l'équipe : une erreur ici n'annule jamais la décision (reprise par la réconciliation). */
export async function afterDossierChange(threadId: string) {
  try { await reviewSettlement(threadId, "dossier"); } catch { console.error("Paiement : révision du règlement reportée à la réconciliation"); }
}

// ——— Équipe ———

async function teamActor(actor: Actor) {
  const perms = await permissionsFor(actor);
  if (!perms.amounts || !["direction", "planning"].includes(perms.role)) throw new SupportError(403, "Réservé au responsable planning et à la direction.");
  return perms;
}

/** Fiche « Paiement » d'un dossier : état, montants, tentatives, remboursements, règlements hors ligne et journal. */
export async function teamSettlement(actor: Actor, threadId: string) {
  const perms = await teamActor(actor);
  const s = await settlementState(db, threadId);
  if (!s.dossier) throw new SupportError(404, "Dossier introuvable.");
  const orderIds = s.orders.map(o => o.id);
  const journalRows = orderIds.length ? await db.select().from(paymentJournal).where(inArray(paymentJournal.orderId, orderIds)) : [];
  const actorIds = Array.from(new Set([...s.entries.map(e => e.actorId), ...s.entries.map(e => e.voidedBy).filter(Boolean) as number[]]));
  const names = actorIds.length ? await db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName }).from(users).where(inArray(users.id, actorIds)) : [];
  const who = (id: number | null) => { const u = names.find(n => n.id === id); return u ? `${u.firstName} ${u.lastName}`.trim() : null; };
  const dashboard = (intent: string | null) => intent ? `https://dashboard.stripe.com/${s.orders[0]?.livemode ? "" : "test/"}payments/${intent}` : null;
  return {
    state: s.state, label: s.label, status: s.dossier.status, dueCents: s.dueCents, paidOnlineCents: s.paidOnlineCents, manualCents: s.manualCents, paidCents: s.paidCents,
    remainingCents: s.remainingCents, refundedCents: s.refundedCents, overpaid: s.overpaid, method: s.method, paidAt: s.paidAt, historical: s.historical,
    clientLinked: Boolean(s.clientId), eligible: s.eligible, block: s.block, payableAfterClaim: s.payableAfterClaim, setting: { enabled: s.setting.enabled, since: s.setting.since?.toISOString() ?? null },
    orders: s.orders.map(o => {
      const own = s.attempts.filter(a => a.orderId === o.id).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      const intent = own.find(a => a.paymentIntentId)?.paymentIntentId ?? null;
      return { id: o.id, reference: o.reference, kind: o.kind, amountCents: o.amountCents, payment: o.payment, fulfillment: o.fulfillment, refund: o.refund, refundedCents: o.refundedCents,
        refunds: o.refunds, exception: o.exception, livemode: o.livemode, createdAt: o.createdAt.toISOString(), paidAt: o.paidAt?.toISOString() ?? null, paymentIntent: intent, dashboard: dashboard(intent),
        attempts: own.map(a => ({ status: a.status, createdAt: a.createdAt.toISOString(), expiresAt: a.expiresAt.toISOString(), session: a.sessionId, paymentStatus: a.paymentStatus, error: a.error })),
        journal: journalRows.filter(j => j.orderId === o.id).sort((a, b) => a.id - b.id).map(j => ({ action: j.action, source: j.source, at: j.at.toISOString(), reason: j.reason })) };
    }),
    entries: s.entries.map(e => ({ id: e.id, kind: e.kind, amountCents: e.amountCents, method: e.method, receivedOn: e.receivedOn, reason: e.reason, by: who(e.actorId),
      at: e.createdAt.toISOString(), voidedAt: e.voidedAt?.toISOString() ?? null, voidedBy: who(e.voidedBy), voidReason: e.voidReason })),
    actions: {
      manual: ["unpaid", "partial", "expired", "failed", "pending", "verify"].includes(s.state) && s.remainingCents > 0,
      open: s.state === "verify" && s.dossier.status === "confirmed",
      exempt: ["unpaid", "partial", "expired", "failed", "pending", "verify"].includes(s.state),
      link: s.payableAfterClaim && Boolean(s.email),
      void: perms.role === "direction",
    },
  };
}

/** Les décisions hors ligne exigent l'absence de session payable : elle est close avant l'écriture. */
async function closeOnline(threadId: string, actorId: number, reason: string) {
  const [due] = await db.select({ id: paymentOrders.id, kind: paymentOrders.kind }).from(paymentOrders).where(and(eq(paymentOrders.threadId, threadId), eq(paymentOrders.payment, "due")));
  if (!due) return;
  if (due.kind !== "settlement") throw new SupportError(409, "Une option « sous réserve du paiement » est en cours : traitez-la depuis Administration › Paiements.");
  const closed = await cancelSettlementOrder(due.id, "equipe", actorId, reason);
  if (closed.pending) throw new SupportError(409, "Une session de paiement en ligne est en cours de création : réessayez dans deux minutes.");
}

async function decision(actor: Actor, threadId: string, input: { key: string; reason: string }, run: (tx: Tx, state: SettlementSnapshot) => Promise<Record<string, unknown>>) {
  await teamActor(actor);
  const [done] = await db.select({ id: paymentSettlements.id }).from(paymentSettlements).where(eq(paymentSettlements.requestKey, input.key));
  if (done) return { ok: true, unchanged: true };
  await closeOnline(threadId, actor.id, input.reason);
  return db.transaction(async tx => {
    await tx.select({ id: supportThreads.id }).from(supportThreads).where(eq(supportThreads.id, threadId)).for("update");
    const state = await settlementState(tx, threadId);
    if (!state.dossier || !["rental", "training"].includes(state.dossier.kind) || !["confirmed", "completed"].includes(state.dossier.status)) throw new SupportError(409, "Seule une location ou une inscription confirmée se règle ici.");
    if (state.dueOrder) throw new SupportError(409, "Un paiement en ligne vient d’être ouvert : actualisez puis réessayez.");
    if (["exception", "refund_pending"].includes(state.state)) throw new SupportError(409, "Un paiement est à traiter (anomalie ou remboursement en cours) : voir Administration › Paiements.");
    return run(tx, state);
  });
}

export const manualMethods = { especes: "Espèces", carte: "Carte bancaire sur place", cheque: "Chèque", virement: "Virement", autre: "Autre" } as const;

/** Règlement reçu hors ligne : compté comme réglé, empêche un second encaissement en ligne. */
export async function recordManualSettlement(actor: Actor, threadId: string, input: { key: string; amount: string; method: keyof typeof manualMethods; receivedOn: string; reason: string }) {
  return decision(actor, threadId, input, async (tx, state) => {
    const cents = toCents(input.amount);
    if (cents <= 0) throw new SupportError(400, "Indiquez le montant reçu.");
    if (cents > state.remainingCents) throw new SupportError(409, `Le montant dépasse le reste à régler (${euros(state.remainingCents)}).`);
    if (input.receivedOn > parisLocal(new Date()).slice(0, 10)) throw new SupportError(400, "La date de réception ne peut pas être future.");
    const id = randomUUID();
    await tx.insert(paymentSettlements).values({ id, threadId, kind: "manual", amountCents: cents, method: input.method, receivedOn: input.receivedOn, reason: input.reason, actorId: actor.id, requestKey: input.key });
    const remaining = state.remainingCents - cents;
    await tx.insert(agendaEvents).values({ threadId, actorId: actor.id, spaceId: state.dossier!.spaceId, sessionId: state.dossier!.sessionId, field: "payment", from: null, to: remaining === 0 ? "paid" : "partial",
      reason: remaining === 0 ? "Règlement enregistré par l’équipe : réservation réglée" : `Règlement enregistré par l’équipe : ${euros(cents)} (reste ${euros(remaining)})`,
      data: { settlement: id, method: input.method, internalReason: input.reason } });
    return { ok: true, id, remainingCents: remaining };
  });
}

/** Aucun paiement en ligne requis (réglée autrement, geste commercial) : plus aucun bouton de paiement. */
export async function exemptSettlement(actor: Actor, threadId: string, input: { key: string; reason: string }) {
  return decision(actor, threadId, input, async (tx, state) => {
    if (state.state === "none") throw new SupportError(409, "Aucun paiement n’est déjà demandé pour cette réservation.");
    const id = randomUUID();
    await tx.insert(paymentSettlements).values({ id, threadId, kind: "exempt", reason: input.reason, actorId: actor.id, requestKey: input.key });
    await tx.insert(agendaEvents).values({ threadId, actorId: actor.id, spaceId: state.dossier!.spaceId, field: "payment_admin", from: state.state, to: "exempt", reason: input.reason });
    return { ok: true, id };
  });
}

/** Réservation antérieure à l'activation : vérifiée par l'équipe (aucun règlement reçu), elle devient payable en ligne. */
export async function openSettlement(actor: Actor, threadId: string, input: { key: string; reason: string }) {
  return decision(actor, threadId, input, async (tx, state) => {
    if (state.state !== "verify") throw new SupportError(409, "Seule une réservation « à vérifier » s’ouvre ainsi au paiement en ligne.");
    const id = randomUUID();
    await tx.insert(paymentSettlements).values({ id, threadId, kind: "open", reason: input.reason, actorId: actor.id, requestKey: input.key });
    await tx.insert(agendaEvents).values({ threadId, actorId: actor.id, spaceId: state.dossier!.spaceId, field: "payment_admin", from: "verify", to: "open", reason: input.reason });
    return { ok: true, id };
  });
}

/** Neutralisation d'une saisie erronée (direction) : tracée, jamais effacée. */
export async function voidSettlement(actor: Actor, id: string, reason: string) {
  const perms = await teamActor(actor);
  if (perms.role !== "direction") throw new SupportError(403, "Réservé à la direction.");
  return db.transaction(async tx => {
    const [entry] = await tx.select().from(paymentSettlements).where(eq(paymentSettlements.id, id)).for("update");
    if (!entry) throw new SupportError(404, "Saisie introuvable.");
    if (entry.voidedAt) return { ok: true, unchanged: true };
    await tx.update(paymentSettlements).set({ voidedAt: new Date(), voidedBy: actor.id, voidReason: reason }).where(eq(paymentSettlements.id, id));
    await tx.insert(agendaEvents).values({ threadId: entry.threadId, actorId: actor.id, field: "payment_admin", from: entry.kind, to: "voided", reason, data: { settlement: id } });
    return { ok: true };
  });
}

/**
 * « Envoyer un lien de paiement » : e-mail vers l'espace client (jamais un lien Stripe figé). Le montant et l'éligibilité sont
 * relus à l'envoi puis à l'ouverture. Demande non rattachée : un nouveau code de rattachement est joint. Trois envois par jour au plus.
 */
export async function sendPaymentLink(actor: Actor, threadId: string) {
  await teamActor(actor);
  return db.transaction(async tx => {
    await tx.select({ id: supportThreads.id }).from(supportThreads).where(eq(supportThreads.id, threadId)).for("update");
    const state = await settlementState(tx, threadId);
    if (!state.payableAfterClaim) throw new SupportError(409, state.block ?? "Cette réservation n’est pas payable en ligne.");
    if (!state.email) throw new SupportError(409, "Aucune adresse e-mail au dossier.");
    await limit(tx, "payment-link", threadId, 3, 24 * 3600_000);
    const claimId = state.clientId ? undefined : await createClaim(tx, threadId);
    const key = `pay-link:${threadId}:${Date.now()}`;
    await queueSupportMail(tx, threadId, "payment_link", key, claimId);
    await tx.insert(agendaEvents).values({ threadId, actorId: actor.id, spaceId: state.dossier!.spaceId, field: "payment_admin", from: state.state, to: "link_sent",
      reason: `Lien de paiement envoyé (${euros(state.remainingCents)})`, data: { mail: key, claim: Boolean(claimId) } });
    return { ok: true, claim: Boolean(claimId), remainingCents: state.remainingCents };
  });
}

/** Bilan en lecture seule des réservations confirmées (aucune écriture, aucun appel Stripe). */
export async function settlementReport() {
  const rows = await db.execute<{ thread_id: string }>(sql`select thread_id from agenda_dossiers where kind = 'rental' and status in ('confirmed', 'completed')`);
  const counts: Record<string, number> = {};
  const detail: { reference: string | null; state: string; eligible: boolean; block: string | null; upcoming: boolean; clientLinked: boolean; dueCents: number }[] = [];
  for (const row of rows.rows) {
    const s = await settlementState(db, row.thread_id);
    counts[s.state] = (counts[s.state] ?? 0) + 1;
    detail.push({ reference: s.reference, state: s.state, eligible: s.eligible, block: s.block, upcoming: Boolean(s.dossier?.current && Date.parse(s.dossier.current.end) > Date.now()),
      clientLinked: Boolean(s.clientId), dueCents: s.dueCents });
  }
  return { total: detail.length, counts, eligible: detail.filter(d => d.eligible).length, verify: detail.filter(d => d.state === "verify").length,
    notEligible: detail.filter(d => !d.eligible && d.state !== "verify").length, detail };
}
