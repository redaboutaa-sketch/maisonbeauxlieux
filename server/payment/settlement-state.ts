// État de règlement d'une location confirmée (parcours A : réservation confirmée puis réglée en ligne ou hors ligne).
// Lecture seule et sans appel Stripe : sert à l'affichage (client, équipe), aux contrôles avant une session et à la réalisation
// après paiement. Le statut de la réservation (agenda_dossiers.status) et celui du règlement restent distincts.
import { and, desc, eq, inArray } from "drizzle-orm";
import { agendaDossiers, agendaEvents, agendaSessions, creditUses, paymentAttempts, paymentOrders, paymentSettlements, planningSettings, supportThreads } from "@shared/schema";
import { db } from "../db";
import type { Tx } from "../support/service";
import { settingKeys } from "../planning/permissions";
import { paymentConfig } from "./config";

type Store = typeof db | Tx;
type Order = typeof paymentOrders.$inferSelect;
type Attempt = typeof paymentAttempts.$inferSelect;
type Settlement = typeof paymentSettlements.$inferSelect;

export const settlementLabels = {
  not_applicable: "Sans objet",
  none: "Aucun paiement requis",
  verify: "À vérifier par l’équipe",
  unpaid: "Non réglée",
  pending: "Paiement en cours",
  partial: "Partiellement réglée",
  paid: "Réglée",
  failed: "Paiement échoué",
  expired: "Session de paiement expirée",
  refund_pending: "Remboursement en cours",
  partially_refunded: "Partiellement remboursée",
  refunded: "Remboursée",
  exception: "À traiter par l’équipe",
} as const;
export type SettlementStateKey = keyof typeof settlementLabels;
/** États dans lesquels le client peut lancer (ou reprendre) un paiement, si toutes les autres conditions sont réunies. */
const payableStates: SettlementStateKey[] = ["unpaid", "partial", "expired", "failed", "pending"];

/** Montant décimal exact → centimes (null si absent ou illisible). */
export function centsOf(amount: string | null | undefined) {
  const match = /^(\d{1,8})(?:[.,](\d{1,2}))?$/.exec(String(amount ?? "").trim());
  return match ? Number(match[1]) * 100 + Number((match[2] ?? "0").padEnd(2, "0")) : null;
}

/** Réglage de la direction : ouvert ou non, et date de la dernière activation (borne des réservations « à vérifier »). */
export async function confirmedPaymentSetting(store: Store = db, kind: "rental" | "training" = "rental") {
  const [row] = await store.select().from(planningSettings).where(eq(planningSettings.key, kind === "training" ? settingKeys.trainingOnlinePayment : settingKeys.confirmedOnlinePayment));
  return { enabled: Boolean(row?.enabled), since: row?.enabled ? row.updatedAt : null };
}

export type SettlementSnapshot = Awaited<ReturnType<typeof settlementState>>;

/**
 * Calcule l'état de règlement d'un dossier. Règles :
 * - montant dû = montant validé du dossier (TTC) ; une réservation réglée par forfait ou à 0 € ne demande aucun paiement ;
 * - réglé = paiements en ligne reçus (option « sous réserve » ou règlement) + règlements hors ligne enregistrés par l'équipe ;
 * - une réservation confirmée avant l'activation du réglage, sans aucune trace de règlement, est « à vérifier » : l'absence de
 *   transaction Stripe ne prouve pas qu'elle est impayée ;
 * - un remboursement ou une anomalie bloque tout nouveau paiement en ligne (décision de l'équipe).
 */
export async function settlementState(store: Store, threadId: string, now = new Date()) {
  const [row] = await store.select({ dossier: agendaDossiers, clientId: supportThreads.clientId, email: supportThreads.email, reference: supportThreads.reference })
    .from(agendaDossiers).innerJoin(supportThreads, eq(supportThreads.id, agendaDossiers.threadId)).where(eq(agendaDossiers.threadId, threadId));
  const orders: Order[] = row ? await store.select().from(paymentOrders)
    .where(and(eq(paymentOrders.threadId, threadId), inArray(paymentOrders.kind, ["rental", "settlement"]))).orderBy(desc(paymentOrders.createdAt)) : [];
  const attempts: Attempt[] = orders.length ? await store.select().from(paymentAttempts).where(inArray(paymentAttempts.orderId, orders.map(o => o.id))) : [];
  const entries: Settlement[] = row ? await store.select().from(paymentSettlements).where(eq(paymentSettlements.threadId, threadId)).orderBy(desc(paymentSettlements.createdAt)) : [];
  const active = entries.filter(e => !e.voidedAt);
  const [forfait] = row ? await store.select({ threadId: creditUses.threadId }).from(creditUses).where(and(eq(creditUses.threadId, threadId), eq(creditUses.status, "active"))) : [];
  const setting = await confirmedPaymentSetting(store, row?.dossier.kind === "training" ? "training" : "rental");
  // Formation : dates de la session (aucune occupation de salle portée par le dossier).
  const [session] = row?.dossier.kind === "training" && row.dossier.sessionId
    ? await store.select({ slots: agendaSessions.slots, lastAt: agendaSessions.lastAt, status: agendaSessions.status }).from(agendaSessions).where(eq(agendaSessions.id, row.dossier.sessionId)) : [];
  const [confirmation] = row ? await store.select({ at: agendaEvents.at }).from(agendaEvents)
    .where(and(eq(agendaEvents.threadId, threadId), eq(agendaEvents.field, "status"), eq(agendaEvents.to, "confirmed"))).orderBy(desc(agendaEvents.id)).limit(1) : [];

  const dossier = row?.dossier;
  const dueCents = centsOf(dossier?.validatedPrice) ?? 0;
  const succeeded = orders.filter(o => o.payment === "succeeded");
  const paidOnlineCents = succeeded.reduce((sum, o) => sum + o.amountCents, 0);
  const manual = active.filter(e => e.kind === "manual");
  const manualCents = manual.reduce((sum, e) => sum + (e.amountCents ?? 0), 0);
  const refundedCents = orders.reduce((sum, o) => sum + o.refundedCents, 0);
  const remainingCents = Math.max(0, dueCents - paidOnlineCents - manualCents);
  const exempt = active.some(e => e.kind === "exempt");
  const opened = active.some(e => e.kind === "open");
  const dueOrder = orders.find(o => o.payment === "due");
  const live = (o: Order | undefined) => Boolean(o && attempts.some(a => a.orderId === o.id && (a.status === "creating" || (a.status === "open" && a.expiresAt > now))));
  const lastSettlement = orders.find(o => o.kind === "settlement" && o.payment !== "due");
  const lastAttempt = attempts.filter(a => a.orderId === (dueOrder ?? lastSettlement)?.id).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  const anomaly = orders.some(o => o.payment === "exception" || o.fulfillment === "exception" || (o.kind === "settlement" && o.exception));
  const historical = !orders.length && !manual.length && !opened && !exempt
    && (!setting.since || !confirmation || confirmation.at < setting.since);
  const rental = dossier?.kind === "rental" || (dossier?.kind === "training" && Boolean(session));
  const confirmed = dossier?.status === "confirmed" || dossier?.status === "completed";

  let state: SettlementStateKey;
  if (!rental || !confirmed || dossier?.validatedPrice == null) state = "not_applicable";
  else if (forfait || dueCents === 0 || exempt) state = "none";
  else if (anomaly) state = "exception";
  else if (orders.some(o => o.refund === "pending")) state = "refund_pending";
  else if (refundedCents > 0) state = refundedCents >= paidOnlineCents ? "refunded" : "partially_refunded";
  else if (remainingCents === 0) state = "paid";
  else if (live(dueOrder)) state = "pending";
  else if (historical) state = "verify";
  else if (paidOnlineCents + manualCents > 0) state = "partial";
  else if (lastAttempt?.status === "failed") state = "failed";
  else if (lastSettlement?.payment === "expired" || lastAttempt?.status === "expired") state = "expired";
  else state = "unpaid";

  // Conditions du bouton « Payer ma réservation » (vérifiées de nouveau par le serveur avant toute session).
  const config = paymentConfig();
  const ended = dossier?.kind === "training" ? Boolean(session && session.lastAt.getTime() <= now.getTime())
    : Boolean(dossier?.current && Date.parse(dossier.current.end) <= now.getTime());
  const retro = Boolean((dossier?.form as { retro?: unknown } | undefined)?.retro);
  const common = !setting.enabled ? "Le paiement en ligne des réservations confirmées n’est pas ouvert."
    : !config.enabled ? "Le paiement en ligne est momentanément indisponible. Contactez l’équipe."
    : dossier?.status !== "confirmed" ? "Cette réservation n’est pas payable en ligne."
    : retro ? "Réservation enregistrée après coup : règlement à voir avec l’équipe."
    : dossier?.kind === "training" && session?.status === "cancelled" ? "Cette session est annulée."
    : ended ? (dossier?.kind === "training" ? "La formation est passée : le règlement se fait avec l’équipe." : "Le créneau est passé : le règlement se fait avec l’équipe.")
    : !payableStates.includes(state) ? (state === "paid" ? "Cette réservation est déjà réglée." : state === "verify" ? "Le règlement de cette réservation est en cours de vérification par l’équipe."
      : state === "none" ? "Aucun paiement n’est demandé pour cette réservation." : "Le paiement en ligne n’est pas disponible pour cette réservation : l’équipe revient vers vous.")
    : remainingCents <= 0 ? "Aucun montant restant à régler."
    : null;
  const block = common ?? (!row?.clientId ? "Rattachez d’abord cette demande à votre compte client (Mon compte → Mes messages) pour la régler en ligne." : null);
  const paidAt = [...succeeded.map(o => o.paidAt?.getTime() ?? 0), ...manual.map(e => e.createdAt.getTime())].filter(Boolean).sort((a, b) => b - a)[0];
  return {
    threadId, reference: row?.reference ?? null, clientId: row?.clientId ?? null, email: row?.email ?? null, dossier: dossier ?? null,
    state, label: settlementLabels[state], dueCents, paidOnlineCents, manualCents, paidCents: paidOnlineCents + manualCents, remainingCents, refundedCents,
    overpaid: paidOnlineCents + manualCents > dueCents && dueCents > 0, currency: "EUR" as const,
    method: paidOnlineCents && manualCents ? "mixte" : paidOnlineCents ? "en ligne (Stripe)" : manualCents ? "hors ligne" : null,
    paidAt: paidAt ? new Date(paidAt).toISOString() : null,
    eligible: block === null, block, payableAfterClaim: common === null, historical, forfait: Boolean(forfait), exempt, opened,
    setting, confirmedAt: confirmation?.at?.toISOString() ?? null, sessionSlots: session?.slots ?? null, dueOrder: dueOrder ?? null, liveSession: live(dueOrder),
    orders, attempts, entries,
  };
}


/** Vue client : jamais de motif interne, de journal ni d'identifiant Stripe. */
export function clientSettlementView(s: SettlementSnapshot) {
  // Paiements coupés temporairement (PAYMENTS_ENABLED=false) : la section reste affichée avec un message, sans bouton.
  const paused = s.setting.enabled && !paymentConfig().enabled && payableStates.includes(s.state) && s.dossier?.status === "confirmed";
  const visible = s.eligible || paused || ["paid", "partial", "refund_pending", "partially_refunded", "refunded", "exception", "pending"].includes(s.state);
  if (!visible || s.state === "not_applicable") return null;
  return {
    state: s.state, label: s.label, dueCents: s.dueCents, paidCents: s.paidCents, remainingCents: s.remainingCents, refundedCents: s.refundedCents,
    currency: s.currency, paidAt: s.paidAt, eligible: s.eligible, resume: s.eligible && s.liveSession, message: s.eligible ? null : s.block,
    test: !paymentConfig().livemode,
  };
}
