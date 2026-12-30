// « Devenir modèle » : créneaux, réservations et liste d'attente. Toute écriture verrouille d'abord le créneau :
// deux demandes simultanées ne peuvent pas prendre la même place.
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { and, asc, eq, gt, gte, inArray, isNotNull, lt, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { agendaSessions, modelesCreneaux as slots, modelesMails as mails, modelesPrestations as services, modelesReservations as bookings, trainings } from "@shared/schema";
import { formatParis, trainingGroupMax, type Slot } from "@shared/agenda";
import {
  activeStates, ANSWERS_DAYS, bookingStates, holdingStates, lastMinute, MODELES_KEY, offerDelay, readModelSettings,
  type ModelAppointment, type ModelQuestion, type PublicModeles,
} from "@shared/modeles";
import { trainingCategories, type TrainingCategory } from "@shared/training-categories";
import { db } from "../db";
import { storage } from "../storage";
import { limit, SupportError, type Actor, type Tx } from "../support/service";
import { validLocal } from "../agenda/rooms";

type SlotRow = typeof slots.$inferSelect;
type Booking = typeof bookings.$inferSelect;
type MailKind = typeof mails.$inferInsert["kind"];

const line = (max: number) => z.string().trim().max(max).refine(v => !/[\r\n]/.test(v), "Une seule ligne.");
const text = (max: number) => z.string().trim().max(max);
const amount = z.string().trim().regex(/^\d{1,5}(\.\d{1,2})?$/, "Tarif attendu : 25 ou 25.50.");
const uuid = z.string().uuid();
const person = {
  firstName: line(80).pipe(z.string().min(1, "Prénom requis.")), lastName: line(80).pipe(z.string().min(1, "Nom requis.")),
  email: z.string().trim().toLowerCase().email("Adresse e-mail invalide.").max(254),
  phone: z.string().trim().max(35).refine(v => v.replace(/\D/g, "").length >= 8 && /^[\d+().\s-]+$/.test(v), "Numéro de téléphone invalide."),
};
export const bookInput = z.object({
  slotId: uuid, ...person, price: amount, waitlist: z.boolean(), adult: z.literal(true, { errorMap: () => ({ message: "La prestation est réservée aux personnes majeures." }) }),
  consent: z.boolean(), answers: z.record(z.string().max(40), z.boolean()), note: text(600), website: z.string().max(200),
}).strict();
export const settingsInput = z.object({ published: z.boolean(), intro: text(600), practical: text(800),
  reminderHours: z.number().int().min(12, "Rappel : entre 12 et 168 heures avant.").max(168, "Rappel : entre 12 et 168 heures avant."),
  lastMinuteHours: z.number().int().min(1, "Dernière minute : entre 1 et 336 heures.").max(336, "Dernière minute : entre 1 et 336 heures.") }).strict();
export const serviceInput = z.object({
  title: line(120).pipe(z.string().min(3, "Nom de la prestation requis.")), technique: z.enum(Object.keys(trainingCategories) as [TrainingCategory, ...TrainingCategory[]]),
  trainingId: z.number().int().positive().nullable(), description: text(600), conditions: text(600),
  duration: z.number().int().min(10, "Durée : entre 10 et 480 minutes.").max(480, "Durée : entre 10 et 480 minutes."), price: amount, active: z.boolean(),
  questions: z.array(z.object({ id: z.string().regex(/^[a-z0-9-]{1,40}$/), label: line(200).pipe(z.string().min(3, "Question vide.")), check: z.boolean() }).strict()).max(20)
    .refine(q => new Set(q.map(x => x.id)).size === q.length, "Questions en double."),
}).strict();
export const slotInput = z.object({ serviceId: uuid, sessionId: uuid, start: z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/, "Date et heure requises."),
  capacity: z.number().int().min(1).max(trainingGroupMax, `Au plus ${trainingGroupMax} modèles à la fois : un par stagiaire.`), lastMinutePrice: amount.nullable() }).strict();
export const manualInput = z.object({ ...person }).strict();
export const actionInput = z.object({ action: z.enum(["confirm", "refuse", "cancel", "attended", "absent", "erase"]), message: line(300) }).strict();

export const modelSettings = async () => readModelSettings((await storage.getSiteContent()).find(i => i.section === MODELES_KEY.section && i.key === MODELES_KEY.key)?.value);

// ——— Lien personnel ———
const secret = () => { if (!process.env.SESSION_SECRET) throw new Error("SESSION_SECRET requis"); return process.env.SESSION_SECRET; };
export const bookingToken = (id: string) => createHmac("sha256", secret()).update(`modele:v1:${id}`).digest("base64url");
function checked(id: string, token: string) {
  const expected = Buffer.from(bookingToken(id)), given = Buffer.from(token);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) throw new SupportError(404, "Ce lien n’est pas valide. Utilisez le dernier e-mail reçu.");
}

// ——— Outils ———
const queue = (tx: Tx, bookingId: string, kind: MailKind, key: string) =>
  tx.insert(mails).values({ id: randomUUID(), bookingId, kind, eventKey: key }).onConflictDoNothing({ target: mails.eventKey });
async function lockSlot(tx: Tx, id: string) {
  const [slot] = await tx.select().from(slots).where(eq(slots.id, id)).for("update");
  if (!slot) throw new SupportError(404, "Ce rendez-vous n’existe plus.");
  return slot;
}
const held = async (tx: Tx | typeof db, slotId: string) => (await tx.select({ n: sql<number>`count(*)::int` }).from(bookings).where(and(eq(bookings.slotId, slotId), inArray(bookings.status, holdingStates))))[0].n;
export const withinSession = (slot: { startAt: Date; endAt: Date }, days: Slot[]) => days.some(d => Date.parse(d.start) <= slot.startAt.getTime() && Date.parse(d.end) >= slot.endAt.getTime());

/** Propose les places libres aux premières personnes en attente : elles doivent accepter, rien n'est confirmé à leur place. */
async function offerPlaces(tx: Tx, slot: SlotRow, now: Date) {
  if (slot.status !== "open" || slot.startAt.getTime() - now.getTime() < 3600_000) return;
  let free = slot.capacity - await held(tx, slot.id);
  if (free <= 0) return;
  const next = await tx.select().from(bookings).where(and(eq(bookings.slotId, slot.id), eq(bookings.status, "waitlist"))).orderBy(asc(bookings.createdAt), asc(bookings.id)).limit(free);
  for (const b of next) {
    await tx.update(bookings).set({ status: "offered", offeredUntil: new Date(Math.min(now.getTime() + offerDelay(slot.startAt, now), slot.startAt.getTime())), updatedAt: now }).where(eq(bookings.id, b.id));
    await queue(tx, b.id, "offer", `offer:${b.id}:${now.getTime()}`);
    free--;
  }
}
async function close(tx: Tx, slot: SlotRow, b: Booking, by: NonNullable<Booking["cancelledBy"]>, now: Date, extra: { reason?: string | null; handledBy?: number } = {}) {
  await tx.update(bookings).set({ status: "cancelled", cancelledBy: by, answers: null, offeredUntil: null, updatedAt: now, reason: extra.reason || null, ...(extra.handledBy && { handledBy: extra.handledBy }) }).where(eq(bookings.id, b.id));
  await queue(tx, b.id, "cancelled", `cancelled:${b.id}`);
  if (by !== "slot") await offerPlaces(tx, slot, now);
}

// ——— Site public ———
const listing = { slot: slots, service: services, sessionStatus: agendaSessions.status, days: agendaSessions.slots, location: agendaSessions.location, tSlug: trainings.slug, tTitle: trainings.title, tActive: trainings.isActive };
const joined = () => db.select(listing).from(slots).innerJoin(services, eq(services.id, slots.serviceId)).innerJoin(agendaSessions, eq(agendaSessions.id, slots.sessionId)).innerJoin(trainings, eq(trainings.id, agendaSessions.trainingId)).$dynamic();

export async function publicModeles(): Promise<PublicModeles | null> {
  const settings = await modelSettings();
  if (!settings.published) return null;
  const now = new Date();
  const rows = await joined().where(and(eq(slots.status, "open"), eq(services.active, true), eq(agendaSessions.status, "published"), gt(slots.startAt, now))).orderBy(asc(slots.startAt)).limit(300);
  const counts = rows.length ? await db.select({ id: bookings.slotId, n: sql<number>`count(*)::int` }).from(bookings)
    .where(and(inArray(bookings.slotId, rows.map(r => r.slot.id)), inArray(bookings.status, holdingStates))).groupBy(bookings.slotId) : [];
  return { intro: settings.intro, practical: settings.practical, slots: rows.filter(r => withinSession(r.slot, r.days)).map(({ slot, service: s, tSlug, tTitle, tActive }) => ({
    id: slot.id, startAt: slot.startAt.toISOString(), endAt: slot.endAt.toISOString(), title: s.title, technique: s.technique, description: s.description, conditions: s.conditions,
    duration: s.duration, price: s.price, lastMinutePrice: lastMinute(slot, s.price, settings.lastMinuteHours, now), places: Math.max(0, slot.capacity - (counts.find(c => c.id === slot.id)?.n ?? 0)),
    questions: s.questions, training: tActive ? { slug: tSlug, title: tTitle } : null })) };
}
/** Menu et pied de page : jamais d'erreur bloquante pour le site. */
export const modelesPublished = async () => { try { return (await modelSettings()).published; } catch { return false; } };

export async function book(input: z.infer<typeof bookInput>, ip: string) {
  const settings = await modelSettings();
  if (!settings.published) throw new SupportError(404, "Les réservations de modèles ne sont pas ouvertes.");
  if (input.website) throw new SupportError(400, "Demande refusée.");
  await limit(db, "modele-ip", ip, 10, 3600_000);
  await limit(db, "modele-email", input.email, 6, 24 * 3600_000);
  return db.transaction(async tx => {
    const now = new Date(), slot = await lockSlot(tx, input.slotId);
    const [service] = await tx.select().from(services).where(eq(services.id, slot.serviceId));
    const [session] = await tx.select().from(agendaSessions).where(eq(agendaSessions.id, slot.sessionId));
    if (slot.status !== "open" || !service.active || session.status !== "published" || slot.startAt <= now || !withinSession(slot, session.slots)) throw new SupportError(409, "Ce rendez-vous n’est plus proposé. Choisissez une autre date.");
    const price = lastMinute(slot, service.price, settings.lastMinuteHours, now) ?? service.price;
    if (Number(price) !== Number(input.price)) throw new SupportError(409, "Le tarif vient de changer. Actualisez la page avant de réserver.");
    const known = new Set(service.questions.map(q => q.id));
    if (service.questions.some(q => typeof input.answers[q.id] !== "boolean") || Object.keys(input.answers).some(k => !known.has(k))) throw new SupportError(400, "Répondez à toutes les questions.");
    if ((service.questions.length > 0 || input.note) && !input.consent) throw new SupportError(400, "Votre accord est nécessaire pour transmettre vos réponses à la formatrice.");
    const mine = await tx.select({ slotId: bookings.slotId }).from(bookings).innerJoin(slots, eq(slots.id, bookings.slotId))
      .where(and(eq(bookings.email, input.email), inArray(bookings.status, activeStates), gt(slots.startAt, now)));
    if (mine.some(m => m.slotId === slot.id)) throw new SupportError(409, "Une réservation existe déjà avec cette adresse pour ce rendez-vous. Le lien pour la gérer est dans l’e-mail reçu.");
    if (mine.length >= 3) throw new SupportError(409, "Vous avez déjà trois rendez-vous à venir. Contactez-nous pour en ajouter un.");
    const full = await held(tx, slot.id) >= slot.capacity;
    if (full && !input.waitlist) throw new SupportError(409, "La dernière place vient d’être prise. Vous pouvez rejoindre la liste d’attente.", { full: true });
    const yes = service.questions.filter(q => input.answers[q.id]), needsCheck = yes.some(q => q.check);
    const status = full ? "waitlist" as const : needsCheck ? "review" as const : "confirmed" as const, id = randomUUID();
    await tx.insert(bookings).values({ id, slotId: slot.id, status, firstName: input.firstName, lastName: input.lastName, email: input.email, phone: input.phone, price, needsCheck,
      answers: service.questions.length || input.note ? { yes: yes.map(({ id: q, label }) => ({ id: q, label })), note: input.note } : null, consentAt: input.consent ? now : null });
    await queue(tx, id, status, `${status}:${id}`);
    if (status === "review") await queue(tx, id, "team", `team:${id}`);
    return { status, id, token: bookingToken(id) };
  });
}

async function owned(tx: Tx, id: string, token: string) {
  checked(id, token);
  const [found] = await tx.select({ slotId: bookings.slotId }).from(bookings).where(eq(bookings.id, id));
  if (!found) throw new SupportError(404, "Rendez-vous introuvable.");
  const slot = await lockSlot(tx, found.slotId);
  const [booking] = await tx.select().from(bookings).where(eq(bookings.id, id)).for("update");
  if (booking.slotId !== slot.id) throw new SupportError(409, "Ce rendez-vous vient d’être déplacé. Actualisez la page.");
  return { slot, booking };
}
export async function appointment(id: string, token: string): Promise<ModelAppointment> {
  checked(id, token);
  const [row] = await db.select({ b: bookings, slot: slots, s: services, location: agendaSessions.location }).from(bookings).innerJoin(slots, eq(slots.id, bookings.slotId))
    .innerJoin(services, eq(services.id, slots.serviceId)).innerJoin(agendaSessions, eq(agendaSessions.id, slots.sessionId)).where(eq(bookings.id, id));
  if (!row) throw new SupportError(404, "Rendez-vous introuvable.");
  const ahead = row.b.status === "waitlist" ? (await db.select({ n: sql<number>`count(*)::int` }).from(bookings).where(and(eq(bookings.slotId, row.slot.id), eq(bookings.status, "waitlist"), lt(bookings.createdAt, row.b.createdAt))))[0].n + 1 : null;
  return { status: row.b.status, firstName: row.b.firstName, title: row.s.title, startAt: row.slot.startAt.toISOString(), endAt: row.slot.endAt.toISOString(), location: row.location, price: row.b.price,
    practical: (await modelSettings()).practical, conditions: row.s.conditions, offeredUntil: row.b.offeredUntil?.toISOString() ?? null, position: ahead, past: row.slot.startAt <= new Date(), reason: row.b.reason };
}
export async function clientCancel(id: string, token: string) {
  await db.transaction(async tx => {
    const now = new Date(), { slot, booking } = await owned(tx, id, token);
    if (!activeStates.includes(booking.status)) return; // déjà annulé : même résultat
    if (slot.startAt <= now) throw new SupportError(409, "Ce rendez-vous est passé.");
    await close(tx, slot, booking, "client", now);
  });
  return appointment(id, token);
}
export async function clientAccept(id: string, token: string) {
  await db.transaction(async tx => {
    const now = new Date(), { slot, booking } = await owned(tx, id, token);
    if (["confirmed", "review"].includes(booking.status)) return;
    if (booking.status !== "offered" || slot.status !== "open" || slot.startAt <= now || !booking.offeredUntil || booking.offeredUntil <= now) throw new SupportError(409, "Cette place n’est plus réservée pour vous : le délai est dépassé.");
    const status = booking.needsCheck ? "review" as const : "confirmed" as const;
    await tx.update(bookings).set({ status, offeredUntil: null, updatedAt: now }).where(eq(bookings.id, id));
    await queue(tx, id, status, `${status}:${id}`);
    if (status === "review") await queue(tx, id, "team", `team:${id}`);
  });
  return appointment(id, token);
}

// ——— Équipe ———
export async function teamModeles() {
  const now = Date.now(), since = new Date(now - 60 * 864e5);
  const [settings, serviceRows, slotRows, sessions] = await Promise.all([modelSettings(), db.select().from(services).orderBy(asc(services.title)),
    joined().where(gte(slots.startAt, since)).orderBy(asc(slots.startAt)),
    db.select({ id: agendaSessions.id, trainingId: agendaSessions.trainingId, title: trainings.title, slug: trainings.slug, slots: agendaSessions.slots, status: agendaSessions.status, capacity: agendaSessions.capacity,
      trainees: sql<number>`(select count(*)::int from agenda_dossiers d where d.session_id = ${agendaSessions.id} and d.status in ('confirmed', 'completed'))` })
      .from(agendaSessions).innerJoin(trainings, eq(trainings.id, agendaSessions.trainingId)).where(and(eq(agendaSessions.status, "published"), gt(agendaSessions.lastAt, new Date()))).orderBy(asc(agendaSessions.firstAt))]);
  const ids = slotRows.map(r => r.slot.id);
  const people = ids.length ? await db.select().from(bookings).where(inArray(bookings.slotId, ids)).orderBy(asc(bookings.createdAt)) : [];
  const failed = people.length ? await db.select({ id: mails.bookingId, status: mails.status, kind: mails.kind }).from(mails).where(and(inArray(mails.bookingId, people.map(p => p.id)), inArray(mails.status, ["failed", "uncertain"]))) : [];
  return { settings, services: serviceRows, sessions, slots: slotRows.map(({ slot, service, sessionStatus, days, tTitle }) => ({
    id: slot.id, serviceId: slot.serviceId, sessionId: slot.sessionId, title: service.title, technique: service.technique, price: service.price, startAt: slot.startAt.toISOString(), endAt: slot.endAt.toISOString(),
    capacity: slot.capacity, lastMinutePrice: slot.lastMinutePrice, status: slot.status, session: tTitle, serviceActive: service.active,
    /** Session annulée ou déplacée après coup : le créneau est retiré du site, l'équipe doit prévenir les modèles. */
    problem: slot.status !== "open" || slot.startAt.getTime() < now ? null : sessionStatus === "cancelled" ? "La session de formation est annulée." : !["published", "completed"].includes(sessionStatus) ? "La session de formation n’est plus publiée." : !withinSession(slot, days) ? "La session de formation a changé de date ou d’horaire." : null,
    bookings: people.filter(p => p.slotId === slot.id).map(p => ({ id: p.id, status: p.status, firstName: p.firstName, lastName: p.lastName, email: p.email, phone: p.phone, price: p.price, answers: p.answers, needsCheck: p.needsCheck, source: p.source,
      cancelledBy: p.cancelledBy, reason: p.reason, offeredUntil: p.offeredUntil?.toISOString() ?? null, createdAt: p.createdAt.toISOString(), mailProblem: failed.some(f => f.id === p.id && f.kind !== "team") })) })) };
}
export type TeamModeles = Awaited<ReturnType<typeof teamModeles>>;

export async function saveSettings(input: z.infer<typeof settingsInput>) {
  if (input.published && !(await db.select({ id: services.id }).from(services).where(eq(services.active, true)).limit(1)).length) throw new SupportError(400, "Avant de publier la page, ouvrez au moins une prestation.");
  await storage.upsertSiteContent(MODELES_KEY.section, MODELES_KEY.key, JSON.stringify(input), "Devenir modèle : réglages");
  return input;
}
export async function saveService(actor: Actor, input: z.infer<typeof serviceInput>, id?: string) {
  if (input.trainingId && !(await storage.getTrainingById(input.trainingId))) throw new SupportError(400, "Formation introuvable.");
  if (input.active && !input.questions.length) throw new SupportError(400, "Avant d’ouvrir la prestation, ajoutez au moins une question au questionnaire.");
  const values = { ...input, questions: input.questions as ModelQuestion[], updatedBy: actor.id, updatedAt: new Date() };
  if (!id) return (await db.insert(services).values({ id: randomUUID(), ...values }).returning())[0];
  return db.transaction(async tx => {
    const [before] = await tx.select().from(services).where(eq(services.id, id)).for("update");
    if (!before) throw new SupportError(404, "Prestation introuvable.");
    if (before.duration !== input.duration) {
      const [upcoming] = await tx.select({ id: slots.id }).from(slots).where(and(eq(slots.serviceId, id), eq(slots.status, "open"), gt(slots.startAt, new Date()))).limit(1);
      if (upcoming) throw new SupportError(409, "Des rendez-vous à venir utilisent cette durée. Créez une nouvelle prestation, ou annulez-les d’abord.");
    }
    return (await tx.update(services).set(values).where(eq(services.id, id)).returning())[0];
  });
}
async function place(tx: Tx, input: z.infer<typeof slotInput>, except?: string) {
  const [service] = await tx.select().from(services).where(eq(services.id, input.serviceId));
  // Verrou de la session : deux créneaux créés en même temps ne dépassent pas le nombre de stagiaires.
  const [session] = await tx.select().from(agendaSessions).where(eq(agendaSessions.id, input.sessionId)).for("update");
  if (!service || !session) throw new SupportError(404, "Prestation ou session introuvable.");
  if (session.status !== "published") throw new SupportError(409, "Choisissez une session de formation publiée.");
  if (service.trainingId && service.trainingId !== session.trainingId) throw new SupportError(400, "Cette prestation correspond à une autre formation.");
  const startAt = validLocal(input.start), endAt = new Date(startAt.getTime() + service.duration * 60_000);
  if (startAt <= new Date()) throw new SupportError(400, "Choisissez une heure à venir.");
  if (!withinSession({ startAt, endAt }, session.slots)) throw new SupportError(400, `Le rendez-vous doit tenir dans la session : ${session.slots.map(d => `${formatParis(d.start)} – ${formatParis(d.end, "time")}`).join(", ")}.`);
  if (input.lastMinutePrice != null && Number(input.lastMinutePrice) >= Number(service.price)) throw new SupportError(400, "Le tarif de dernière minute doit être inférieur au tarif modèle.");
  const same = await tx.select().from(slots).where(and(eq(slots.sessionId, session.id), eq(slots.status, "open"), lt(slots.startAt, endAt), gt(slots.endAt, startAt), except ? ne(slots.id, except) : undefined));
  // Pic de modèles présents en même temps : évalué au début de chaque rendez-vous qui se chevauche.
  const peak = Math.max(...[startAt, ...same.map(s => s.startAt)].map(t => (t >= startAt && t < endAt ? input.capacity : 0) + same.filter(s => s.startAt <= t && s.endAt > t).reduce((n, s) => n + s.capacity, 0)));
  if (peak > trainingGroupMax) throw new SupportError(409, `Trop de modèles en même temps dans cette session : ${trainingGroupMax} au maximum, un par stagiaire.`);
  return { startAt, endAt };
}
export async function createSlot(actor: Actor, input: z.infer<typeof slotInput>) {
  return db.transaction(async tx => (await tx.insert(slots).values({ id: randomUUID(), serviceId: input.serviceId, sessionId: input.sessionId, capacity: input.capacity, lastMinutePrice: input.lastMinutePrice, ...await place(tx, input), createdBy: actor.id }).returning())[0]);
}
export async function updateSlot(id: string, input: z.infer<typeof slotInput>) {
  return db.transaction(async tx => {
    const now = new Date(), slot = await lockSlot(tx, id);
    if (slot.status !== "open" || slot.startAt <= now) throw new SupportError(409, "Ce rendez-vous est annulé ou passé.");
    const active = await tx.select().from(bookings).where(and(eq(bookings.slotId, id), inArray(bookings.status, activeStates)));
    if (active.length && input.serviceId !== slot.serviceId) throw new SupportError(409, "Des modèles sont inscrits : la prestation ne peut plus changer.");
    if (input.capacity < await held(tx, id)) throw new SupportError(409, "Il y a déjà plus de modèles inscrits que ce nombre de places.");
    const dates = await place(tx, input, id);
    const [updated] = await tx.update(slots).set({ serviceId: input.serviceId, sessionId: input.sessionId, capacity: input.capacity, lastMinutePrice: input.lastMinutePrice, ...dates }).where(eq(slots.id, id)).returning();
    if (dates.startAt.getTime() !== slot.startAt.getTime()) for (const b of active) await queue(tx, b.id, "moved", `moved:${b.id}:${now.getTime()}`);
    await offerPlaces(tx, updated, now);
    return updated;
  });
}
export async function cancelSlot(actor: Actor, id: string, message: string) {
  return db.transaction(async tx => {
    const now = new Date(), slot = await lockSlot(tx, id);
    if (slot.status !== "open" || slot.startAt <= now) throw new SupportError(409, "Ce rendez-vous est déjà annulé ou passé.");
    await tx.update(slots).set({ status: "cancelled" }).where(eq(slots.id, id));
    const active = await tx.select().from(bookings).where(and(eq(bookings.slotId, id), inArray(bookings.status, activeStates)));
    for (const b of active) await close(tx, slot, b, "slot", now, { reason: message, handledBy: actor.id });
    return { informed: active.length };
  });
}
/** Modèle ajouté par l'équipe (téléphone, accueil) : le questionnaire se fait de vive voix, rien n'est enregistré à sa place. */
export async function addBooking(actor: Actor, slotId: string, input: z.infer<typeof manualInput>) {
  const { lastMinuteHours } = await modelSettings();
  return db.transaction(async tx => {
    const now = new Date(), slot = await lockSlot(tx, slotId);
    if (slot.status !== "open" || slot.startAt <= now) throw new SupportError(409, "Ce rendez-vous est annulé ou passé.");
    const [service] = await tx.select().from(services).where(eq(services.id, slot.serviceId));
    const [same] = await tx.select({ id: bookings.id }).from(bookings).where(and(eq(bookings.slotId, slotId), eq(bookings.email, input.email), inArray(bookings.status, activeStates)));
    if (same) throw new SupportError(409, "Cette adresse est déjà inscrite à ce rendez-vous.");
    const status = await held(tx, slotId) >= slot.capacity ? "waitlist" as const : "confirmed" as const, id = randomUUID();
    await tx.insert(bookings).values({ id, slotId, status, ...input, price: lastMinute(slot, service.price, lastMinuteHours, now) ?? service.price, source: "team", handledBy: actor.id });
    await queue(tx, id, status, `${status}:${id}`);
    return { status };
  });
}
export async function bookingAction(actor: Actor, id: string, { action, message }: z.infer<typeof actionInput>) {
  return db.transaction(async tx => {
    const [found] = await tx.select({ slotId: bookings.slotId }).from(bookings).where(eq(bookings.id, id));
    if (!found) throw new SupportError(404, "Réservation introuvable.");
    const now = new Date(), slot = await lockSlot(tx, found.slotId);
    const [b] = await tx.select().from(bookings).where(eq(bookings.id, id)).for("update");
    const refuse = () => { throw new SupportError(409, `Action impossible : réservation « ${bookingStates[b.status]} ».`); };
    if (b.slotId !== slot.id) throw new SupportError(409, "Ce rendez-vous vient d’être déplacé. Actualisez la page.");
    const past = slot.startAt <= now, set = (values: Partial<Booking>) => tx.update(bookings).set({ ...values, handledBy: actor.id, updatedAt: now }).where(eq(bookings.id, id));
    if (action === "confirm") {
      if (b.status !== "review" || past) return refuse();
      await set({ status: "confirmed", needsCheck: false }); await queue(tx, id, "confirmed", `confirmed:${id}`);
    } else if (action === "refuse" || action === "cancel") {
      if (past || !(action === "refuse" ? ["review"] : activeStates as string[]).includes(b.status)) return refuse();
      await close(tx, slot, b, "team", now, { reason: message, handledBy: actor.id });
    } else if (action === "attended" || action === "absent") {
      if (!past || !["confirmed", "attended", "absent"].includes(b.status)) return refuse();
      await set({ status: action });
    } else {
      // Effacement demandé par la personne : la ligne reste pour le comptage, sans identité ni réponse.
      if (!past && activeStates.includes(b.status)) throw new SupportError(409, "Annulez d’abord ce rendez-vous à venir.");
      await tx.update(mails).set({ status: "skipped", errorKind: "erased" }).where(and(eq(mails.bookingId, id), eq(mails.status, "queued")));
      await set({ firstName: "Effacé", lastName: "", email: `efface:${id}`, phone: "", answers: null, reason: null });
    }
    return { done: true };
  });
}
export async function moveBooking(actor: Actor, id: string, targetId: string) {
  return db.transaction(async tx => {
    const [found] = await tx.select({ slotId: bookings.slotId }).from(bookings).where(eq(bookings.id, id));
    if (!found) throw new SupportError(404, "Réservation introuvable.");
    if (found.slotId === targetId) throw new SupportError(400, "Choisissez un autre rendez-vous.");
    // Toujours dans le même ordre : deux déplacements croisés ne se bloquent pas.
    const rows = new Map<string, SlotRow>(); for (const s of [found.slotId, targetId].sort()) rows.set(s, await lockSlot(tx, s));
    const from = rows.get(found.slotId)!, to = rows.get(targetId)!, now = new Date();
    const [b] = await tx.select().from(bookings).where(eq(bookings.id, id)).for("update");
    if (b.slotId !== from.id || !activeStates.includes(b.status) || from.startAt <= now) throw new SupportError(409, "Cette réservation ne peut plus être déplacée.");
    if (to.serviceId !== from.serviceId || to.status !== "open" || to.startAt <= now) throw new SupportError(409, "Choisissez un rendez-vous ouvert pour la même prestation.");
    if (await held(tx, to.id) >= to.capacity) throw new SupportError(409, "Ce rendez-vous est complet.");
    const [same] = await tx.select({ id: bookings.id }).from(bookings).where(and(eq(bookings.slotId, to.id), eq(bookings.email, b.email), inArray(bookings.status, activeStates)));
    if (same) throw new SupportError(409, "Cette personne est déjà inscrite à ce rendez-vous.");
    await tx.update(bookings).set({ slotId: to.id, status: b.needsCheck ? "review" : "confirmed", offeredUntil: null, handledBy: actor.id, updatedAt: now }).where(eq(bookings.id, id));
    await queue(tx, id, "moved", `moved:${id}:${now.getTime()}`);
    await offerPlaces(tx, from, now);
    return { done: true };
  });
}

// ——— Tâches automatiques ———
export async function modelesUpkeep(now = new Date()) {
  const late = await db.select({ id: bookings.id, slotId: bookings.slotId }).from(bookings).where(and(eq(bookings.status, "offered"), lt(bookings.offeredUntil, now)));
  for (const { id, slotId } of late) await db.transaction(async tx => {
    const slot = await lockSlot(tx, slotId);
    const [b] = await tx.select().from(bookings).where(and(eq(bookings.id, id), eq(bookings.slotId, slotId), eq(bookings.status, "offered"), lt(bookings.offeredUntil, now))).for("update");
    if (b) await close(tx, slot, b, "delay", now);
  });
  const { reminderHours } = await modelSettings(), ahead = reminderHours * 3600_000;
  // Rappel : inutile si la réservation vient d'être faite (la confirmation date de moins longtemps que le délai de rappel).
  const due = await db.select({ id: bookings.id, startAt: slots.startAt, createdAt: bookings.createdAt }).from(bookings).innerJoin(slots, eq(slots.id, bookings.slotId)).innerJoin(agendaSessions, eq(agendaSessions.id, slots.sessionId))
    .where(and(eq(bookings.status, "confirmed"), eq(slots.status, "open"), eq(agendaSessions.status, "published"), gt(slots.startAt, now), lt(slots.startAt, new Date(now.getTime() + ahead))));
  for (const b of due) if (b.startAt.getTime() - b.createdAt.getTime() > ahead) await db.insert(mails).values({ id: randomUUID(), bookingId: b.id, kind: "reminder", eventKey: `reminder:${b.id}:${b.startAt.getTime()}` }).onConflictDoNothing({ target: mails.eventKey });
  // Session annulée alors que des modèles sont inscrits : l'équipe est prévenue une fois, elle décide du message.
  const orphan = await db.select({ id: bookings.id, slotId: slots.id }).from(bookings).innerJoin(slots, eq(slots.id, bookings.slotId)).innerJoin(agendaSessions, eq(agendaSessions.id, slots.sessionId))
    .where(and(inArray(bookings.status, activeStates), eq(slots.status, "open"), gt(slots.startAt, now), eq(agendaSessions.status, "cancelled")));
  for (const b of orphan) await db.insert(mails).values({ id: randomUUID(), bookingId: b.id, kind: "team", eventKey: `session-cancelled:${b.slotId}` }).onConflictDoNothing({ target: mails.eventKey });
  await db.update(bookings).set({ answers: null }).where(and(isNotNull(bookings.answers), inArray(bookings.slotId, db.select({ id: slots.id }).from(slots).where(lt(slots.endAt, new Date(now.getTime() - ANSWERS_DAYS * 864e5))))));
}
