// Forfaits (D6/D7) · règles proposées le 29/11/2026, appliquées en préproduction.
// Unité : minutes de temps client (marges ni facturées ni débitées). Débit à la confirmation ; déplacement à durée égale :
// aucun mouvement ; durée plus longue : débit de la seule différence, solde vérifié ; plus courte : restitution de la différence.
// Annulation avant le début : restitution unique ; après le début : aucune restitution automatique (correction explicite de
// la direction, tracée). Le solde a une seule source (balance.ts) ; le registre trace sans jamais recréditer.
import { and, asc, eq, inArray } from "drizzle-orm";
import { FORFAIT_HOURS, FORFAIT_TYPES, agendaEvents, bookings, creditMovements, creditUses, creditValidity, forfaitSlots, isForfait, paymentOrders, spaces } from "@shared/schema";
import { dateKey, parseParis, shortSpaceName, type Slot } from "@shared/agenda";
import { db } from "../db";
import { SupportError, type Actor, type Tx } from "../support/service";
import { permissionsFor } from "./permissions";
import { forfaitBalance, forfaitBalances, hoursText, today, validityEnd } from "./balance";

export const forfaitOffers = FORFAIT_TYPES.map(type => ({
  type, credit: FORFAIT_HOURS[type], unit: "minutes de temps client (affichées en heures)" as const,
  debit: "confirmation de la réservation" as const, adjustment: "différence de durée (débit ou restitution)" as const,
}));
/** Questions contractuelles restantes : présentées, jamais déduites en restriction cachée. */
export const forfaitPending = [
  "Réservation confirmée avant l’échéance pour une date postérieure : aucune règle contractuelle ; elle reste confirmée (aucune annulation automatique).",
  "Date d’achat validée : absente des forfaits existants (aucune date de paiement enregistrée) ; leur validité n’est pas appliquée.",
  "Correction après le début d’un créneau : réservée à la direction, motif obligatoire ; aucun barème de restitution défini.",
] as const;

const minutesBetween = (slot: Slot) => Math.round((Date.parse(slot.end) - Date.parse(slot.start)) / 60_000);
const legacyStart = (slot: { date: string; startTime: string }) => { try { return parseParis(`${slot.date}T${slot.startTime}`); } catch { return new Date(`${slot.date}T00:00:00Z`); } };

/** Un forfait se consomme par 60 min minimum, puis par pas de 30 min. */
export function forfaitDurationOk(minutes: number) { return minutes >= 60 && (minutes - 60) % 30 === 0; }

/** Ajustement d'un déplacement : différence seule ; même durée = aucun mouvement. */
export function forfaitAdjustment(previousMinutes: number, nextMinutes: number) {
  return { minutes: nextMinutes - previousMinutes, kind: nextMinutes === previousMinutes ? "none" as const : nextMinutes > previousMinutes ? "debit" as const : "restitution" as const };
}

/**
 * Pack acheté en ligne : les conditions acceptées à l'achat le rattachent à son espace. Les packs acquis autrement
 * (équipe, ancien système) gardent leur usage antérieur (aucune règle d'espace validée pour eux).
 */
export async function packSpaceLocked(store: typeof db | Tx, booking: { id: number; spaceId: number | null }) {
  if (booking.spaceId == null) return false;
  const [order] = await store.select({ id: paymentOrders.id }).from(paymentOrders).where(and(eq(paymentOrders.bookingId, booking.id), eq(paymentOrders.kind, "pack")));
  return Boolean(order);
}

async function lockForfait(tx: Tx, bookingId: number) {
  const [row] = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).for("update");
  if (!row || !isForfait(row.bookingType)) throw new SupportError(404, "Forfait introuvable.");
  return row;
}

// ——— Anciens créneaux de forfait (Mon compte) ———

/** Débit tracé à la réservation d'un ancien créneau. Idempotent. */
export async function recordDebit(slot: { id: number; bookingId: number; hours: number }, actorId: number | null) {
  await db.insert(creditMovements).values({ bookingId: slot.bookingId, slotId: slot.id, kind: "debit", minutes: slot.hours * 60, source: "reservation", actorId, eventKey: `slot:${slot.id}:debit` })
    .onConflictDoNothing();
}

/**
 * Annule un ancien créneau de forfait. Avant son début : restitution du crédit consommé, une seule fois (verrou + clé unique).
 * Après son début : refus pour le client et le planning ; seule la direction peut corriger, explicitement (correction: true + motif).
 */
export async function cancelForfaitSlot(slotId: number, by: { client: number } | { team: Actor }, reason?: string, options: { correction?: boolean; now?: Date } = {}) {
  const now = options.now ?? new Date();
  let actorId: number;
  let direction = false;
  if ("client" in by) actorId = by.client;
  else {
    const perms = await permissionsFor(by.team);
    if (!perms.cancelConfirmed || by.team.role === "agent") throw new SupportError(403, "Annulation d’un créneau de forfait réservée au responsable planning et à la direction.");
    if (!reason || reason.trim().length < 4) throw new SupportError(400, "Précisez le motif interne de l’annulation.");
    actorId = by.team.id;
    direction = perms.role === "direction";
  }
  if (options.correction && !direction) throw new SupportError(403, "Une correction après le début d’un créneau est réservée à la direction.");
  return db.transaction(async tx => {
    const [row] = await tx.select({ slot: forfaitSlots, booking: bookings }).from(forfaitSlots).innerJoin(bookings, eq(bookings.id, forfaitSlots.bookingId))
      .where(eq(forfaitSlots.id, slotId)).for("update", { of: forfaitSlots });
    if (!row) throw new SupportError(404, "Créneau introuvable.");
    if ("client" in by && row.booking.userId !== by.client) throw new SupportError(403, "Non autorisé");
    const [done] = await tx.select().from(creditMovements).where(and(eq(creditMovements.slotId, slotId), inArray(creditMovements.kind, ["restitution", "correction"])));
    if (done) return { ok: true, unchanged: true, restored: 0, restoredMinutes: 0, movement: done.id };
    // Aucun débit actif : créneau déjà annulé (hors registre ou ancien créneau d'un déplacement) ou forfait annulé. Rien n'est crédité.
    if (row.slot.status !== "confirmed" || row.booking.status !== "confirmed") {
      return { ok: true, unchanged: true, restored: 0, restoredMinutes: 0, reason: row.slot.status !== "confirmed" ? "créneau déjà annulé" : "forfait non actif" };
    }
    const started = legacyStart(row.slot) <= now;
    if (started && !options.correction) {
      throw new SupportError(409, "Ce créneau a commencé : il ne peut plus être annulé pour récupérer des heures. Contactez l’équipe ; seule la direction peut corriger, de façon tracée.");
    }
    let [debit] = await tx.select().from(creditMovements).where(and(eq(creditMovements.slotId, slotId), eq(creditMovements.kind, "debit")));
    if (!debit) {
      [debit] = await tx.insert(creditMovements).values({ bookingId: row.booking.id, slotId, kind: "debit", minutes: row.slot.hours * 60, source: "constat",
        eventKey: `slot:${slotId}:debit`, data: { slotCreatedAt: row.slot.createdAt.toISOString() } }).returning();
    }
    await tx.update(forfaitSlots).set({ status: "cancelled" }).where(eq(forfaitSlots.id, slotId));
    const kind = started ? "correction" as const : "restitution" as const;
    const [movement] = await tx.insert(creditMovements).values({ bookingId: row.booking.id, slotId, kind, minutes: -debit.minutes,
      source: started ? "direction" : "annulation", eventKey: `slot:${slotId}:${kind}`, actorId, reason: reason ?? null,
      data: { debit: debit.id, by: "client" in by ? "client" : "team", started } }).returning();
    await tx.insert(agendaEvents).values({ spaceId: row.slot.spaceId, actorId, field: "forfait_restitution", from: "confirmed", to: "cancelled", reason: reason ?? null,
      data: { bookingId: row.booking.id, slotId, debitedHours: debit.minutes / 60, debitedMinutes: debit.minutes, debit: debit.id, restitution: movement.id, correction: started, internalReason: reason ?? undefined } });
    return { ok: true, unchanged: false, restored: debit.minutes / 60, restoredMinutes: debit.minutes, movement: movement.id, correction: started };
  });
}

// ——— Réservations du planning réglées par forfait ———

/** Débit à la confirmation : forfait du client, actif, non échu, solde suffisant, durée conforme. Verrou du forfait. */
export async function useForfait(tx: Tx, input: { threadId: string; bookingId: number; clientId: number | null; spaceId: number; slot: Slot; actorId: number; now?: Date }) {
  const minutes = minutesBetween(input.slot);
  if (!forfaitDurationOk(minutes)) throw new SupportError(400, "Un forfait se consomme par 60 minutes au minimum, puis par pas de 30 minutes.");
  const booking = await lockForfait(tx, input.bookingId);
  if (!input.clientId || booking.userId !== input.clientId) throw new SupportError(409, "Ce forfait n’appartient pas au compte client rattaché à la demande.");
  // Pack acheté pour un espace : heures utilisables dans cet espace seulement (conditions acceptées à l'achat).
  if (booking.spaceId !== input.spaceId && await packSpaceLocked(tx, booking)) throw new SupportError(409, "Ce pack est rattaché à un autre espace : il ne peut pas régler cette réservation.");
  const balance = (await forfaitBalance(tx, booking.id, input.now))!;
  if (!balance.active) throw new SupportError(409, "Ce forfait n’est pas actif (paiement ou statut).");
  if (balance.validity.status === "expired") throw new SupportError(409, `Ce forfait a expiré le ${balance.validity.expiresOn} : ses heures restantes ne sont plus disponibles pour une nouvelle réservation.`);
  if (balance.availableMinutes < minutes) throw new SupportError(409, `Solde insuffisant : ${hoursText(balance.availableMinutes)} disponibles, ${hoursText(minutes)} nécessaires.`);
  const [existing] = await tx.select().from(creditUses).where(eq(creditUses.threadId, input.threadId));
  if (existing) throw new SupportError(409, "Cette réservation est déjà rattachée à un forfait.");
  await tx.insert(creditUses).values({ threadId: input.threadId, bookingId: booking.id, spaceId: input.spaceId, minutes, startsAt: new Date(input.slot.start) });
  await tx.insert(creditMovements).values({ bookingId: booking.id, threadId: input.threadId, kind: "debit", minutes, source: "reservation", eventKey: `use:${input.threadId}:debit`, actorId: input.actorId,
    data: { slot: input.slot, spaceId: input.spaceId } });
  return { bookingId: booking.id, minutes, remainingMinutes: balance.remainingMinutes - minutes };
}

/** Déplacement : seule la différence de durée est débitée (solde vérifié) ou restituée. Aucun mouvement à durée égale. */
export async function adjustForfaitUse(tx: Tx, input: { threadId: string; slot: Slot; spaceId: number; actorId: number | null; ref: string; now?: Date }) {
  const [use] = await tx.select().from(creditUses).where(and(eq(creditUses.threadId, input.threadId), eq(creditUses.status, "active")));
  if (!use) return null;
  const minutes = minutesBetween(input.slot);
  if (!forfaitDurationOk(minutes)) throw new SupportError(400, "Un forfait se consomme par 60 minutes au minimum, puis par pas de 30 minutes.");
  const delta = forfaitAdjustment(use.minutes, minutes);
  const [pack] = await tx.select({ id: bookings.id, spaceId: bookings.spaceId }).from(bookings).where(eq(bookings.id, use.bookingId));
  if (pack && pack.spaceId !== input.spaceId && await packSpaceLocked(tx, pack)) throw new SupportError(409, "Ce pack est valable dans un autre espace : déplacement vers cet espace impossible avec ce pack. La réservation actuelle est conservée.");
  if (delta.kind === "debit") {
    await lockForfait(tx, use.bookingId);
    const balance = (await forfaitBalance(tx, use.bookingId, input.now))!;
    if (balance.validity.status === "expired") throw new SupportError(409, "Ce forfait a expiré : la durée ne peut pas être augmentée. La réservation actuelle est conservée.");
    if (balance.availableMinutes < delta.minutes) {
      throw new SupportError(409, `Solde insuffisant pour allonger la réservation : ${hoursText(delta.minutes)} supplémentaires nécessaires, ${hoursText(balance.availableMinutes)} disponibles. La réservation actuelle est conservée.`);
    }
  }
  await tx.update(creditUses).set({ minutes, startsAt: new Date(input.slot.start), spaceId: input.spaceId, updatedAt: new Date() }).where(eq(creditUses.threadId, input.threadId));
  if (delta.kind !== "none") {
    await tx.insert(creditMovements).values({ bookingId: use.bookingId, threadId: input.threadId, kind: "adjustment", minutes: delta.minutes, source: "deplacement",
      eventKey: `use:${input.threadId}:adjust:${input.ref}`, actorId: input.actorId, data: { from: use.minutes, to: minutes, slot: input.slot } }).onConflictDoNothing();
  }
  return { bookingId: use.bookingId, from: use.minutes, to: minutes, delta: delta.minutes };
}

/**
 * Annulation d'une réservation du planning réglée par forfait. Avant le début : restitution de la consommation, une fois.
 * Après le début : consommation conservée, sauf correction explicite de la direction (motif obligatoire).
 */
export async function releaseForfaitUse(tx: Tx, input: { threadId: string; actorId: number; reason?: string; correction?: boolean; now?: Date }) {
  const now = input.now ?? new Date();
  const [use] = await tx.select().from(creditUses).where(eq(creditUses.threadId, input.threadId)).for("update");
  if (!use) return null;
  if (use.status !== "active") return { released: 0, unchanged: true };
  const started = use.startsAt <= now;
  if (started && !input.correction) {
    await tx.insert(agendaEvents).values({ threadId: input.threadId, actorId: input.actorId, field: "forfait_kept", to: "kept",
      data: { bookingId: use.bookingId, minutes: use.minutes, note: "Créneau commencé : aucune restitution automatique" } });
    return { released: 0, kept: use.minutes };
  }
  await tx.update(creditUses).set({ status: "released", updatedAt: now }).where(eq(creditUses.threadId, input.threadId));
  const kind = started ? "correction" as const : "restitution" as const;
  await tx.insert(creditMovements).values({ bookingId: use.bookingId, threadId: input.threadId, kind, minutes: -use.minutes, source: started ? "direction" : "annulation",
    eventKey: `use:${input.threadId}:${kind}`, actorId: input.actorId, reason: input.reason ?? null }).onConflictDoNothing();
  return { released: use.minutes, correction: started };
}

/** Correction explicite de la direction après le début (réservation du planning), tracée. */
export async function correctForfaitUse(actor: Actor, threadId: string, reason: string) {
  const perms = await permissionsFor(actor);
  if (perms.role !== "direction") throw new SupportError(403, "Correction réservée à la direction.");
  if (!reason || reason.trim().length < 4) throw new SupportError(400, "Précisez le motif de la correction.");
  return db.transaction(async tx => {
    const result = await releaseForfaitUse(tx, { threadId, actorId: actor.id, reason, correction: true });
    if (!result) throw new SupportError(404, "Aucun forfait rattaché à cette réservation.");
    if (result.released) await tx.insert(agendaEvents).values({ threadId, actorId: actor.id, field: "forfait_correction", to: "released", reason, data: { minutes: result.released, internalReason: reason } });
    return { ok: true, ...result };
  });
}

// ——— Validité (12 mois calendaires depuis la date d'achat validée) ———

/** Entrée en vigueur de la règle (variable d'environnement) : aucune date antérieure n'est acceptée, donc aucune rétroactivité. */
export function validityRuleFrom() {
  const value = process.env.FORFAIT_VALIDITY_FROM?.trim();
  return value && dateKey.safeParse(value).success ? value : null;
}

export async function recordPurchaseDate(actor: Actor, bookingId: number, purchasedOn: string, reason: string) {
  const perms = await permissionsFor(actor);
  if (perms.role !== "direction") throw new SupportError(403, "La date d’achat validée est enregistrée par la direction.");
  if (!dateKey.safeParse(purchasedOn).success) throw new SupportError(400, "Date invalide.");
  if (!reason || reason.trim().length < 4) throw new SupportError(400, "Précisez la pièce justifiant la date d’achat.");
  const from = validityRuleFrom();
  if (!from) throw new SupportError(409, "La règle de validité n’est pas activée sur cet environnement.");
  if (purchasedOn < from) throw new SupportError(409, `Achat antérieur à l’entrée en vigueur de la règle (${from}) : aucune échéance n’est appliquée rétroactivement.`);
  if (purchasedOn > today()) throw new SupportError(400, "La date d’achat ne peut pas être future.");
  return db.transaction(async tx => {
    const booking = await lockForfait(tx, bookingId);
    if (booking.paymentStatus !== "paid") throw new SupportError(409, "Forfait non payé : pas de date d’achat validée.");
    const [row] = await tx.insert(creditValidity).values({ bookingId, purchasedOn, expiresOn: validityEnd(purchasedOn), source: "direction", recordedBy: actor.id, reason })
      .onConflictDoNothing().returning();
    if (!row) throw new SupportError(409, "Une date d’achat validée est déjà enregistrée pour ce forfait.");
    return { ok: true, purchasedOn, expiresOn: row.expiresOn };
  });
}

// ——— Lecture équipe ———

/** Registre lisible par la direction et le planning : offres, questions restantes, solde (source unique) et mouvements. */
export async function forfaitLedger(actor: Actor, bookingId?: number) {
  const perms = await permissionsFor(actor);
  if (!perms.amounts || actor.role === "agent") throw new SupportError(403, "Réservé au responsable planning et à la direction.");
  const movements = bookingId ? await db.select({ m: creditMovements, space: spaces.name, date: forfaitSlots.date, start: forfaitSlots.startTime, end: forfaitSlots.endTime })
    .from(creditMovements).leftJoin(forfaitSlots, eq(forfaitSlots.id, creditMovements.slotId)).leftJoin(spaces, eq(spaces.id, forfaitSlots.spaceId))
    .where(eq(creditMovements.bookingId, bookingId)).orderBy(asc(creditMovements.id)) : [];
  const balance = bookingId ? await forfaitBalance(db, bookingId) : null;
  return {
    offers: forfaitOffers, pending: forfaitPending, validityFrom: validityRuleFrom(),
    balance: balance && { total: balance.totalMinutes / 60, used: balance.usedMinutes / 60, remaining: balance.remainingMinutes / 60,
      totalMinutes: balance.totalMinutes, usedMinutes: balance.usedMinutes, remainingMinutes: balance.remainingMinutes, availableMinutes: balance.availableMinutes, validity: balance.validity },
    movements: movements.map(({ m, ...slot }) => ({ ...m, at: m.at.toISOString(), slot: { ...slot, space: slot.space ? shortSpaceName(slot.space) : slot.space } })),
  };
}

/** Forfaits actifs du client rattaché à une demande, pour la confirmation « réglée par forfait » (planning, direction). */
export async function clientForfaits(store: typeof db | Tx, clientId: number | null) {
  if (!clientId) return [];
  const owned = await store.select({ id: bookings.id, spaceId: bookings.spaceId }).from(bookings).where(and(eq(bookings.userId, clientId), inArray(bookings.bookingType, [...FORFAIT_TYPES])));
  const balances = await forfaitBalances(store, owned.map(o => o.id));
  const out = [];
  for (const b of Array.from(balances.values()).filter(x => x.active)) {
    const spaceId = owned.find(o => o.id === b.bookingId)?.spaceId ?? null;
    out.push({ bookingId: b.bookingId, type: b.type, remainingMinutes: b.remainingMinutes, availableMinutes: b.availableMinutes, validity: b.validity,
      spaceId, spaceLocked: await packSpaceLocked(store, { id: b.bookingId, spaceId }) });
  }
  return out;
}
