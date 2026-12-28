import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { agendaDossiers, agendaEvents, agendaOccupations, agendaPolicies, agendaSessions, bookings, forfaitSlots, spaces, supportThreads, trainings } from "@shared/schema";
import { edgeMargins, margins as marginsOf, parseParis, parisLocal, RETRO_DAYS, type Schedule, type Slot, type SlotInput } from "@shared/agenda";
import { db } from "../db";
import { SupportError, type Tx } from "../support/service";
import { readSettings } from "../planning/permissions";

export type Executor = typeof db | Tx;
const conflict = () => new SupportError(409, "Ce créneau chevauche une occupation, une fermeture ou sa marge.");
export const slotDates = (slot: Slot) => ({ start: new Date(slot.start), end: new Date(slot.end) });

export function validLocal(value: string) {
  try { return parseParis(value); }
  catch (error) { throw new SupportError(400, (error as Error).message); }
}

export function validSlot(input: SlotInput, maxHours = 24): Slot {
  const start = validLocal(input.start);
  const end = validLocal(input.end);
  if (end <= start || end.getTime() - start.getTime() > maxHours * 3600_000) throw new SupportError(400, `Chaque créneau doit avoir une fin après son début et durer au plus ${maxHours} heures.`);
  return { start: start.toISOString(), end: end.toISOString() };
}

export function slotsOverlap(a: Slot, b: Slot, marginsA = { before: 0, after: 0 }, marginsB = { before: 0, after: 0 }) {
  return Date.parse(a.start) - marginsA.before * 60_000 < Date.parse(b.end) + marginsB.after * 60_000
    && Date.parse(b.start) - marginsB.before * 60_000 < Date.parse(a.end) + marginsA.after * 60_000;
}

export async function lockRooms(tx: Tx, ids: (number | null | undefined)[]) {
  for (const id of Array.from(new Set(ids.filter((id): id is number => id != null))).sort((a, b) => a - b)) {
    await tx.execute(sql`select pg_advisory_xact_lock(78319::integer, ${id}::integer)`);
  }
}

export async function roomConfiguration(store: Executor, id: number) {
  const [room] = await store.select().from(spaces).where(eq(spaces.id, id));
  if (!room) throw new SupportError(404, "Espace introuvable.");
  const [policy] = await store.select().from(agendaPolicies).where(eq(agendaPolicies.spaceId, id));
  return { room, policy: policy?.data ?? null };
}

function nextDay(day: string) { return new Date(Date.parse(`${day}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10); }
function legacySlot(day: string, start: string | null, end: string | null): Slot & { fullDay: boolean } {
  // Missing, malformed or ambiguous legacy times block the entire local day.
  const fullDay = { start: parseParis(`${day}T00:00`).toISOString(), end: parseParis(`${nextDay(day)}T00:00`).toISOString(), fullDay: true };
  if (!start || !end || start >= end) return fullDay;
  try {
    return { ...validSlot({ start: `${day}T${start}`, end: `${day}T${end}` }), fullDay: false };
  } catch { return fullDay; }
}

export async function historicalOccupations(store: Executor, ids: number[], from: string, to: string) {
  if (!ids.length) return [];
  const dayFrom = parisLocal(from).slice(0, 10);
  const dayTo = parisLocal(to).slice(0, 10);
  const rows = await store.select({ id: bookings.id, spaceId: bookings.spaceId, date: bookings.date, startTime: bookings.startTime, endTime: bookings.endTime })
    .from(bookings).where(and(eq(bookings.status, "confirmed"), inArray(bookings.spaceId, ids),
      sql`${bookings.date}::date between ${dayFrom}::date and ${dayTo}::date`));
  const slots = await store.select({ id: forfaitSlots.id, spaceId: forfaitSlots.spaceId, date: forfaitSlots.date, startTime: forfaitSlots.startTime, endTime: forfaitSlots.endTime })
    .from(forfaitSlots).innerJoin(bookings, eq(bookings.id, forfaitSlots.bookingId))
    .where(and(eq(forfaitSlots.status, "confirmed"), eq(bookings.status, "confirmed"), inArray(forfaitSlots.spaceId, ids),
      sql`${forfaitSlots.date} between ${dayFrom} and ${dayTo}`));
  return [...rows.flatMap(r => r.date && r.spaceId ? [{ id: `booking-${r.id}`, spaceId: r.spaceId, ...legacySlot(r.date.toISOString().slice(0, 10), r.startTime, r.endTime), type: "legacy" as const, provenance: "booking" as const }] : []),
    ...slots.map(row => ({ id: `slot-${row.id}`, spaceId: row.spaceId, ...legacySlot(row.date, row.startTime, row.endTime), type: "legacy" as const, provenance: "forfait" as const }))];
}

/**
 * Historique non bloquant, pour le filtre « Historique » : créneaux de forfait dont le créneau est encore
 * « confirmé » mais dont le forfait est annulé ou terminé, et anciennes réservations annulées. Ils sont exclus
 * des occupations actives et des indicateurs ; ils restent lisibles avec leur provenance.
 */
export async function historicalInactive(store: Executor, ids: number[], from: string, to: string) {
  if (!ids.length) return [];
  const dayFrom = parisLocal(from).slice(0, 10);
  const dayTo = parisLocal(to).slice(0, 10);
  const slots = await store.select({ id: forfaitSlots.id, spaceId: forfaitSlots.spaceId, date: forfaitSlots.date, startTime: forfaitSlots.startTime,
    endTime: forfaitSlots.endTime, slotStatus: forfaitSlots.status, bookingStatus: bookings.status })
    .from(forfaitSlots).innerJoin(bookings, eq(bookings.id, forfaitSlots.bookingId))
    .where(and(inArray(forfaitSlots.spaceId, ids), sql`${forfaitSlots.date} between ${dayFrom} and ${dayTo}`,
      sql`not (${forfaitSlots.status} = 'confirmed' and ${bookings.status} = 'confirmed')`));
  const rows = await store.select({ id: bookings.id, spaceId: bookings.spaceId, date: bookings.date, startTime: bookings.startTime, endTime: bookings.endTime, status: bookings.status })
    .from(bookings).where(and(sql`${bookings.status} <> 'confirmed'`, inArray(bookings.spaceId, ids),
      sql`${bookings.date}::date between ${dayFrom}::date and ${dayTo}::date`));
  return [...slots.map(row => ({ id: `slot-${row.id}`, spaceId: row.spaceId, ...legacySlot(row.date, row.startTime, row.endTime), type: "history" as const,
      provenance: "forfait" as const, legacyStatus: row.slotStatus === "confirmed" ? `forfait ${row.bookingStatus === "cancelled" ? "annulé" : row.bookingStatus}` : `créneau ${row.slotStatus}` })),
    ...rows.flatMap(r => r.date && r.spaceId ? [{ id: `booking-${r.id}`, spaceId: r.spaceId, ...legacySlot(r.date.toISOString().slice(0, 10), r.startTime, r.endTime),
      type: "history" as const, provenance: "booking" as const, legacyStatus: r.status === "cancelled" ? "réservation annulée" : `réservation ${r.status}` }] : [])];
}

export const minutesOf = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
const hm = (total: number) => `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;

/**
 * Occupation technique comprise : préparation avant et nettoyage après doivent tenir dans une plage validée
 * (09:00–20:00 avec 15/15 min ⇒ créneau client 09:15–19:45). Débuts alignés sur le pas configuré.
 */
/** retro : false (créneau futur exigé), true (saisie rétroactive limitée à RETRO_DAYS), "any" (gestion rétroactive habilitée, sans limite d'ancienneté). */
export function checkSchedule(policy: Schedule | null, slot: Slot, now: Date, retro: boolean | "any" = false) {
  const { start, end } = slotDates(slot);
  const startLocal = parisLocal(start);
  const endLocal = parisLocal(end);
  // Saisie rétroactive (direction, planning) : créneau passé accepté dans la limite de RETRO_DAYS ; les autres règles s'appliquent.
  const past = Boolean(retro) && start <= now;
  if (past && retro !== "any" && start.getTime() < now.getTime() - RETRO_DAYS * 86_400_000) throw new SupportError(400, `Saisie rétroactive limitée aux ${RETRO_DAYS} derniers jours.`);
  if (!past && start <= now) throw new SupportError(400, "La date de début doit être future.");
  // Délai minimum non renseigné : aucun contrôle automatique, mais la disponibilité reste « à confirmer » (voir scheduleGaps).
  if (!past && policy?.lead != null && start.getTime() < now.getTime() + policy.lead * 60_000) {
    throw new SupportError(409, `Le délai minimum de réservation n’est pas respecté (${policy.lead / 60 >= 1 && policy.lead % 60 === 0 ? `${policy.lead / 60} h` : `${policy.lead} min`} avant le début).`);
  }
  if (policy?.startStep && minutesOf(startLocal.slice(11)) % policy.startStep !== 0) {
    throw new SupportError(400, `Les débuts se font par pas de ${policy.startStep} minutes.`);
  }
  const day = new Date(`${startLocal.slice(0, 10)}T12:00:00Z`).getUTCDay();
  // Jour « sur rendez-vous » (D1) : demande acceptée, jamais réservable automatiquement ; plage convenue contrôlée à la confirmation.
  if (policy?.appointmentDays?.includes(day)) return "appointment";
  if (!policy?.openings.length) return "unknown";
  const { before, after } = edgeMargins(policy);
  const from = minutesOf(startLocal.slice(11)) - before;
  const to = (endLocal.slice(0, 10) === startLocal.slice(0, 10) ? minutesOf(endLocal.slice(11)) : 24 * 60) + after;
  return policy.openings.some(o => o.day === day && startLocal.slice(0, 10) === endLocal.slice(0, 10)
    && minutesOf(o.start) <= from && minutesOf(o.end) >= to) ? "available" : "outside";
}

/** Fenêtre client d'une plage d'ouverture, marges déduites (ex. 09:00–20:00 → 09:15–19:45) ; plage entière si edgeMargins est faux. */
export function clientWindow(policy: Schedule | null, range: { start: string; end: string }) {
  const { before, after } = edgeMargins(policy);
  return { start: hm(minutesOf(range.start) + before), end: hm(minutesOf(range.end) - after) };
}

/** Dimanche sur rendez-vous : la plage convenue (même jour) couvre le créneau client et ses marges. */
export function appointmentCovers(policy: Schedule | null, slot: Slot, range: { start: string; end: string }) {
  const startLocal = parisLocal(slot.start), endLocal = parisLocal(slot.end);
  if (startLocal.slice(0, 10) !== endLocal.slice(0, 10)) return false;
  const { before, after } = marginsOf(policy);
  return minutesOf(range.start) <= minutesOf(startLocal.slice(11)) - before && minutesOf(range.end) >= minutesOf(endLocal.slice(11)) + after;
}

export type ConflictInfo = {
  id: string; type: "training" | "rental" | "block" | "closure" | "legacy"; start: string; end: string;
  /** Libellé destiné à l'équipe uniquement (jamais renvoyé par une route publique). */
  label: string; marginOnly: boolean; before: number; after: number; fullDay?: boolean;
};

/**
 * Réservation par poste effective pour un espace : décision de la direction « Réservation par poste » activée, nombre réel
 * de postes renseigné et réservation par poste ouverte dans les règles de l'espace. Sinon null : une location privatise la salle.
 */
export async function seatCapacity(store: Executor, policy: Schedule | null): Promise<number | null> {
  if (!policy?.seats?.open || policy.seats.count == null) return null;
  return (await readSettings(store)).seatBooking ? policy.seats.count : null;
}
/**
 * Étendue d'une location. À l'heure : nombre de postes (1 par défaut), dans la limite des postes de l'espace.
 * Demi-journée, journée et packs d'heures : salle entière (décision de la direction du 28/12/2026), donc seats = null.
 * Réservation par poste fermée : seats = null et wholeRoom = false, comme pour un espace sans postes individuels.
 */
export async function rentalExtent(store: Executor, policy: Schedule | null, input: { formula: string; seats?: number; pack?: boolean }): Promise<{ seats: number | null; wholeRoom: boolean }> {
  const capacity = await seatCapacity(store, policy);
  if (capacity == null) {
    if (input.seats != null && input.seats > 1) throw new SupportError(400, "La réservation de plusieurs postes n’est pas ouverte pour cet espace.");
    return { seats: null, wholeRoom: false };
  }
  if (input.formula !== "hour" || input.pack) return { seats: null, wholeRoom: true };
  const seats = input.seats ?? 1;
  if (seats > capacity) throw new SupportError(400, `Cet espace compte ${capacity} poste${capacity > 1 ? "s" : ""} au plus.`);
  return { seats, wholeRoom: false };
}

/**
 * Postes occupés au moment le plus chargé d'un créneau, marges comprises. Des locations qui se succèdent utilisent
 * le même poste : seules celles qui se recouvrent réellement s'additionnent.
 */
export function peakSeats(slot: Slot, own: { before: number; after: number }, rentals: (Slot & { before: number; after: number; seats: number })[]) {
  const wide = (s: Slot, m: { before: number; after: number }) => ({ start: Date.parse(s.start) - m.before * 60_000, end: Date.parse(s.end) + m.after * 60_000 });
  const window = wide(slot, own);
  const busy = rentals.map(r => ({ ...wide(r, r), seats: r.seats })).filter(r => r.start < window.end && r.end > window.start);
  // Le maximum est toujours atteint au début d'une location (ou au début du créneau).
  return Math.max(0, ...[window.start, ...busy.map(r => Math.max(r.start, window.start))].map(t => busy.reduce((n, r) => n + (r.start <= t && r.end > t ? r.seats : 0), 0)));
}

/** Postes demandés : nombre, null pour la salle entière, absent pour relire ceux du dossier exclu. */
type RentalScope = { sessionId?: string; threadId?: string; seats?: number | null };

/** Toutes les occupations actives qui empêchent ce créneau, avec la cause (chevauchement réel ou seulement marge). */
export async function findConflicts(store: Executor, spaceId: number, slot: Slot, policy: Schedule | null, exclude?: RentalScope, margins = true): Promise<ConflictInfo[]> {
  const start = new Date(Date.parse(slot.start) - 15 * 86_400_000);
  const end = new Date(Date.parse(slot.end) + 15 * 86_400_000);
  // Marges non renseignées : chevauchement réel seulement (borne basse), la disponibilité restant « à confirmer ».
  const own = margins ? marginsOf(policy) : { before: 0, after: 0 };
  const entries = await store.select({ row: agendaOccupations, title: trainings.title, reference: supportThreads.reference,
    seats: sql<number | null>`(${agendaDossiers.form}->>'seats')::int` }).from(agendaOccupations)
    .leftJoin(agendaSessions, eq(agendaSessions.id, agendaOccupations.sessionId)).leftJoin(trainings, eq(trainings.id, agendaSessions.trainingId))
    .leftJoin(supportThreads, eq(supportThreads.id, agendaOccupations.threadId)).leftJoin(agendaDossiers, eq(agendaDossiers.threadId, agendaOccupations.threadId))
    .where(and(eq(agendaOccupations.spaceId, spaceId), isNull(agendaOccupations.releasedAt),
      sql`${agendaOccupations.startsAt} < ${end}`, sql`${agendaOccupations.endsAt} > ${start}`));
  const found: ConflictInfo[] = [];
  // Postes individuels : les locations qui se chevauchent se partagent les postes ; une location antérieure à la réservation
  // par poste (sans nombre de postes) occupe toute la salle. Comptage au moment le plus chargé : jamais de surréservation.
  const capacity = await seatCapacity(store, policy);
  let wanted = exclude?.seats;
  if (capacity != null && wanted === undefined && exclude?.threadId) {
    const [own] = await store.select({ seats: sql<number | null>`(${agendaDossiers.form}->>'seats')::int` }).from(agendaDossiers).where(eq(agendaDossiers.threadId, exclude.threadId));
    wanted = own?.seats ?? undefined;
  }
  const sharedRentals: Parameters<typeof peakSeats>[2] = [];
  const shared: ConflictInfo[] = [];
  for (const { row, title, reference, seats } of entries) {
    if ((exclude?.sessionId && row.sessionId === exclude.sessionId) || (exclude?.threadId && row.threadId === exclude.threadId)) continue;
    const other = { start: row.startsAt.toISOString(), end: row.endsAt.toISOString() };
    if (!slotsOverlap(slot, other, own, row)) continue;
    const label = row.type === "training" ? `la formation « ${title ?? "session"} »` : row.type === "rental" ? `la location ${reference ?? ""}`.trim()
      : row.type === "block" ? "un blocage" : "une fermeture";
    const info: ConflictInfo = { id: row.id, type: row.type, ...other, label, marginOnly: !slotsOverlap(slot, other), before: Math.max(own.before, row.after), after: Math.max(own.after, row.before) };
    if (capacity != null && row.type === "rental") { sharedRentals.push({ ...other, before: row.before, after: row.after, seats: Math.min(seats ?? capacity, capacity) }); shared.push(info); }
    else found.push(info);
  }
  // Postes encore libres pour la demande : les locations partagées ne bloquent pas ; sinon elles restent des conflits.
  if (shared.length && (capacity == null || peakSeats(slot, own, sharedRentals) + (wanted ?? capacity) > capacity)) found.push(...shared);
  const legacy = await historicalOccupations(store, [spaceId], start.toISOString(), end.toISOString());
  for (const row of legacy) {
    if (!slotsOverlap(slot, row, own, own)) continue;
    found.push({ id: row.id, type: "legacy", start: row.start, end: row.end, label: row.fullDay ? "une réservation historique (journée entière, horaire inconnu)" : "une réservation historique",
      marginOnly: !slotsOverlap(slot, row), before: own.before, after: own.after, fullDay: row.fullDay });
  }
  return found.sort((a, b) => a.start.localeCompare(b.start));
}

export async function checkConflict(store: Executor, spaceId: number, slot: Slot, policy: Schedule | null, exclude?: RentalScope, margins = true) {
  if ((await findConflicts(store, spaceId, slot, policy, exclude, margins)).length) throw conflict();
}

export async function savePolicy(spaceId: number, data: Schedule, editorId: number) {
  return db.transaction(async tx => {
    await lockRooms(tx, [spaceId]);
    const { policy } = await roomConfiguration(tx, spaceId);
    await tx.insert(agendaPolicies).values({ spaceId, data, editorId }).onConflictDoUpdate({
      target: agendaPolicies.spaceId, set: { data, editorId, updatedAt: new Date() },
    });
    await tx.insert(agendaEvents).values({ spaceId, actorId: editorId, field: "policy", reason: data.reason, data: { previous: policy, current: data } });
  });
}

export async function addBlock(spaceId: number, slot: Slot, type: "block" | "closure", reason: string, actorId: number) {
  if (Date.parse(slot.start) <= Date.now()) throw new SupportError(400, "Prévoyez un créneau futur.");
  return db.transaction(async tx => {
    await lockRooms(tx, [spaceId]);
    const { policy } = await roomConfiguration(tx, spaceId);
    await checkConflict(tx, spaceId, slot, policy, undefined, false);
    const id = randomUUID();
    await tx.insert(agendaOccupations).values({ id, spaceId, type, startsAt: new Date(slot.start), endsAt: new Date(slot.end), note: reason });
    await tx.insert(agendaEvents).values({ spaceId, occupationId: id, actorId, field: type, to: "active", reason });
    return { id };
  });
}

export async function releaseBlock(id: string, reason: string, actorId: number) {
  return db.transaction(async tx => {
    const [row] = await tx.select().from(agendaOccupations).where(eq(agendaOccupations.id, id));
    if (!row || !["block", "closure"].includes(row.type)) throw new SupportError(404, "Blocage introuvable.");
    await lockRooms(tx, [row.spaceId]);
    const [released] = await tx.update(agendaOccupations).set({ releasedAt: new Date() })
      .where(and(eq(agendaOccupations.id, id), isNull(agendaOccupations.releasedAt))).returning({ id: agendaOccupations.id });
    if (released) await tx.insert(agendaEvents).values({ spaceId: row.spaceId, occupationId: id, actorId, field: row.type, from: "active", to: "released", reason });
    return { ok: true };
  });
}

export async function planning(from: string, to: string, spaceId?: number) {
  const rooms = await db.select({ id: spaces.id, name: spaces.name, active: spaces.isActive }).from(spaces).where(spaceId ? eq(spaces.id, spaceId) : undefined);
  const ids = rooms.map(room => room.id);
  if (!ids.length) return { rooms, entries: [] };
  const entries = await db.select().from(agendaOccupations).where(and(inArray(agendaOccupations.spaceId, ids), isNull(agendaOccupations.releasedAt),
    sql`${agendaOccupations.startsAt} < ${new Date(to)}`, sql`${agendaOccupations.endsAt} > ${new Date(from)}`));
  const legacy = await historicalOccupations(db, ids, from, to);
  return { rooms, entries: [...entries.map(entry => ({ ...entry, start: entry.startsAt.toISOString(), end: entry.endsAt.toISOString() })), ...legacy]
    .filter(e => Date.parse(e.start) < Date.parse(to) && Date.parse(e.end) > Date.parse(from)).sort((a, b) => a.start.localeCompare(b.start)) };
}
