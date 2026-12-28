import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import {
  agendaDossiers, agendaEvents, agendaOccupations, agendaPolicies, creditUses, agendaSessions, bookings, contactMessages, documents,
  planningAlerts, spaces, supportMessages, supportNotifications, supportThreads, trainings, users,
} from "@shared/schema";
import { parseParis, parisLocal, scheduleGapLabels, scheduleGaps, shortSpaceName, type Schedule, type Slot } from "@shared/agenda";
import { db } from "../db";
import { SupportError, threadScopeFor, type Actor } from "../support/service";
import { historicalInactive, historicalOccupations, peakSeats, seatCapacity, slotsOverlap } from "../agenda/rooms";
import { slotRules, versionOf, withoutAmounts } from "../agenda/dossiers";
import { displayName, permissionsFor, readSettings, type Permissions } from "./permissions";
import { settlementState } from "../payment/settlement-state";
import { clientForfaits } from "./credit";
import { forfaitBalance } from "./balance";
import { activeDeadlines } from "./deadlines";

export const addDays = (day: string, count: number) => new Date(Date.parse(`${day}T12:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);
export const dayOf = (instant: string | Date) => parisLocal(instant).slice(0, 10);
const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
export const parisMidnight = (day: string) => parseParis(`${day}T00:00`);

export async function boardActor(actor: Actor) {
  const perms = await permissionsFor(actor);
  if (!perms.board) throw new SupportError(403, "Le planning est réservé aux rôles d’équipe (accueil, planning, direction).");
  return perms;
}

type RoomState = { state: "open" | "closed" | "unknown" | "appointment"; ranges: { start: string; end: string }[] };
function dayState(policy: Schedule | null, day: string): RoomState {
  if (policy?.appointmentDays?.includes(weekday(day))) return { state: "appointment", ranges: [] };
  if (!policy || !policy.openings.length) return { state: "unknown", ranges: [] };
  const ranges = policy.openings.filter(o => o.day === weekday(day)).map(o => ({ start: o.start, end: o.end })).sort((a, b) => a.start.localeCompare(b.start));
  return ranges.length ? { state: "open", ranges } : { state: "closed", ranges: [] };
}

async function roomsWithRules(spaceId?: number) {
  const rows = await db.select({ id: spaces.id, name: spaces.name, active: spaces.isActive, policy: agendaPolicies.data }).from(spaces)
    .leftJoin(agendaPolicies, eq(agendaPolicies.spaceId, spaces.id))
    .where(spaceId ? eq(spaces.id, spaceId) : eq(spaces.isActive, true)).orderBy(asc(spaces.id));
  return rows.map(r => ({ id: r.id, name: shortSpaceName(r.name), active: r.active, policy: r.policy ?? null,
    rules: r.policy ? { capacity: r.policy.capacity, before: r.policy.before, after: r.policy.after, lead: r.policy.lead, edgeMargins: r.policy.edgeMargins !== false,
      hasOpenings: r.policy.openings.length > 0 || Boolean(r.policy.appointmentDays?.length) } : null,
    gaps: scheduleGaps(r.policy).map(g => scheduleGapLabels[g]) }));
}

export type BoardEntry = {
  id: string; kind: "rental" | "training" | "block" | "closure" | "legacy" | "history" | "proposal";
  spaceId: number; start: string; end: string; before: number; after: number;
  label: string; threadId?: string | null; reference?: string | null; sessionId?: string | null; occupationId?: string;
  seats?: number; capacity?: number; dayIndex?: number; dayCount?: number; fullDay?: boolean; provenance?: string; legacyStatus?: string;
  status?: string; proposalKind?: "initial" | "move"; concurrent?: number; blocked?: boolean; conflict?: boolean; note?: string | null;
};

/** Occupations actives (et historique facultatif) sur une fenêtre ; noms selon les droits. */
async function entriesFor(perms: Permissions, roomIds: number[], from: Date, to: Date, history = false): Promise<BoardEntry[]> {
  if (!roomIds.length) return [];
  const occupations = await db.select({ o: agendaOccupations, title: trainings.title, capacity: agendaSessions.capacity, slots: agendaSessions.slots,
    reference: supportThreads.reference, name: supportThreads.name, status: agendaDossiers.status, rentalSeats: sql<number | null>`(${agendaDossiers.form}->>'seats')::int` })
    .from(agendaOccupations)
    .leftJoin(agendaSessions, eq(agendaSessions.id, agendaOccupations.sessionId)).leftJoin(trainings, eq(trainings.id, agendaSessions.trainingId))
    .leftJoin(supportThreads, eq(supportThreads.id, agendaOccupations.threadId)).leftJoin(agendaDossiers, eq(agendaDossiers.threadId, agendaOccupations.threadId))
    .where(and(inArray(agendaOccupations.spaceId, roomIds), isNull(agendaOccupations.releasedAt), lt(agendaOccupations.startsAt, to), gt(agendaOccupations.endsAt, from)));
  const sessionIds = Array.from(new Set(occupations.map(r => r.o.sessionId).filter((id): id is string => Boolean(id))));
  const seats = sessionIds.length ? await db.select({ id: agendaDossiers.sessionId, n: sql<number>`count(*)::int` }).from(agendaDossiers)
    .where(and(inArray(agendaDossiers.sessionId, sessionIds), inArray(agendaDossiers.status, ["confirmed", "completed"]))).groupBy(agendaDossiers.sessionId) : [];
  // Postes individuels (réservation par poste ouverte) : nombre de postes de chaque espace, pour ne pas signaler à tort
  // des locations simultanées qui tiennent dans les postes disponibles.
  const policies = await db.select({ spaceId: agendaPolicies.spaceId, data: agendaPolicies.data }).from(agendaPolicies).where(inArray(agendaPolicies.spaceId, roomIds));
  const seatRooms = new Map<number, number>();
  for (const p of policies) { const n = await seatCapacity(db, p.data); if (n != null) seatRooms.set(p.spaceId, n); }
  const result: BoardEntry[] = occupations.map(({ o, title, capacity, slots, reference, name, status, rentalSeats }) => {
    const base = { id: o.id, occupationId: o.id, spaceId: o.spaceId, start: o.startsAt.toISOString(), end: o.endsAt.toISOString(), before: o.before, after: o.after };
    if (o.type === "training") {
      const ordered = (slots ?? []).map(s => s.start).sort();
      return { ...base, kind: "training", label: title ?? "Formation", sessionId: o.sessionId, capacity: capacity ?? undefined,
        seats: seats.find(s => s.id === o.sessionId)?.n ?? 0, dayIndex: ordered.indexOf(base.start) + 1 || undefined, dayCount: ordered.length || undefined };
    }
    if (o.type === "rental") {
      const room = seatRooms.get(o.spaceId);
      return { ...base, kind: "rental", label: name ? displayName(name, perms.fullNames) : "Location", threadId: o.threadId, reference, status: status ?? undefined,
        ...(room != null && { seats: Math.min(rentalSeats ?? room, room), capacity: room }) };
    }
    return { ...base, kind: o.type, label: o.type === "block" ? "Blocage" : "Fermeture", note: perms.rules ? o.note : null };
  });
  const iso = [from.toISOString(), to.toISOString()] as const;
  for (const row of await historicalOccupations(db, roomIds, ...iso)) {
    result.push({ id: row.id, kind: "legacy", spaceId: row.spaceId, start: row.start, end: row.end, before: 0, after: 0, fullDay: row.fullDay, provenance: row.provenance,
      label: row.fullDay ? "Historique · journée entière (horaire inconnu)" : `Historique · ${row.provenance === "forfait" ? "créneau de forfait" : "ancienne réservation"}` });
  }
  if (history) {
    for (const row of await historicalInactive(db, roomIds, ...iso)) {
      result.push({ id: `h-${row.id}`, kind: "history", spaceId: row.spaceId, start: row.start, end: row.end, before: 0, after: 0, fullDay: row.fullDay,
        provenance: row.provenance, legacyStatus: row.legacyStatus,
        label: `Historique non bloquant · ${row.provenance === "forfait" ? "créneau de forfait" : "ancienne réservation"} (${row.legacyStatus})` });
    }
  }
  return result.filter(e => Date.parse(e.start) < to.getTime() && Date.parse(e.end) > from.getTime());
}

/** Vrais conflits : deux occupations actives (hors historique non bloquant) qui se recouvrent, marges comprises. */
function markConflicts(entries: BoardEntry[]) {
  const active = entries.filter(e => e.kind !== "history" && e.kind !== "proposal");
  const pairs: { a: BoardEntry; b: BoardEntry }[] = [];
  for (let i = 0; i < active.length; i++) for (let j = i + 1; j < active.length; j++) {
    const a = active[i], b = active[j];
    if (a.spaceId !== b.spaceId) continue;
    if (a.sessionId && a.sessionId === b.sessionId) continue;
    if (!slotsOverlap(a, b, a, b)) continue;
    // Locations par poste : pas de conflit tant que les locations qui chevauchent l'une ou l'autre tiennent dans les postes.
    if (a.kind === "rental" && b.kind === "rental" && a.capacity != null && a.seats != null && b.seats != null) {
      // Seul le moment où a et b sont présentes ensemble compte : une surcharge ailleurs est signalée par ses propres locations.
      const both = { start: a.start > b.start ? a.start : b.start, end: a.end < b.end ? a.end : b.end };
      const rentals = active.filter(e => e.spaceId === a.spaceId && e.kind === "rental").map(e => ({ start: e.start, end: e.end, before: e.before, after: e.after, seats: e.seats ?? a.capacity! }));
      if (peakSeats(both, { before: Math.max(a.before, b.before), after: Math.max(a.after, b.after) }, rentals) <= a.capacity) continue;
    }
    a.conflict = true; b.conflict = true; pairs.push({ a, b });
  }
  return pairs;
}

/** Proposition dans un espace réservé par poste : plus assez de postes libres sur le créneau. */
function overbooked(p: BoardEntry, active: BoardEntry[]) {
  const rentals = active.filter(e => e.spaceId === p.spaceId && e.threadId !== p.threadId && e.kind === "rental" && e.capacity != null);
  if (!rentals.length) return false;
  const capacity = rentals[0].capacity!;
  const peak = peakSeats(p, { before: 0, after: 0 }, rentals.map(e => ({ start: e.start, end: e.end, before: e.before, after: e.after, seats: e.seats ?? capacity })));
  return peak > 0 && peak + (p.seats ?? capacity) > capacity;
}

async function proposalsFor(perms: Permissions, roomIds: number[], from: Date, to: Date, active: BoardEntry[]) {
  const rows = await db.select({ d: agendaDossiers, reference: supportThreads.reference, name: supportThreads.name }).from(agendaDossiers)
    .innerJoin(supportThreads, eq(supportThreads.id, agendaDossiers.threadId))
    .where(and(eq(agendaDossiers.kind, "rental"), isNotNull(agendaDossiers.proposal), inArray(agendaDossiers.status, ["proposed", "confirmed"])));
  const list: BoardEntry[] = rows.flatMap(({ d, reference, name }) => {
    const p = d.proposal as Slot & { spaceId?: number };
    const spaceId = p.spaceId ?? d.spaceId!;
    if (!roomIds.includes(spaceId) || Date.parse(p.start) >= to.getTime() || Date.parse(p.end) <= from.getTime()) return [];
    return [{ id: `p-${d.threadId}`, kind: "proposal" as const, spaceId, start: p.start, end: p.end, before: 0, after: 0, threadId: d.threadId, reference,
      proposalKind: d.status === "confirmed" ? "move" as const : "initial" as const, status: d.status, ...(d.form.formula === "hour" && !d.form.forfaitWish && { seats: Number(d.form.seats) || 1 }),
      label: `${name ? displayName(name, perms.fullNames) : "Demande"} · ${d.status === "confirmed" ? "déplacement proposé" : "créneau proposé"}, ne bloque pas` }];
  });
  for (const p of list) {
    p.concurrent = list.filter(o => o !== p && o.spaceId === p.spaceId && slotsOverlap(o, p)).length + 1;
    p.blocked = active.some(e => e.spaceId === p.spaceId && e.threadId !== p.threadId && e.kind !== "history" && !(e.kind === "rental" && e.capacity != null) && slotsOverlap(p, e, { before: 0, after: 0 }, e))
      || overbooked(p, active);
  }
  return list;
}

export async function board(actor: Actor, query: { from: string; days: number; space?: number; history?: boolean }) {
  const perms = await boardActor(actor);
  if (query.days < 1 || query.days > 8) throw new SupportError(400, "Le planning détaillé couvre un jour ou une semaine (8 jours au plus).");
  const from = parisMidnight(query.from);
  const to = parisMidnight(addDays(query.from, query.days));
  const rooms = await roomsWithRules(query.space);
  const ids = rooms.map(r => r.id);
  const entries = await entriesFor(perms, ids, from, to, query.history);
  const conflicts = markConflicts(entries);
  const proposals = await proposalsFor(perms, ids, from, to, entries);
  const days = Array.from({ length: query.days }, (_, i) => {
    const day = addDays(query.from, i);
    const hours = (parisMidnight(addDays(day, 1)).getTime() - parisMidnight(day).getTime()) / 3600_000;
    return { date: day, hours, dst: hours !== 24 ? `Changement d’heure : journée de ${hours} h` : null };
  });
  return {
    now: new Date().toISOString(), today: dayOf(new Date()), permissions: perms,
    rooms: rooms.map(({ policy, ...r }) => ({ ...r, days: days.map(d => ({ date: d.date, ...dayState(policy, d.date) })) })),
    days, entries: [...entries, ...proposals].sort((a, b) => a.start.localeCompare(b.start)),
    conflicts: conflicts.map(({ a, b }) => ({ spaceId: a.spaceId, a: { id: a.id, label: a.label, start: a.start, end: a.end, threadId: a.threadId ?? null },
      b: { id: b.id, label: b.label, start: b.start, end: b.end, threadId: b.threadId ?? null } })),
  };
}

/** Vue Mois : agrégats par jour et par espace, sur la grille complète du mois (6 semaines au plus), sans donnée nominative. */
export async function monthSummary(actor: Actor, month: string, space?: number) {
  const perms = await boardActor(actor);
  const first = `${month}-01`;
  const lead = (weekday(first) + 6) % 7;
  const start = addDays(first, -lead);
  const nextMonth = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 1)).toISOString().slice(0, 10);
  const span = Math.ceil(((Date.parse(`${nextMonth}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) / 86_400_000) / 7) * 7;
  if (span > 42) throw new SupportError(400, "Période trop longue.");
  const from = parisMidnight(start), to = parisMidnight(addDays(start, span));
  const rooms = await roomsWithRules(space);
  const ids = rooms.map(r => r.id);
  const entries = await entriesFor(perms, ids, from, to, false);
  markConflicts(entries);
  const proposals = await proposalsFor(perms, ids, from, to, entries);
  const days = Array.from({ length: span }, (_, i) => {
    const date = addDays(start, i);
    const dayFrom = parisMidnight(date).getTime(), dayTo = parisMidnight(addDays(date, 1)).getTime();
    const within = (e: BoardEntry) => Date.parse(e.start) < dayTo && Date.parse(e.end) > dayFrom;
    const today = entries.filter(within);
    const count = (kind: BoardEntry["kind"]) => today.filter(e => e.kind === kind).length;
    return {
      date, inMonth: date.startsWith(month),
      counts: { rental: count("rental"), training: count("training"), block: count("block"), closure: count("closure"), legacy: count("legacy"), proposal: proposals.filter(within).length },
      conflicts: today.filter(e => e.conflict).length,
      rooms: rooms.map(r => ({ id: r.id, state: dayState(r.policy, date).state, busy: today.filter(e => e.spaceId === r.id).length })),
    };
  });
  return { month, start, weeks: span / 7, today: dayOf(new Date()), rooms: rooms.map(({ policy: _p, ...r }) => r), days };
}

// ——— Demandes : lecture commune fils + dossiers ———

/** Début de la prestation (location : créneau ; formation : première séance), pour les filtres de période et le tri. */
const prestationStart = sql`coalesce((${agendaDossiers.current}->>'start')::timestamptz, (select s.first_at from agenda_sessions s where s.id = ${agendaDossiers.sessionId}))`;
/** Demandes anciennes à régulariser : encore en attente alors que la prestation a commencé. */
const retroPending = sql`${agendaDossiers.status} in ('received','review','incomplete','waitlist','proposed') and ${prestationStart} <= now()`;

export type RequestView = "todo" | "waiting" | "unassigned" | "unread" | "mine" | "confirmed" | "closed" | "retro" | "all";
const todoStates = ["received", "review", "incomplete"];
const closedStates = ["refused", "cancelled", "completed"];

function requestFilter(view: RequestView, actor: Actor): SQL | undefined {
  const lastClient = sql`(select m.author from ${supportMessages} m where m.thread_id = ${supportThreads.id} and m.author <> 'note' order by m.id desc limit 1) = 'client'`;
  const unread = sql`exists (select 1 from ${supportNotifications} n where n.thread_id = ${supportThreads.id} and n.audience = 'team' and n.recipient_id = ${actor.id} and n.read_at is null and n.kind in ('created','message'))`;
  const openThread = inArray(supportThreads.status, ["new", "active", "waiting"]);
  switch (view) {
    case "todo": return or(inArray(agendaDossiers.status, todoStates),
      and(isNull(agendaDossiers.threadId), inArray(supportThreads.status, ["new", "active"]), lastClient));
    case "waiting": return or(eq(agendaDossiers.status, "proposed"), and(eq(agendaDossiers.status, "confirmed"), isNotNull(agendaDossiers.proposal)),
      and(isNull(agendaDossiers.threadId), eq(supportThreads.status, "waiting")));
    case "unassigned": return and(isNull(supportThreads.assigneeId), or(isNull(agendaDossiers.threadId), sql`${agendaDossiers.status} not in ('refused','cancelled','completed')`), openThread);
    case "unread": return unread;
    case "mine": return eq(supportThreads.assigneeId, actor.id);
    case "confirmed": return eq(agendaDossiers.status, "confirmed");
    case "closed": return or(inArray(agendaDossiers.status, closedStates), and(isNull(agendaDossiers.threadId), inArray(supportThreads.status, ["resolved", "archived"])));
    case "retro": return retroPending;
    default: return undefined;
  }
}

/**
 * Ordre des demandes, appliqué en SQL avant la limite et la pagination :
 * - newest : date réelle de création (support_threads.created_at), de la plus récente à la plus ancienne ;
 * - oldest : même date, de la plus ancienne à la plus récente ;
 * - recent : dernière activité (updated_at) ; slot : début de la prestation.
 * L'identifiant départage les ex aequo, pour une pagination stable.
 */
export type RequestOrder = "newest" | "oldest" | "recent" | "slot";
const requestOrder = (order: RequestOrder) =>
  order === "slot" ? [sql`${prestationStart} desc nulls last`, desc(supportThreads.id)]
  : order === "oldest" ? [asc(supportThreads.createdAt), asc(supportThreads.id)]
  : order === "newest" ? [desc(supportThreads.createdAt), desc(supportThreads.id)]
  : [desc(supportThreads.updatedAt), desc(supportThreads.id)];

export async function requestRows(actor: Actor, perms: Permissions, where: SQL | undefined, limit: number, offset = 0, order: RequestOrder = "recent") {
  const rows = await db.select({ t: supportThreads, d: agendaDossiers, assignee: users.firstName, assigneeLast: users.lastName,
    lastAuthor: sql<string | null>`(select m.author from ${supportMessages} m where m.thread_id = ${supportThreads.id} and m.author <> 'note' order by m.id desc limit 1)`,
    lastBody: sql<string | null>`(select left(m.body, 160) from ${supportMessages} m where m.thread_id = ${supportThreads.id} and m.author <> 'note' order by m.id desc limit 1)`,
    lastAt: sql<string | null>`(select m.created_at from ${supportMessages} m where m.thread_id = ${supportThreads.id} order by m.id desc limit 1)`,
    unread: sql<boolean>`exists (select 1 from ${supportNotifications} n where n.thread_id = ${supportThreads.id} and n.audience = 'team' and n.recipient_id = ${actor.id} and n.read_at is null and n.kind in ('created','message'))`,
  }).from(supportThreads).leftJoin(agendaDossiers, eq(agendaDossiers.threadId, supportThreads.id)).leftJoin(users, eq(users.id, supportThreads.assigneeId))
    .where(and(threadScopeFor(actor), where))
    .orderBy(...requestOrder(order)).limit(limit).offset(offset);
  return rows.map(({ t, d, assignee, assigneeLast, lastAuthor, lastBody, lastAt, unread }) => ({
    threadId: t.id, reference: t.reference, threadKind: t.kind, kind: d?.kind ?? "question", category: t.category, subject: t.subject,
    name: displayName(t.name, perms.fullNames), conversation: t.status, demande: d?.status ?? null, createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(), assigneeId: t.assigneeId, assignee: assignee ? `${assignee} ${assigneeLast?.[0] ?? ""}.`.trim() : null,
    slot: d?.current ?? null, proposal: d?.proposal ?? null, spaceId: d?.spaceId ?? t.spaceId, label: (d?.kind === "rental" || (!d && t.spaceId)) && (d?.snapshot.title ?? t.contextLabel) ? shortSpaceName((d?.snapshot.title ?? t.contextLabel)!) : d?.snapshot.title ?? t.contextLabel ?? null,
    lastMessage: lastBody ? { author: lastAuthor, excerpt: lastBody, at: lastAt } : null, unread,
  }));
}

export async function requestList(actor: Actor, query: { view: RequestView; type?: string; q?: string; period?: number; page: number; when?: "upcoming" | "past"; sort?: "created" | "oldest" | "slot" }) {
  const perms = await permissionsFor(actor);
  if (!perms.allThreads && query.view === "unassigned") throw new SupportError(403, "Cette file est réservée aux rôles d’équipe.");
  const where: (SQL | undefined)[] = [requestFilter(query.view, actor)];
  if (query.type === "question") where.push(isNull(agendaDossiers.threadId));
  else if (query.type) where.push(eq(agendaDossiers.kind, query.type as "rental"));
  if (query.period) where.push(gt(supportThreads.createdAt, new Date(Date.now() - query.period * 86_400_000)));
  if (query.when === "upcoming") where.push(sql`${prestationStart} > now()`);
  else if (query.when === "past") where.push(sql`${prestationStart} <= now()`);
  if (query.q) {
    const needle = query.q.toLowerCase();
    where.push(or(...[supportThreads.name, supportThreads.email, supportThreads.subject, supportThreads.reference].map(col => sql`strpos(lower(${col}), ${needle}) > 0`)));
  }
  const rows = await requestRows(actor, perms, and(...where), 31, query.page * 30,
    // « À traiter » : les plus récentes d'abord (date de création réelle) ; « Anciennes à régulariser » garde l'ordre chronologique.
    query.sort === "slot" ? "slot" : query.sort === "created" ? "newest" : query.sort === "oldest" ? "oldest"
    : query.view === "todo" ? "newest" : query.view === "retro" ? "oldest" : "recent");
  return { rows: rows.slice(0, 30), more: rows.length > 30 };
}

// ——— Accueil : chiffres, files et alertes ———

/** `now` n'est paramétrable que pour les contrôles (heure de référence maîtrisée) ; la route utilise l'heure du serveur. */
export async function overview(actor: Actor, now = new Date()) {
  const perms = await boardActor(actor);
  const today = dayOf(now);
  const rooms = await roomsWithRules();
  const ids = rooms.map(r => r.id);
  const dayFrom = parisMidnight(today), dayTo = parisMidnight(addDays(today, 1));
  const horizon = parisMidnight(addDays(today, 31));
  // Tri explicite : les occupations actives et l'historique arrivent de sources distinctes, sans ordre garanti.
  const upcoming = (await entriesFor(perms, ids, dayFrom, horizon, false)).sort((a, b) => Date.parse(a.start) - Date.parse(b.start) || a.spaceId - b.spaceId);
  const conflicts = markConflicts(upcoming);
  const arrivalKinds = ["rental", "training", "legacy"];
  const arrivals = upcoming.filter(e => arrivalKinds.includes(e.kind) && Date.parse(e.start) >= dayFrom.getTime() && Date.parse(e.start) < dayTo.getTime());
  const next = upcoming.filter(e => arrivalKinds.includes(e.kind) && Date.parse(e.start) >= now.getTime()).slice(0, 6);
  // Bloc « À traiter » : plus récentes en tête ; le compteur garde l'âge de la plus ancienne.
  const todo = await requestRows(actor, perms, requestFilter("todo", actor), 200, 0, "newest");
  const oldestTodo = (await requestRows(actor, perms, requestFilter("todo", actor), 1, 0, "oldest"))[0]?.createdAt ?? null;
  const waiting = await requestRows(actor, perms, requestFilter("waiting", actor), 200, 0, "oldest");
  // Compteur des dossiers historiques à régulariser (aucune confirmation automatique).
  const [retro] = await db.select({ count: sql<number>`count(*)::int`, oldest: sql<string | null>`min(${prestationStart})` }).from(agendaDossiers)
    .innerJoin(supportThreads, eq(supportThreads.id, agendaDossiers.threadId)).where(and(threadScopeFor(actor), retroPending));
  const [nextSession] = await db.select({ s: agendaSessions, title: trainings.title, room: spaces.name,
    seats: sql<number>`(select count(*)::int from ${agendaDossiers} where ${agendaDossiers.sessionId} = ${agendaSessions.id} and ${agendaDossiers.status} in ('confirmed','completed'))` })
    .from(agendaSessions).innerJoin(trainings, eq(trainings.id, agendaSessions.trainingId)).leftJoin(spaces, eq(spaces.id, agendaSessions.spaceId))
    .where(and(eq(agendaSessions.status, "published"), gt(agendaSessions.lastAt, now))).orderBy(asc(agendaSessions.firstAt)).limit(1);
  const alerts = await db.select({ a: planningAlerts, reference: supportThreads.reference }).from(planningAlerts)
    .leftJoin(supportThreads, eq(supportThreads.id, planningAlerts.threadId)).where(isNull(planningAlerts.resolvedAt)).orderBy(desc(planningAlerts.id)).limit(50);
  const room = (id: number) => rooms.find(r => r.id === id)?.name ?? "Espace";
  return {
    now: now.toISOString(), today, permissions: perms,
    kpis: {
      arrivalsToday: { count: arrivals.length, byRoom: ids.map(id => ({ spaceId: id, name: room(id), count: arrivals.filter(a => a.spaceId === id).length })).filter(r => r.count) },
      toProcess: { count: todo.length, oldest: oldestTodo },
      waitingClient: { count: waiting.length, oldest: waiting[0]?.updatedAt ?? null },
      retroPending: { count: retro?.count ?? 0, oldest: retro?.oldest ? new Date(retro.oldest).toISOString() : null },
      nextTraining: nextSession ? { sessionId: nextSession.s.id, title: nextSession.title, start: nextSession.s.firstAt.toISOString(), room: nextSession.room ? shortSpaceName(nextSession.room) : nextSession.room,
        location: nextSession.s.location, seats: nextSession.seats, capacity: nextSession.s.capacity } : null,
    },
    todo: todo.slice(0, 40), waiting: waiting.slice(0, 20),
    arrivals: arrivals.map(a => ({ ...a, room: room(a.spaceId) })), next: next.map(a => ({ ...a, room: room(a.spaceId), day: dayOf(a.start) })),
    conflicts: conflicts.slice(0, 20).map(({ a, b }) => ({ room: room(a.spaceId), spaceId: a.spaceId, a: { id: a.id, label: a.label, start: a.start, end: a.end, threadId: a.threadId ?? null },
      b: { id: b.id, label: b.label, start: b.start, end: b.end, threadId: b.threadId ?? null } })),
    alerts: alerts.map(({ a, reference }) => ({ id: a.id, threadId: a.threadId, reference, kind: a.kind, message: a.message, at: a.createdAt.toISOString() })),
    missingRules: rooms.filter(r => r.gaps.length).map(r => ({ spaceId: r.id, name: r.name, missing: r.gaps })),
  };
}

// ——— Fiche unique ———

export async function fiche(actor: Actor, threadId: string) {
  const perms = await permissionsFor(actor);
  const [row] = await db.select({ t: supportThreads, d: agendaDossiers, space: spaces.name }).from(supportThreads)
    .leftJoin(agendaDossiers, eq(agendaDossiers.threadId, supportThreads.id)).leftJoin(spaces, eq(spaces.id, sql`coalesce(${agendaDossiers.spaceId}, ${supportThreads.spaceId})`))
    .where(and(eq(supportThreads.id, threadId), threadScopeFor(actor)));
  if (!row) throw new SupportError(404, "Dossier introuvable.");
  const { t, d } = row;
  const [assignee] = t.assigneeId ? await db.select({ firstName: users.firstName, lastName: users.lastName }).from(users).where(eq(users.id, t.assigneeId)) : [];
  const events = d ? await db.select({ e: agendaEvents, actor: users.firstName, actorLast: users.lastName }).from(agendaEvents).leftJoin(users, eq(users.id, agendaEvents.actorId))
    .where(eq(agendaEvents.threadId, threadId)).orderBy(desc(agendaEvents.id)).limit(100) : [];
  const [session] = d?.sessionId ? await db.select({ id: agendaSessions.id, slots: agendaSessions.slots, location: agendaSessions.location, status: agendaSessions.status, capacity: agendaSessions.capacity, title: trainings.title })
    .from(agendaSessions).innerJoin(trainings, eq(trainings.id, agendaSessions.trainingId)).where(eq(agendaSessions.id, d.sessionId)) : [];
  const docs = t.clientId && perms.legacy ? await db.select({ id: documents.id, name: documents.originalName, type: documents.mimeType, createdAt: documents.createdAt }).from(documents).where(eq(documents.userId, t.clientId)).limit(20) : [];
  const alerts = await db.select().from(planningAlerts).where(and(eq(planningAlerts.threadId, threadId), isNull(planningAlerts.resolvedAt)));
  const proposal = d?.proposal as (Slot & { spaceId?: number }) | null | undefined;
  const deadlines = d && proposal ? await activeDeadlines(db, threadId, d.status === "confirmed") : null;
  const retroEntry = Boolean((d?.form as { retro?: unknown } | null)?.retro);
  const rules = d?.kind === "rental" && d.current && d.spaceId && ["received", "review"].includes(d.status) ? await slotRules(db, d.spaceId, d.current, retroEntry ? (perms.retroManage ? "any" : true) : false) : null;
  // Créneau antérieur à la date actuelle : régularisation proposée aux seules personnes habilitées (contrôlée de nouveau par le serveur).
  const settings = await readSettings();
  const pastSlot = d?.kind === "rental" && d.current ? Date.parse(d.current.start) <= Date.now() : false;
  const retro = d?.kind === "rental" && pastSlot && !["refused"].includes(d.status) ? {
    past: true, enabled: settings.retroManagement, allowed: perms.retroManage, ended: Date.parse(d.current!.end) <= Date.now(),
    actions: perms.retroManage ? (["received", "review", "proposed"].includes(d.status) ? ["confirm", "close"]
      : d.status === "confirmed" ? ["complete", "move", "forfait", "cancel"] : d.status === "completed" ? ["move", "forfait"] : []) : [],
    reason: !settings.retroManagement ? "La gestion rétroactive des réservations n’est pas activée par la direction."
      : !perms.retroManage ? "Réservé à la direction et aux responsables planning habilités par la direction." : null,
    canOverrideConflict: perms.role === "direction",
  } : null;
  // Forfait : réservation rattachée (consommation) et forfaits du client proposables à la confirmation (planning, direction).
  const isLead = perms.role === "direction" || perms.role === "planning";
  const [use] = d?.kind === "rental" ? await db.select().from(creditUses).where(eq(creditUses.threadId, threadId)) : [];
  const forfait = d?.kind === "rental" && isLead ? {
    use: use ? { bookingId: use.bookingId, minutes: use.minutes, status: use.status, startsAt: use.startsAt.toISOString(), balance: await forfaitBalance(db, use.bookingId) } : null,
    options: ["received", "review", "proposed"].includes(d.status) || (pastSlot && ["confirmed", "completed"].includes(d.status) && !use) ? await clientForfaits(db, t.clientId) : [],
  } : use ? { use: { minutes: use.minutes, status: use.status }, options: [] } : null;
  const dossier = d ? {
    kind: d.kind, status: d.status, snapshot: d.snapshot, proposalQuote: d.proposalQuote, current: d.current, proposal: proposal ?? null,
    spaceId: d.spaceId, form: d.form, funding: d.funding, fundingStatus: d.fundingStatus, validatedPrice: d.validatedPrice, validatedReason: d.validatedReason,
    trainingId: d.trainingId, sessionId: d.sessionId, session: session ?? null, version: versionOf(d), rules, forfait, retro, completedAt: d.completedAt?.toISOString() ?? null,
    proposalDeadlines: deadlines ? { issuedAt: deadlines.issuedAt.toISOString(), remindAt: deadlines.remindAt.toISOString(), expiresAt: deadlines.expiresAt.toISOString() } : null,
    events: events.map(({ e, actor: first, actorLast }) => ({ id: e.id, field: e.field, from: e.from, to: e.to, reason: e.reason, data: e.data, at: e.at.toISOString(),
      actor: first ? `${first} ${actorLast?.[0] ?? ""}.`.trim() : null })),
  } : null;
  const visible = dossier && !perms.amounts ? withoutAmounts(dossier) : dossier;
  const confirmed = d?.status === "confirmed";
  const open = d ? !closedStates.includes(d.status) : !["resolved", "archived"].includes(t.status);
  const deny = (ok: boolean, why: string) => ok ? { allowed: true } : { allowed: false, reason: why };
  const leadOnly = "Réservé au responsable planning et à la direction.";
  const actions = {
    take: deny(perms.take && t.assigneeId == null, t.assigneeId != null ? "Déjà attribuée." : "Non disponible pour votre rôle."),
    confirm: d && ["received", "review"].includes(d.status) && (d.kind !== "interest")
      ? deny(perms.confirm !== "never", "Votre rôle propose ; la confirmation relève du responsable planning (décision D5 non activée).") : undefined,
    propose: d?.kind === "rental" && ["received", "review", "proposed"].includes(d.status) ? deny(perms.propose, leadOnly) : undefined,
    refuse: d && ["received", "review", "incomplete", "waitlist", "proposed"].includes(d.status) ? deny(perms.refuse, leadOnly) : undefined,
    move: d?.kind === "rental" && confirmed ? deny(perms.moveNow || perms.proposeMove, leadOnly) : undefined,
    moveNow: d?.kind === "rental" && confirmed ? deny(perms.moveNow, "Déplacer maintenant : " + leadOnly.toLowerCase() + " L’accueil peut proposer un déplacement.") : undefined,
    cancel: d && confirmed ? deny(perms.cancelConfirmed, "Annuler une réservation confirmée : " + leadOnly.toLowerCase()) : undefined,
    convert: !d && open ? deny(perms.convert, leadOnly) : undefined,
    attach: d?.kind === "interest" && open ? deny(perms.attach, leadOnly) : undefined,
  };
  return {
    permissions: perms, actions,
    thread: { id: t.id, reference: t.reference, kind: t.kind, category: t.category, status: t.status, subject: t.subject, name: t.name, email: t.email, phone: t.phone,
      assigneeId: t.assigneeId, assignee: assignee ? `${assignee.firstName} ${assignee.lastName}` : null, createdAt: t.createdAt.toISOString(),
      clientLinked: t.clientId != null, contextLabel: t.contextLabel, spaceName: row.space ? shortSpaceName(row.space) : row.space },
    dossier: visible, documents: docs.map(doc => ({ ...doc, createdAt: doc.createdAt.toISOString() })),
    alerts: alerts.map(a => ({ id: a.id, kind: a.kind, message: a.message, at: a.createdAt.toISOString() })),
  };
}

// ——— Recherche commune, historique en lecture seule (D9) ———

export async function search(actor: Actor, q: string) {
  const perms = await permissionsFor(actor);
  const needle = q.toLowerCase();
  const like = (col: Parameters<typeof sql>[1]) => sql`strpos(lower(${col}), ${needle}) > 0`;
  const threads = await requestRows(actor, perms, or(like(supportThreads.name), like(supportThreads.email), like(supportThreads.subject), like(supportThreads.reference)), 20);
  if (!perms.legacy) return { threads, legacyMessages: [], legacyBookings: [] };
  const legacyMessages = await db.select({ id: contactMessages.id, name: contactMessages.name, subject: contactMessages.subject, createdAt: contactMessages.createdAt,
    excerpt: sql<string>`left(${contactMessages.message}, 160)` }).from(contactMessages)
    .where(or(like(contactMessages.name), like(contactMessages.email), like(contactMessages.subject), like(contactMessages.message))).orderBy(desc(contactMessages.createdAt)).limit(20);
  const legacyBookings = await db.select({ id: bookings.id, date: bookings.date, start: bookings.startTime, end: bookings.endTime, status: bookings.status, type: bookings.bookingType,
    space: spaces.name, firstName: users.firstName, lastName: users.lastName }).from(bookings).leftJoin(users, eq(users.id, bookings.userId)).leftJoin(spaces, eq(spaces.id, bookings.spaceId))
    .where(or(like(users.firstName), like(users.lastName), like(users.email), sql`${bookings.id}::text = ${q.replace(/\D/g, "") || "-"}`)).orderBy(desc(bookings.createdAt)).limit(20);
  return {
    threads,
    legacyMessages: legacyMessages.map(m => ({ ...m, name: displayName(m.name, perms.fullNames), createdAt: m.createdAt.toISOString(), provenance: "Ancien message (avant mai 2026)" })),
    legacyBookings: legacyBookings.map(b => ({ id: b.id, date: b.date?.toISOString().slice(0, 10) ?? null, start: b.start, end: b.end, status: b.status, type: b.type, space: b.space ? shortSpaceName(b.space) : b.space,
      name: displayName(`${b.firstName ?? ""} ${b.lastName ?? ""}`.trim() || "Client", perms.fullNames), provenance: "Ancienne réservation" })),
  };
}

// ——— Réservations : nouvelles confirmées puis historique ———

export async function reservations(actor: Actor, filter: "upcoming" | "past" | "cancelled" | "completed" | "unpaid") {
  const perms = await boardActor(actor);
  const now = new Date().toISOString();
  if (filter === "unpaid" && !perms.amounts) throw new SupportError(403, "Les règlements sont visibles par le responsable planning et la direction.");
  const ended = sql`(${agendaDossiers.current}->>'end')::timestamptz <= ${now}::timestamptz`;
  const rows = await db.select({ d: agendaDossiers, t: supportThreads, space: spaces.name }).from(agendaDossiers)
    .innerJoin(supportThreads, eq(supportThreads.id, agendaDossiers.threadId)).leftJoin(spaces, eq(spaces.id, agendaDossiers.spaceId))
    .where(and(eq(agendaDossiers.kind, "rental"), filter === "cancelled" ? eq(agendaDossiers.status, "cancelled") : filter === "completed" ? eq(agendaDossiers.status, "completed") : inArray(agendaDossiers.status, ["confirmed", "completed"]),
      filter === "upcoming" ? sql`(${agendaDossiers.current}->>'end')::timestamptz > ${now}::timestamptz` : filter === "past" || filter === "unpaid" ? ended : undefined))
    .orderBy(filter === "upcoming" ? sql`${agendaDossiers.current}->>'start' asc` : sql`${agendaDossiers.current}->>'start' desc`).limit(filter === "unpaid" ? 300 : 100);
  const out = [];
  for (const { d, t, space } of rows) {
    // Réservations passées non réglées : état de règlement réel (jamais déduit de la seule confirmation).
    const s = filter === "unpaid" || (perms.amounts && (filter === "past" || filter === "completed")) ? await settlementState(db, t.id) : null;
    if (filter === "unpaid" && !(s && ["unpaid", "partial", "failed", "expired", "verify"].includes(s.state))) continue;
    out.push({ threadId: t.id, reference: t.reference, name: displayName(t.name, perms.fullNames), space: space ? shortSpaceName(space) : space, slot: d.current, status: d.status,
      proposal: d.proposal, price: perms.amounts ? d.validatedPrice : null, retro: Boolean((d.form as { retro?: unknown } | null)?.retro),
      settlement: perms.amounts && s && s.state !== "not_applicable" ? { state: s.state, label: s.label, remainingCents: s.remainingCents } : null });
    if (out.length >= 100) break;
  }
  return out;
}

export async function sessionImpact(actor: Actor, sessionId: string) {
  const perms = await boardActor(actor);
  const rows = await db.select({ threadId: agendaDossiers.threadId, status: agendaDossiers.status, name: supportThreads.name, reference: supportThreads.reference })
    .from(agendaDossiers).innerJoin(supportThreads, eq(supportThreads.id, agendaDossiers.threadId))
    .where(and(eq(agendaDossiers.sessionId, sessionId), inArray(agendaDossiers.status, ["received", "review", "incomplete", "waitlist", "confirmed"])));
  return { count: rows.length, confirmed: rows.filter(r => r.status === "confirmed").length,
    people: rows.map(r => ({ ...r, name: displayName(r.name, perms.fullNames) })),
    message: "Chaque inscrit actif recevra une seule notification « Votre demande a changé de statut » pour cette décision." };
}
