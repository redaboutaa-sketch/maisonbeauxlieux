import { randomUUID } from "node:crypto";
import { and, asc, count, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { agendaDossiers, agendaEvents, agendaOccupations, agendaSessions, siteContent, supportThreads, trainings } from "@shared/schema";
import { contentValue } from "@shared/seo";
import { formatParis, margins, parisLocal, scheduleGapLabels, scheduleGaps, type AgendaQuote, type PublicSession, type sessionInput, type Slot, type trainingQuoteInput } from "@shared/agenda";
import { trainingPriceOptions } from "@shared/training-pricing";
import { db } from "../db";
import { digest, notifyClient, queueSupportMail, SupportError, type Tx } from "../support/service";
import { checkConflict, checkSchedule, lockRooms, roomConfiguration, slotsOverlap, validLocal, validSlot, type Executor } from "./rooms";

export type Session = typeof agendaSessions.$inferSelect;
type TrainingSelection = z.infer<typeof trainingQuoteInput>;
export const normalizedPrice = (value: string | null) => value == null ? null : `${value.split(".")[0]}.${(value.split(".")[1] || "").padEnd(2, "0")}`;
export function quoteWithFingerprint(quote: Omit<AgendaQuote, "fingerprint">, identity: unknown): AgendaQuote {
  return { ...quote, fingerprint: digest(JSON.stringify([identity, quote])) };
}
export function snapshot(quote: AgendaQuote) {
  const { fingerprint: _fingerprint, ...data } = quote;
  return data;
}

export async function confirmedSeats(tx: Executor, id: string) {
  const [row] = await tx.select({ seats: count() }).from(agendaDossiers)
    .where(and(eq(agendaDossiers.sessionId, id), inArray(agendaDossiers.status, ["confirmed", "completed"])));
  return row.seats;
}

function availability(session: Session, seats: number): PublicSession["availability"] {
  if (session.status === "cancelled") return "cancelled";
  if (session.status !== "published" || session.firstAt.getTime() <= Date.now() || (session.deadline && session.deadline.getTime() <= Date.now())) return "closed";
  return seats > 0 ? "open" : "waitlist";
}

export async function publicSessions(filters: { slug?: string; id?: number; from?: Date; to?: Date; availability?: string } = {}) {
  const confirmed = db.select({ sessionId: agendaDossiers.sessionId, seats: count().as("seat_count") }).from(agendaDossiers)
    .where(inArray(agendaDossiers.status, ["confirmed", "completed"])).groupBy(agendaDossiers.sessionId).as("confirmed");
  const rows = await db.select({ session: agendaSessions, title: trainings.title, slug: trainings.slug, duration: trainings.duration, used: confirmed.seats,
    trainingPrice: trainings.price, priceOptions: trainings.priceOptions })
    .from(agendaSessions).innerJoin(trainings, eq(trainings.id, agendaSessions.trainingId))
    .leftJoin(confirmed, eq(confirmed.sessionId, agendaSessions.id))
    .where(and(eq(trainings.isActive, true), inArray(agendaSessions.status, ["published", "cancelled"]),
      gt(agendaSessions.lastAt, filters.from ?? new Date()), filters.to ? lt(agendaSessions.firstAt, filters.to) : undefined,
      filters.id ? eq(trainings.id, filters.id) : undefined, filters.slug ? eq(trainings.slug, filters.slug) : undefined))
    .orderBy(asc(agendaSessions.firstAt)).limit(240);
  return rows.map(({ session: s, title, slug, duration, used, trainingPrice, priceOptions }): PublicSession => {
    const seats = Math.max(0, s.capacity - (used ?? 0));
    const state = availability(s, seats);
    const options = trainingPriceOptions({ price: trainingPrice, priceOptions });
    const variantPrice = s.variant ? options.find(o => o.label === s.variant)?.price ?? null : null;
    const lowest = options.map(o => o.price).sort((a, b) => Number(a) - Number(b))[0] ?? null;
    const days = Array.from(new Set(s.slots.map(slot => parisLocal(slot.start).slice(0, 10)))).sort();
    return { id: s.id, trainingId: s.trainingId, title, slug, duration, location: s.location, trainer: s.trainer,
      slots: s.slots, deadline: s.deadline?.toISOString() ?? null, variant: s.variant, availability: state, seats: state === "open" ? seats : 0,
      price: normalizedPrice(s.priceOverride ?? variantPrice ?? lowest), priceFrom: !s.priceOverride && !s.variant && options.length > 1, capacity: s.capacity,
      firstDay: days[0], lastDay: days[days.length - 1], days: days.length };
  }).filter(s => (!filters.availability || s.availability === filters.availability) &&
    ((!filters.from && !filters.to) || s.slots.some(slot =>
      (!filters.from || Date.parse(slot.end) > filters.from.getTime()) &&
      (!filters.to || Date.parse(slot.start) < filters.to.getTime()))));
}

export async function priceTraining(store: Executor, input: TrainingSelection, session?: Session): Promise<AgendaQuote> {
  const [training] = await store.select().from(trainings).where(and(eq(trainings.id, input.trainingId), eq(trainings.isActive, true)));
  if (!training) throw new SupportError(404, "Formation indisponible.");
  if (input.sessionId && !session) [session] = await store.select().from(agendaSessions).where(eq(agendaSessions.id, input.sessionId));
  const chosen = trainingPriceOptions(training).find(option => option.label === input.variant);
  if (!chosen) throw new SupportError(400, "Sélectionnez une variante du catalogue actuel.");
  if (input.sessionId && (!session || session.trainingId !== input.trainingId || (session.variant && session.variant !== input.variant))) {
    throw new SupportError(400, "Cette session ne correspond pas à la formation ou à sa variante.");
  }
  const used = session ? await confirmedSeats(store, session.id) : 0;
  const state = session ? availability(session, session.capacity - used) : "interest";
  if (state === "closed" || state === "cancelled") throw new SupportError(409, "Cette session n’accepte plus de demandes.");
  // Décision du 13/12/2026 : session complète = aucune nouvelle demande (pas de liste d'attente).
  if (state === "waitlist") throw new SupportError(409, "Cette session est complète : choisissez une autre date.");
  return quoteWithFingerprint({
    price: normalizedPrice(session?.priceOverride ?? chosen.price), currency: "EUR", availability: state,
    title: training.title, duration: training.duration, dateSlots: session?.slots ?? [], variant: chosen.label,
    location: session?.location || contentValue({ content: await store.select({
      section: siteContent.section, key: siteContent.key, value: siteContent.value,
    }).from(siteContent).where(and(eq(siteContent.section, "contact"), eq(siteContent.key, "address"))) },
    "contact", "address", "21 Bis Rue de Faches, 59175 Vendeville"),
  }, [input.trainingId, input.sessionId]);
}

export async function notifyAgendaClient(tx: Tx, threadId: string, key: string) {
  const [thread] = await tx.select().from(supportThreads).where(eq(supportThreads.id, threadId));
  if (!thread) return;
  await notifyClient(tx, thread, "status", `agenda:${key}`);
  // Saisie rétroactive (suivi interne) : aucun e-mail au client ; la réservation reste visible dans Mon compte.
  const [dossier] = await tx.select({ form: agendaDossiers.form }).from(agendaDossiers).where(eq(agendaDossiers.threadId, threadId));
  if ((dossier?.form as { retro?: unknown } | undefined)?.retro) return;
  await queueSupportMail(tx, thread.id, "status", `agenda-mail:${key}`);
}

/** Compare les horaires par valeur : le jsonb relu trie les clés ({end, start}), une comparaison du texte JSON les croyait
 *  toujours modifiés et prévenait à tort les clients d'une session « modifiée » (incident du 14/12/2026). */
const sameSlots = (a: { start: string; end: string }[], b: { start: string; end: string }[]) =>
  a.length === b.length && a.every((s, i) => Date.parse(s.start) === Date.parse(b[i].start) && Date.parse(s.end) === Date.parse(b[i].end));

export async function saveSession(id: string | null, data: z.infer<typeof sessionInput>, actorId: number) {
  const slots = data.slots.map(slot => validSlot(slot)).sort((a, b) => a.start.localeCompare(b.start));
  if (slots.some((s, i) => i > 0 && slotsOverlap(slots[i - 1], s))) throw new SupportError(400, "Les créneaux d’une session ne doivent pas se chevaucher.");
  const firstAt = new Date(slots[0].start);
  const lastAt = new Date(slots[slots.length - 1].end);
  const deadline = data.deadline ? validLocal(data.deadline) : null;
  if (deadline && deadline > firstAt) throw new SupportError(400, "La clôture doit précéder ou coïncider avec le début.");
  if (data.priceOverride !== null && (!data.variant || !data.overrideReason || data.overrideReason.length < 4)) {
    throw new SupportError(400, "Une dérogation tarifaire requiert une variante et un motif.");
  }
  const now = new Date();
  return db.transaction(async tx => {
    const [training] = await tx.select().from(trainings).where(eq(trainings.id, data.trainingId));
    if (!training?.isActive || (data.variant && !trainingPriceOptions(training).some(option => option.label === data.variant))) {
      throw new SupportError(400, "Formation ou variante inactive.");
    }
    const [old] = id ? await tx.select().from(agendaSessions).where(eq(agendaSessions.id, id)).for("update") : [];
    if (id && !old) throw new SupportError(404, "Session introuvable.");
    if (!old && !["draft", "published"].includes(data.status)) throw new SupportError(400, "Créez une session en brouillon ou publiez-la.");
    if (old && ["cancelled", "completed"].includes(old.status)) throw new SupportError(409, "Cette session est clôturée.");
    const unchangedSchedule = Boolean(old && old.spaceId === data.spaceId && sameSlots(old.slots, slots));
    const confirmed = id ? await confirmedSeats(tx, id) : 0;
    if (confirmed > data.capacity) throw new SupportError(409, "La capacité ne peut pas passer sous le nombre d’inscriptions confirmées.");
    if (old && (old.trainingId !== data.trainingId || old.variant !== data.variant || (old.status === "published" && data.status === "draft"))) {
      const [existing] = await tx.select({ id: agendaDossiers.threadId }).from(agendaDossiers).where(eq(agendaDossiers.sessionId, old.id)).limit(1);
      if (existing || old.status === "published") throw new SupportError(409, "Une session publiée ou liée à une demande ne peut pas changer de formation, de variante ni repasser en brouillon.");
    }
    if (data.status === "published" && firstAt <= now && (!old || old.status === "draft" || !unchangedSchedule)) {
      throw new SupportError(400, "Publiez uniquement des créneaux futurs.");
    }
    if (data.status === "completed" && (old?.status !== "published" || lastAt > now || !unchangedSchedule)) {
      throw new SupportError(409, "Une session publiée peut être terminée après son dernier créneau, sans modifier son horaire.");
    }
    await lockRooms(tx, [old?.spaceId, data.spaceId]);
    const useRoom = data.spaceId ? await roomConfiguration(tx, data.spaceId) : null;
    if (useRoom && !useRoom.room.isActive && data.status === "published") throw new SupportError(400, "Salle inactive.");
    const replaceSlots = data.status === "published" && (!unchangedSchedule || old?.status !== "published");
    // Capacité totale de la salle : intervenant·e·s (formateur·rice, assistant·e·s) + apprenant·e·s.
    const roomCapacity = useRoom?.policy?.capacity ?? null;
    const trainingSeats = useRoom?.policy?.trainingSeats ?? null;
    if (data.spaceId && trainingSeats != null && ["draft", "published"].includes(data.status)) {
      // Plafond dédié aux formations (intervenant·e·s non compté·e·s) ; la capacité des locations n'est pas concernée.
      if (data.staff == null) throw new SupportError(400, "Indiquez le nombre d’intervenant·e·s (formateur·rice et assistant·e·s).");
      if (data.capacity > trainingSeats) throw new SupportError(409, `Formations dans cette salle : ${trainingSeats} place(s) apprenant au plus.`);
    } else if (data.spaceId && roomCapacity != null && ["draft", "published"].includes(data.status)) {
      if (data.staff == null) throw new SupportError(400, "Indiquez le nombre d’intervenant·e·s (formateur·rice et assistant·e·s) : la capacité de la salle compte toutes les personnes présentes.");
      if (data.capacity + data.staff > roomCapacity) {
        throw new SupportError(409, `Capacité de la salle : ${roomCapacity} personnes au total. Avec ${data.staff} intervenant·e(s), ${Math.max(roomCapacity - data.staff, 0)} place(s) apprenant au plus.`);
      }
    }
    if (data.spaceId && replaceSlots) {
      const policy = useRoom?.policy ?? null;
      // Aucune dérogation par motif : une session respecte les règles de la salle comme une location (marges comprises),
      // chaque séance étant contrôlée jour par jour. Les durées de location (4 h / 8 h) ne s'appliquent pas aux formations.
      const gaps = scheduleGaps(policy).filter(g => g !== "rates");
      if (gaps.length) throw new SupportError(409, `Règles de la salle à compléter (${gaps.map(g => scheduleGapLabels[g]).join(", ")}) : la session ne peut pas y être placée.`);
      for (const slot of slots) {
        const open = checkSchedule(policy, slot, now);
        if (open === "appointment") throw new SupportError(409, "Jour sur rendez-vous : une session de formation n’y est pas placée automatiquement.");
        if (open !== "available") throw new SupportError(409, `Séance du ${formatParis(slot.start, "date")} hors des plages d’ouverture (préparation et nettoyage compris).`);
        await checkConflict(tx, data.spaceId, slot, policy, { sessionId: id ?? undefined });
      }
      if (slots.some((slot, i) => i > 0 && slotsOverlap(slots[i - 1], slot, margins(policy), margins(policy)))) {
        throw new SupportError(409, "Les marges de deux créneaux de cette session se chevauchent.");
      }
    }
    const sessionId = id ?? randomUUID();
    const values = { ...data, slots, firstAt, lastAt, deadline, trainer: data.trainer || null, overrideReason: data.overrideReason || null,
      staff: data.staff ?? null, scheduleReason: old?.scheduleReason ?? null, updatedAt: now };
    if (old) await tx.update(agendaSessions).set(values).where(eq(agendaSessions.id, sessionId));
    else await tx.insert(agendaSessions).values({ ...values, id: sessionId });
    if (replaceSlots || data.status === "cancelled" || data.status === "draft") {
      await tx.update(agendaOccupations).set({ releasedAt: now }).where(and(eq(agendaOccupations.sessionId, sessionId), isNull(agendaOccupations.releasedAt)));
    }
    if (replaceSlots && data.spaceId) {
      const spaceId = data.spaceId;
      await tx.insert(agendaOccupations).values(slots.map(s => ({
        id: randomUUID(), sessionId, spaceId, type: "training" as const, startsAt: new Date(s.start), endsAt: new Date(s.end),
        before: useRoom?.policy?.before ?? 0, after: useRoom?.policy?.after ?? 0,
      })));
    }
    const [event] = await tx.insert(agendaEvents).values({ sessionId, actorId, field: "session", from: old?.status, to: data.status,
      reason: data.overrideReason, data: { slots, previousSlots: old?.slots ?? null, room: data.spaceId, capacity: data.capacity, staff: data.staff ?? null, location: data.location },
    }).returning();
    if (old?.status === "published" && (data.status === "cancelled" || !unchangedSchedule || data.location !== old.location)) {
      const dossiers = await tx.select().from(agendaDossiers).where(and(eq(agendaDossiers.sessionId, sessionId),
        inArray(agendaDossiers.status, ["received", "review", "incomplete", "waitlist", "confirmed"])));
      for (const dossier of dossiers) {
        if (data.status === "cancelled") {
          await tx.update(agendaDossiers).set({ status: "cancelled", updatedAt: now }).where(eq(agendaDossiers.threadId, dossier.threadId));
          await tx.insert(agendaEvents).values({ threadId: dossier.threadId, sessionId, actorId, field: "status", from: dossier.status, to: "cancelled", reason: "Session annulée" });
        }
        await notifyAgendaClient(tx, dossier.threadId, `session:${event.id}:${dossier.threadId}`);
      }
    }
    return { id: sessionId };
  });
}

export async function teamSessions() {
  const rows = await db.select({ session: agendaSessions, title: trainings.title,
    seats: sql<number>`(select count(*)::int from ${agendaDossiers} where ${agendaDossiers.sessionId} = ${agendaSessions.id} and ${agendaDossiers.status} in ('confirmed','completed'))`,
    pending: sql<number>`(select count(*)::int from ${agendaDossiers} where ${agendaDossiers.sessionId} = ${agendaSessions.id} and ${agendaDossiers.status} in ('received','review','incomplete','waitlist'))`,
    // Règlements : montants validés des inscriptions confirmées, encaissements en ligne et règlements hors ligne enregistrés.
    dueCents: sql<number>`(select coalesce(sum(round(coalesce(d.validated_price, (d.snapshot->>'price')::numeric) * 100)), 0)::int from agenda_dossiers d where d.session_id = ${agendaSessions.id} and d.status in ('confirmed','completed'))`,
    paidCents: sql<number>`((select coalesce(sum(o.amount_cents), 0) from payment_orders o join agenda_dossiers d on d.thread_id = o.thread_id where d.session_id = ${agendaSessions.id} and d.status in ('confirmed','completed') and o.payment = 'succeeded')
      + (select coalesce(sum(m.amount_cents), 0) from payment_settlements m join agenda_dossiers d on d.thread_id = m.thread_id where d.session_id = ${agendaSessions.id} and d.status in ('confirmed','completed') and m.kind = 'manual' and m.voided_at is null))::int` })
    .from(agendaSessions).innerJoin(trainings, eq(trainings.id, agendaSessions.trainingId))
    .orderBy(sql`${agendaSessions.firstAt} desc`).limit(250);
  return rows.map(r => ({ ...r.session, title: r.title, confirmed: r.seats, pending: r.pending, remaining: Math.max(r.session.capacity - r.seats, 0), dueCents: r.dueCents, paidCents: r.paidCents }));
}
