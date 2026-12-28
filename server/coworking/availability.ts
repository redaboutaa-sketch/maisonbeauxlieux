import { and, eq, isNull, sql } from "drizzle-orm";
import { agendaDossiers, agendaOccupations, spaces } from "@shared/schema";
import { durationFits, margins as marginsOf, parisLocal, parseParis, scheduleGaps, type Slot } from "@shared/agenda";
import type { AvailabilityQuery, SpaceAvailability } from "@shared/coworking";
import { assessRental } from "../agenda/dossiers";
import { checkSchedule, clientWindow, historicalOccupations, minutesOf, peakSeats, roomConfiguration, seatCapacity, slotsOverlap, type Executor } from "../agenda/rooms";
import { SupportError } from "../support/service";

const hm = (total: number) => `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;

/**
 * Disponibilités publiques d'un jour (heure de Paris). Mêmes règles que le dépôt et la confirmation :
 * checkSchedule (plages, marges, préavis, pas des débuts, jour sur rendez-vous), occupations actives (locations confirmées,
 * formations, blocages, fermetures) avec leurs marges, anciennes réservations. Aucune identité ni détail d'occupation renvoyé.
 * Indicatif : la vérification fait foi au dépôt (verrou de l'espace) puis à la confirmation par l'équipe (transaction).
 */
export async function searchAvailability(store: Executor, query: AvailabilityQuery, now = new Date()): Promise<SpaceAvailability[]> {
  const rows = await store.select({ id: spaces.id }).from(spaces)
    .where(and(eq(spaces.isActive, true), query.space ? eq(spaces.id, query.space) : undefined)).orderBy(spaces.id);
  if (query.space && !rows.length) throw new SupportError(404, "Cet espace n’est plus disponible.");
  let dayStart: Date;
  try { dayStart = parseParis(`${query.date}T00:00`); } catch { throw new SupportError(400, "Date invalide."); }
  if (query.date < parisLocal(now).slice(0, 10)) throw new SupportError(400, "Choisissez une date à venir.");
  if (dayStart.getTime() > now.getTime() + 400 * 86_400_000) throw new SupportError(400, "Choisissez une date dans les douze prochains mois.");
  const results: SpaceAvailability[] = [];
  for (const { id } of rows) results.push(await spaceDay(store, id, query, now));
  return results;
}

async function spaceDay(store: Executor, spaceId: number, query: AvailabilityQuery, now: Date): Promise<SpaceAvailability> {
  const { room, policy } = await roomConfiguration(store, spaceId);
  const base = { spaceId, starts: [] as string[], minutes: null as number | null, price: null as string | null };
  const rate = policy?.rates.find(r => r.formula === query.formula);
  if (!policy || scheduleGaps(policy).length) return { ...base, status: "incomplete" };
  if (!rate) return { ...base, status: "unsupported" };
  const minutes = query.formula === "hour" ? query.minutes ?? rate.min : rate.min;
  if (!durationFits(rate, minutes)) throw new SupportError(400, rate.min === rate.max ? `Cette formule dure ${rate.min / 60} h.`
    : `Durée possible : de ${rate.min} à ${rate.max} min${rate.step ? `, par pas de ${rate.step} min` : ""}.`);
  const day = new Date(`${query.date}T12:00:00Z`).getUTCDay();
  if (policy.appointmentDays?.includes(day)) return { ...base, minutes, status: "appointment" };
  const openings = policy.openings.filter(o => o.day === day);
  if (!openings.length) return { ...base, minutes, status: "closed" };

  const own = marginsOf(policy);
  const from = new Date(parseParis(`${query.date}T00:00`).getTime() - 86_400_000);
  const to = new Date(from.getTime() + 3 * 86_400_000);
  const active = await store.select({ startsAt: agendaOccupations.startsAt, endsAt: agendaOccupations.endsAt, before: agendaOccupations.before, after: agendaOccupations.after,
    type: agendaOccupations.type, seats: sql<number | null>`(${agendaDossiers.form}->>'seats')::int` })
    .from(agendaOccupations).leftJoin(agendaDossiers, eq(agendaDossiers.threadId, agendaOccupations.threadId)).where(and(eq(agendaOccupations.spaceId, spaceId), isNull(agendaOccupations.releasedAt),
      sql`${agendaOccupations.startsAt} < ${to}`, sql`${agendaOccupations.endsAt} > ${from}`));
  const legacy = await historicalOccupations(store, [spaceId], from.toISOString(), to.toISOString());
  const capacity = await seatCapacity(store, policy);
  const step = policy.startStep ?? 15;
  const starts: string[] = [];
  let first: Slot | null = null;
  for (const opening of openings) {
    const window = clientWindow(policy, opening);
    for (let t = Math.ceil(minutesOf(window.start) / step) * step; t + minutes <= minutesOf(window.end); t += step) {
      let slot: Slot;
      try {
        slot = { start: parseParis(`${query.date}T${hm(t)}`).toISOString(), end: parseParis(`${query.date}T${hm(t + minutes)}`).toISOString() };
      } catch { continue; } // heure inexistante ou ambiguë (changement d'heure)
      try { if (checkSchedule(policy, slot, now) !== "available") continue; } catch { continue; }
      const overlapping = active.filter(o => slotsOverlap(slot, { start: o.startsAt.toISOString(), end: o.endsAt.toISOString() }, own, o));
      // Postes individuels (réservation par poste ouverte) : à l'heure, un poste libre suffit ; demi-journée et journée réservent toute la salle.
      if (capacity == null ? overlapping.length > 0 : overlapping.some(o => o.type !== "rental")
        || peakSeats(slot, own, overlapping.map(o => ({ start: o.startsAt.toISOString(), end: o.endsAt.toISOString(), before: o.before, after: o.after, seats: Math.min(o.seats ?? capacity, capacity) })))
          + (query.formula === "hour" ? 1 : capacity) > capacity) continue;
      if (legacy.some(o => slotsOverlap(slot, o, own, own))) continue;
      if (!starts.includes(hm(t))) { starts.push(hm(t)); first ??= slot; }
    }
  }
  if (!first) return { ...base, minutes, status: "full" };
  // Prix : calcul serveur identique au devis et au dépôt (une seule source).
  let price: string | null = null;
  try { price = (await assessRental(store, { spaceId: room.id, formula: query.formula, guests: 1,
    slot: { start: parisLocal(first.start), end: parisLocal(first.end) } }, first)).price; }
  catch { price = null; }
  return { spaceId, status: "open", starts: starts.sort(), minutes, price };
}
