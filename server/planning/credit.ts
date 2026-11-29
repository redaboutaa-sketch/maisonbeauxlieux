// D6 / D7 · Forfaits : constat des règles existantes et restitution du crédit à l'annulation d'un créneau.
// Restitution = crédit effectivement débité pour ce créneau, sans pénalité ni condition ; jamais un remboursement d'argent.
import { and, asc, eq } from "drizzle-orm";
import { FORFAIT_HOURS, FORFAIT_TYPES, agendaEvents, bookings, creditMovements, forfaitSlots, spaces } from "@shared/schema";
import { db } from "../db";
import { storage } from "../storage";
import { SupportError, type Actor } from "../support/service";
import { permissionsFor } from "./permissions";

/**
 * D6 · Offres maintenues. Seules les règles explicites du code actuel sont reprises ; le reste est « à trancher »
 * et l'automatisme correspondant reste inactif.
 */
export const forfaitOffers = FORFAIT_TYPES.map(type => ({
  type, credit: FORFAIT_HOURS[type],
  unit: "heures" as const,                       // explicite : FORFAIT_HOURS (10, 30, 60, 90 h)
  debit: "réservation" as const,                 // explicite : un créneau confirmé est décompté dès sa création
  adjustment: null as null | string,             // à trancher : aucune règle si la durée d'un créneau change
}));
/**
 * Solde réellement utilisé par le site et affiché au client (Mon compte, /api/forfaits) : crédit de l'offre moins les heures
 * des créneaux confirmés. La restitution D7 n'ajoute donc jamais d'heures : elle résulte du passage du créneau à « annulé »,
 * et le registre la trace. Un créneau déjà annulé (ancien créneau d'un déplacement, annulation antérieure) n'est plus
 * compté : une nouvelle demande de restitution ne crédite rien.
 */
export async function siteBalance(bookingId: number) {
  const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
  if (!booking) return null;
  const forfait = (await storage.getUserForfaits(booking.userId)).find(f => f.id === bookingId);
  return forfait ? { total: FORFAIT_HOURS[booking.bookingType as keyof typeof FORFAIT_HOURS] ?? 0, used: forfait.usedHours, remaining: forfait.remainingHours } : null;
}

export const forfaitPending = [
  "Ajustement du crédit quand la durée d’un créneau change (D6) : aucune règle, aucun ajustement automatique.",
  "Durée débitée : saisie avec le créneau (nombre entier d’heures), non recalculée depuis l’horaire.",
  "Validité de 12 mois annoncée sur la page Tarifs : non appliquée automatiquement.",
] as const;

/** Déplacement d'un créneau de forfait : même durée = aucun mouvement ; durée différente = décision D6 manquante, rien d'automatique. */
export function forfaitAdjustment(previousHours: number, nextHours: number) {
  if (previousHours === nextHours) return { automatic: true as const, hours: 0 };
  return { automatic: false as const, hours: null, pending: "D6 · règle d’ajustement à trancher" };
}

/** Débit tracé à la réservation d'un créneau (source « reservation »). Idempotent. */
export async function recordDebit(slot: { id: number; bookingId: number; hours: number }, actorId: number | null) {
  await db.insert(creditMovements).values({ bookingId: slot.bookingId, slotId: slot.id, kind: "debit", hours: slot.hours, source: "reservation", actorId })
    .onConflictDoNothing();
}

/**
 * Annule un créneau de forfait et restitue le crédit débité. Une seule restitution malgré un double clic, une relance
 * ou un rejeu (verrou du créneau + index unique). Aucun crédit si aucun débit actif.
 * by.client : le titulaire du forfait ; sinon direction ou responsable planning.
 */
export async function cancelForfaitSlot(slotId: number, by: { client: number } | { team: Actor }, reason?: string) {
  let actorId: number;
  if ("client" in by) actorId = by.client;
  else {
    const perms = await permissionsFor(by.team);
    if (!perms.cancelConfirmed || by.team.role === "agent") throw new SupportError(403, "Annulation d’un créneau de forfait réservée au responsable planning et à la direction.");
    if (!reason || reason.trim().length < 4) throw new SupportError(400, "Précisez le motif interne de l’annulation.");
    actorId = by.team.id;
  }
  return db.transaction(async tx => {
    const [row] = await tx.select({ slot: forfaitSlots, booking: bookings }).from(forfaitSlots).innerJoin(bookings, eq(bookings.id, forfaitSlots.bookingId))
      .where(eq(forfaitSlots.id, slotId)).for("update", { of: forfaitSlots });
    if (!row) throw new SupportError(404, "Créneau introuvable.");
    if ("client" in by && row.booking.userId !== by.client) throw new SupportError(403, "Non autorisé");
    const [restitution] = await tx.select().from(creditMovements).where(and(eq(creditMovements.slotId, slotId), eq(creditMovements.kind, "restitution")));
    if (restitution) return { ok: true, unchanged: true, restored: 0, movement: restitution.id };
    // Aucun débit actif : créneau déjà annulé hors registre, ou forfait lui-même annulé. Rien n'est crédité.
    if (row.slot.status !== "confirmed" || row.booking.status !== "confirmed") {
      return { ok: true, unchanged: true, restored: 0, reason: row.slot.status !== "confirmed" ? "créneau déjà annulé" : "forfait non actif" };
    }
    // Débit effectif : celui du registre, sinon le débit constaté (créneau confirmé décompté depuis sa création).
    let [debit] = await tx.select().from(creditMovements).where(and(eq(creditMovements.slotId, slotId), eq(creditMovements.kind, "debit")));
    if (!debit) {
      [debit] = await tx.insert(creditMovements).values({ bookingId: row.booking.id, slotId, kind: "debit", hours: row.slot.hours, source: "constat",
        data: { slotCreatedAt: row.slot.createdAt.toISOString() } }).returning();
    }
    await tx.update(forfaitSlots).set({ status: "cancelled" }).where(eq(forfaitSlots.id, slotId));
    const [movement] = await tx.insert(creditMovements).values({ bookingId: row.booking.id, slotId, kind: "restitution", hours: debit.hours, source: "annulation",
      actorId, reason: reason ?? null, data: { debit: debit.id, by: "client" in by ? "client" : "team" } }).returning();
    await tx.insert(agendaEvents).values({ spaceId: row.slot.spaceId, actorId, field: "forfait_restitution", from: "confirmed", to: "cancelled", reason: reason ?? null,
      data: { bookingId: row.booking.id, slotId, debitedHours: debit.hours, debit: debit.id, restitution: movement.id, internalReason: reason ?? undefined } });
    return { ok: true, unchanged: false, restored: debit.hours, movement: movement.id };
  });
}

/** Registre lisible par la direction et le planning : offres, décisions manquantes, mouvements d'un forfait. */
export async function forfaitLedger(actor: Actor, bookingId?: number) {
  const perms = await permissionsFor(actor);
  if (!perms.amounts || actor.role === "agent") throw new SupportError(403, "Réservé au responsable planning et à la direction.");
  const movements = bookingId ? await db.select({ m: creditMovements, space: spaces.name, date: forfaitSlots.date, start: forfaitSlots.startTime, end: forfaitSlots.endTime })
    .from(creditMovements).innerJoin(forfaitSlots, eq(forfaitSlots.id, creditMovements.slotId)).leftJoin(spaces, eq(spaces.id, forfaitSlots.spaceId))
    .where(eq(creditMovements.bookingId, bookingId)).orderBy(asc(creditMovements.id)) : [];
  return { offers: forfaitOffers, pending: forfaitPending, balance: bookingId ? await siteBalance(bookingId) : null, movements: movements.map(({ m, ...slot }) => ({ ...m, at: m.at.toISOString(), slot })) };
}
