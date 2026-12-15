import { randomUUID } from "node:crypto";
import { and, eq, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import {
  agendaDossiers, agendaEvents, creditUses, agendaOccupations, agendaSessions, planningAlerts, planningRoles, planningSettings, spaces, supportAgents, supportHistory, supportThreads, users,
} from "@shared/schema";
import { agendaId, appointmentInput, formatParis, formulas, keys, money, parisLocal, scheduleGapLabels, scheduleGaps, shortSpaceName, slotInput, type Schedule, type Slot } from "@shared/agenda";
import { categoryKeys } from "@shared/support";
import { db } from "../db";
import { createSupportThread, SupportError, threadScopeFor, type Actor, type Tx } from "../support/service";
import { checkSchedule, findConflicts, lockRooms, roomConfiguration, validSlot, type ConflictInfo } from "../agenda/rooms";
import { agreementInput, assessRental, checkVersion, raiseAlert, recordDecision, replayed, versionOf } from "../agenda/dossiers";
import { adjustForfaitUse } from "./credit";
import { forfaitBalance } from "./balance";
import { notifyAgendaClient, priceTraining, snapshot } from "../agenda/sessions";
import { permissionsFor, require as allow, saveSetting, isSettingKey, readSettings, retroGrantKey, settingDefaults, type SettingKey } from "./permissions";
import { afterDossierChange } from "../payment/settlement";

const time = (iso: string) => formatParis(iso, "time");
const day = (iso: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", weekday: "short", day: "numeric", month: "short" }).format(new Date(iso));

/** Phrase d'explication pour l'équipe : « Espace X, mer. 9 déc. 14:00–16:00 : chevauche la formation « Y » (13:30–17:00), marge de nettoyage de 15 min comprise. » */
export function explain(room: string, slot: Slot, conflict: ConflictInfo) {
  const margin = conflict.marginOnly
    ? Date.parse(conflict.end) <= Date.parse(slot.start) ? `, marge de nettoyage de ${conflict.before} min comprise` : `, marge de préparation de ${conflict.after} min comprise`
    : "";
  const span = conflict.fullDay ? "journée entière" : `${time(conflict.start)}–${time(conflict.end)}`;
  return `${room}, ${day(slot.start)} ${time(slot.start)}–${time(slot.end)} : chevauche ${conflict.label} (${span})${margin}.`;
}

type Candidate = { spaceId: number; room: string; start: string; end: string; why: string };

/** Jusqu'à trois plages réellement disponibles : même jour plus tard, même heure dans un autre espace, même espace un autre jour. */
async function suggestions(tx: typeof db | Tx, row: typeof agendaDossiers.$inferSelect, spaceId: number, slot: Slot): Promise<Candidate[]> {
  const duration = Date.parse(slot.end) - Date.parse(slot.start);
  const rooms = await tx.select({ id: spaces.id, name: spaces.name }).from(spaces).where(eq(spaces.isActive, true));
  const guests = Number(row.form.guests) || 1;
  const fits = async (id: number, start: number): Promise<Candidate | null> => {
    const candidate = { start: new Date(start).toISOString(), end: new Date(start + duration).toISOString() };
    const { policy } = await roomConfiguration(tx, id);
    // « Libre » seulement si toutes les règles sont renseignées (marges et délai compris) : jamais de valeur supposée.
    if (!policy || scheduleGaps(policy).length || policy.capacity == null || guests > policy.capacity) return null;
    let open: string;
    try { open = checkSchedule(policy, candidate, new Date()); } catch { return null; }
    if (open !== "available") return null;
    const rate = policy.rates.find(r => r.formula === row.form.formula);
    if (rate && (duration / 60_000 < rate.min || duration / 60_000 > rate.max)) return null;
    if ((await findConflicts(tx, id, candidate, policy, { threadId: row.threadId })).length) return null;
    return { spaceId: id, room: shortSpaceName(rooms.find(r => r.id === id)?.name ?? "Espace"), ...candidate, why: "" };
  };
  const found: Candidate[] = [];
  const startAt = Date.parse(slot.start);
  const sameDayEnd = Date.parse(new Date(startAt).toISOString().slice(0, 10) + "T23:00:00Z");
  for (let t = startAt + 15 * 60_000; t <= sameDayEnd && parisLocal(new Date(t)).slice(0, 10) === parisLocal(slot.start).slice(0, 10); t += 15 * 60_000) {
    const hit = await fits(spaceId, t);
    if (hit) { found.push({ ...hit, why: "Même espace, plus tard dans la journée" }); break; }
  }
  for (const room of rooms) {
    if (room.id === spaceId) continue;
    const hit = await fits(room.id, startAt);
    if (hit) { found.push({ ...hit, why: "Même horaire, autre espace" }); break; }
  }
  for (let d = 1; d <= 14 && found.length < 3; d++) {
    const local = parisLocal(slot.start);
    const nextDay = new Date(Date.parse(`${local.slice(0, 10)}T12:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);
    let at: number;
    try { at = (await import("@shared/agenda")).parseParis(`${nextDay}T${local.slice(11)}`).getTime(); } catch { continue; }
    const hit = await fits(spaceId, at);
    if (hit) { found.push({ ...hit, why: "Même espace, un autre jour" }); break; }
  }
  return found.slice(0, 3);
}

export const moveInput = z.object({
  spaceId: agendaId, slot: slotInput,
  mode: z.enum(["now", "propose"]).optional(),
  key: z.string().uuid().optional(), version: z.string().max(40).optional(),
  clientMessage: z.string().trim().max(700).optional(), internalReason: z.string().trim().max(700).optional(),
  agreement: agreementInput.optional(), scheduleReason: z.string().trim().max(400).optional(), appointment: appointmentInput.optional(), price: money.optional(),
}).strict();

async function moveContext(tx: typeof db | Tx, actor: Actor, threadId: string) {
  const [found] = await tx.select({ d: agendaDossiers, t: supportThreads }).from(agendaDossiers).innerJoin(supportThreads, eq(supportThreads.id, agendaDossiers.threadId))
    .where(and(eq(agendaDossiers.threadId, threadId), threadScopeFor(actor)));
  if (!found) throw new SupportError(404, "Dossier introuvable.");
  if (found.d.kind !== "rental" || found.d.status !== "confirmed" || !found.d.current) throw new SupportError(409, "Seule une location confirmée peut être déplacée.");
  return found;
}

/** Aperçu sans écriture : ancien/nouveau créneau, disponibilité, incidence tarifaire, cause d'un conflit et alternatives. */
export async function previewMove(actor: Actor, threadId: string, input: z.infer<typeof moveInput>) {
  const perms = await permissionsFor(actor);
  allow(perms.moveNow || perms.proposeMove, "Le déplacement est réservé aux rôles d’équipe.");
  const { d, t } = await moveContext(db, actor, threadId);
  const slot = validSlot(input.slot);
  const { room, policy } = await roomConfiguration(db, input.spaceId);
  const fields = { spaceId: input.spaceId, slot, formula: d.form.formula as keyof typeof formulas, guests: Number(d.form.guests), offer: d.form.offer === "lancement" ? "lancement" as const : undefined, ...(typeof d.form.seats === "number" && { seats: d.form.seats }) };
  const conflicts = await findConflicts(db, input.spaceId, slot, policy, { threadId });
  let quote: Awaited<ReturnType<typeof assessRental>> | null = null;
  let blocker: string | null = null;
  if (!conflicts.length) {
    try { quote = await assessRental(db, fields, slot, false, threadId); } catch (error) { if (error instanceof SupportError) blocker = error.message; else throw error; }
  }
  let open: string;
  try { open = checkSchedule(policy, slot, new Date()); } catch (error) { open = "invalid"; blocker ??= (error as Error).message; }
  const nextPrice = quote?.price ?? null;
  const priceText = !perms.amounts || conflicts.length || blocker ? null
    : nextPrice == null ? "Tarif à valider : aucune règle de prix ne couvre ce créneau."
    : nextPrice === d.validatedPrice ? "Même formule, même montant." : `Le montant change de ${d.validatedPrice ?? "—"} € à ${nextPrice} €.`;
  return {
    reference: t.reference, version: versionOf(d),
    old: { spaceId: d.spaceId, slot: d.current, minutes: (Date.parse(d.current!.end) - Date.parse(d.current!.start)) / 60_000 },
    next: { spaceId: input.spaceId, room: shortSpaceName(room.name), slot, minutes: (Date.parse(slot.end) - Date.parse(slot.start)) / 60_000 },
    availability: conflicts.length ? "conflict" : open === "available" && !scheduleGaps(policy).length ? "checked" : open === "outside" ? "outside" : open === "appointment" ? "appointment" : "unknown",
    capacity: policy?.capacity ?? null, guests: Number(d.form.guests),
    price: perms.amounts ? { current: d.validatedPrice, next: nextPrice, changed: nextPrice !== d.validatedPrice, text: priceText } : { hidden: true },
    conflicts: conflicts.map(c => ({ type: c.type, label: c.label, start: c.start, end: c.end, marginOnly: c.marginOnly, explanation: explain(shortSpaceName(room.name), slot, c) })),
    blocker, suggestions: conflicts.length || blocker ? await suggestions(db, d, input.spaceId, slot) : [],
    rulesMissing: scheduleGaps(policy).length > 0, gaps: scheduleGaps(policy).map(g => scheduleGapLabels[g]),
  };
}

/** Déplacer maintenant (accord client obtenu) ou proposer un déplacement (réservation actuelle conservée). */
export async function moveDossier(actor: Actor, threadId: string, input: z.infer<typeof moveInput>) {
  const mode = input.mode ?? "propose";
  const result = await db.transaction(async tx => {
    const perms = await permissionsFor(actor, tx);
    allow(mode === "now" ? perms.moveNow : perms.proposeMove,
      mode === "now" ? "« Déplacer maintenant » est réservé au responsable planning et à la direction. Vous pouvez proposer le déplacement." : "Déplacement non autorisé pour votre rôle.");
    if (!perms.manualPrice && (input.price || input.scheduleReason)) throw new SupportError(403, "Les montants et dérogations relèvent du responsable planning.");
    await tx.select({ id: supportThreads.id }).from(supportThreads).where(eq(supportThreads.id, threadId)).for("update");
    const { t } = await moveContext(tx, actor, threadId);
    const { key, version, ...payload } = input;
    const replay = await replayed(tx, key, threadId, `move:${mode}`, payload);
    if (replay?.done) return replay.done;
    const [row] = await tx.select().from(agendaDossiers).where(eq(agendaDossiers.threadId, threadId)).for("update");
    checkVersion(row, version);
    if (!input.clientMessage || input.clientMessage.length < 4) throw new SupportError(400, "Rédigez le message envoyé au client.");
    if (mode === "now" && !input.agreement) throw new SupportError(400, "Indiquez l’accord du client (date, canal) avant de déplacer maintenant.");
    const slot = validSlot(input.slot);
    if (row.current!.start === slot.start && row.current!.end === slot.end && row.spaceId === input.spaceId) throw new SupportError(400, "Le nouveau créneau est identique à l’actuel.");
    // Verrous dans un ordre stable sur l'ancien et le nouvel espace.
    await lockRooms(tx, [row.spaceId, input.spaceId]);
    const { room } = await roomConfiguration(tx, input.spaceId);
    const fields = { spaceId: input.spaceId, slot, formula: row.form.formula as keyof typeof formulas, guests: Number(row.form.guests), offer: row.form.offer === "lancement" ? "lancement" as const : undefined };
    let quote;
    try {
      quote = await assessRental(tx, fields, slot, true, threadId, { derogation: input.scheduleReason, appointment: input.appointment });
    } catch (error) {
      if (error instanceof SupportError && error.status === 409) {
        const { policy } = await roomConfiguration(tx, input.spaceId);
        const conflicts = await findConflicts(tx, input.spaceId, slot, policy, { threadId });
        throw new SupportError(409, conflicts.length ? explain(shortSpaceName(room.name), slot, conflicts[0]) : error.message,
          { conflicts: conflicts.map(c => ({ label: c.label, start: c.start, end: c.end, explanation: explain(shortSpaceName(room.name), slot, c) })), suggestions: await suggestions(tx, row, input.spaceId, slot), kept: row.current });
      }
      throw error;
    }
    // Réservation réglée par forfait : aucun montant ; seule la durée compte (différence débitée ou restituée).
    const [forfaitUse] = await tx.select().from(creditUses).where(and(eq(creditUses.threadId, threadId), eq(creditUses.status, "active")));
    if (forfaitUse && input.price) throw new SupportError(400, "Une réservation réglée par forfait ne porte pas de montant.");
    const price = forfaitUse ? row.validatedPrice : input.price ?? quote.price ?? row.validatedPrice;
    if (price == null) throw new SupportError(400, "Le tarif du nouveau créneau doit être validé.");
    if (forfaitUse && mode === "propose") {
      // Vérification anticipée (le solde est contrôlé de nouveau, sous verrou, à l'acceptation).
      const extra = (Date.parse(slot.end) - Date.parse(slot.start)) / 60_000 - forfaitUse.minutes;
      const balance = await forfaitBalance(tx, forfaitUse.bookingId);
      if (extra > 0 && (!balance || balance.availableMinutes < extra)) throw new SupportError(409, `Solde de forfait insuffisant pour allonger la réservation (${extra} min supplémentaires). La réservation actuelle est conservée.`);
    }
    if (!forfaitUse && price !== row.validatedPrice && mode === "now" && !(perms.priceException && input.agreement)) {
      throw new SupportError(409, "Le montant change : proposez ce déplacement au client, ou appliquez l’exception tarifaire avec son accord (décision D3).");
    }
    const now = new Date();
    if (mode === "propose") {
      const target = { ...slot, spaceId: input.spaceId };
      const prior = row.proposal as (Slot & { spaceId?: number }) | null;
      if (prior && prior.start === target.start && prior.end === target.end && (prior.spaceId ?? row.spaceId) === input.spaceId) {
        await recordDecision(tx, key, replay?.fingerprint, threadId, `move:${mode}`, actor.id, { ok: true, unchanged: true });
        return { ok: true, unchanged: true };
      }
      await tx.update(agendaDossiers).set({ proposal: target, proposalQuote: { ...snapshot(quote), price }, updatedAt: now }).where(eq(agendaDossiers.threadId, threadId));
      const [event] = await tx.insert(agendaEvents).values({ threadId, actorId: actor.id, spaceId: input.spaceId, field: "reschedule", from: `${row.current!.start}/${row.current!.end}`,
        to: "proposed", reason: input.clientMessage, data: { mode, internalReason: input.internalReason, previous: row.current, previousSpace: row.spaceId, next: slot, nextSpace: input.spaceId, price,
          scheduleReason: input.scheduleReason, appointment: input.appointment } }).returning();
      await notifyAgendaClient(tx, threadId, `event:${event.id}`);
      const outcome = { ok: true, event: event.id, mode };
      await recordDecision(tx, key, replay?.fingerprint, threadId, `move:${mode}`, actor.id, outcome);
      return outcome;
    }
    const credit = forfaitUse ? await adjustForfaitUse(tx, { threadId, slot, spaceId: input.spaceId, actorId: actor.id, ref: `move-${key ?? randomUUID()}`, now }) : null;
    // Échange atomique : libérer l'ancienne occupation et occuper la nouvelle dans la même transaction.
    await tx.update(agendaOccupations).set({ releasedAt: now }).where(and(eq(agendaOccupations.threadId, threadId), isNull(agendaOccupations.releasedAt)));
    const { policy } = await roomConfiguration(tx, input.spaceId);
    await tx.insert(agendaOccupations).values({ id: randomUUID(), type: "rental", threadId, spaceId: input.spaceId, startsAt: new Date(slot.start), endsAt: new Date(slot.end),
      before: policy?.before ?? 0, after: policy?.after ?? 0 });
    await tx.update(agendaDossiers).set({ current: slot, spaceId: input.spaceId, validatedPrice: price, proposal: null, proposalQuote: null, updatedAt: now }).where(eq(agendaDossiers.threadId, threadId));
    if (t.spaceId !== input.spaceId) await tx.update(supportThreads).set({ spaceId: input.spaceId, contextLabel: room.name }).where(eq(supportThreads.id, threadId));
    const [event] = await tx.insert(agendaEvents).values({ threadId, actorId: actor.id, spaceId: input.spaceId, field: "slot", from: `${row.current!.start}/${row.current!.end}`,
      to: `${slot.start}/${slot.end}`, reason: input.clientMessage,
      data: { mode, internalReason: input.internalReason, agreement: input.agreement, ...(credit ? { forfait: credit } : {}), scheduleReason: input.scheduleReason, appointment: input.appointment, previous: row.current, previousSpace: row.spaceId, next: slot, nextSpace: input.spaceId, price, previousPrice: row.validatedPrice } }).returning();
    await notifyAgendaClient(tx, threadId, `event:${event.id}`);
    const outcome = { ok: true, event: event.id, mode, slot, spaceId: input.spaceId };
    await recordDecision(tx, key, replay?.fingerprint, threadId, `move:${mode}`, actor.id, outcome);
    return outcome;
  });
  // Déplacement avec changement de montant : la commande de règlement ouverte (ancien montant) est close.
  await afterDossierChange(threadId);
  return result;
}

/** Retirer une proposition de déplacement : la réservation actuelle reste intacte. */
export async function withdrawMove(actor: Actor, threadId: string, input: { key?: string; clientMessage: string; internalReason?: string }) {
  return db.transaction(async tx => {
    const perms = await permissionsFor(actor, tx);
    allow(perms.proposeMove, "Non autorisé.");
    await tx.select({ id: supportThreads.id }).from(supportThreads).where(eq(supportThreads.id, threadId)).for("update");
    await moveContext(tx, actor, threadId);
    const replay = await replayed(tx, input.key, threadId, "move:withdraw", input);
    if (replay?.done) return replay.done;
    const [row] = await tx.select().from(agendaDossiers).where(eq(agendaDossiers.threadId, threadId)).for("update");
    if (!row.proposal) return { ok: true, unchanged: true };
    await tx.update(agendaDossiers).set({ proposal: null, proposalQuote: null, updatedAt: new Date() }).where(eq(agendaDossiers.threadId, threadId));
    const [event] = await tx.insert(agendaEvents).values({ threadId, actorId: actor.id, spaceId: row.spaceId, field: "reschedule", from: "proposed", to: "withdrawn",
      reason: input.clientMessage, data: { internalReason: input.internalReason } }).returning();
    await notifyAgendaClient(tx, threadId, `event:${event.id}`);
    await recordDecision(tx, input.key, replay?.fingerprint, threadId, "move:withdraw", actor.id, { ok: true });
    return { ok: true };
  });
}

// ——— Prise en charge, conversion, rattachement, saisie par l'équipe ———

export async function takeThread(actor: Actor, threadId: string) {
  const perms = await permissionsFor(actor);
  allow(perms.take, "Prise en charge non autorisée pour votre rôle.");
  return db.transaction(async tx => {
    const [thread] = await tx.select().from(supportThreads).where(and(eq(supportThreads.id, threadId), threadScopeFor(actor))).for("update");
    if (!thread) throw new SupportError(404, "Demande introuvable.");
    if (thread.assigneeId === actor.id) return { ok: true, unchanged: true };
    if (thread.assigneeId != null) throw new SupportError(409, "Cette demande vient d’être prise en charge par une autre personne. Actualisez la fiche.");
    await tx.update(supportThreads).set({ assigneeId: actor.id, updatedAt: new Date() }).where(eq(supportThreads.id, threadId));
    await tx.insert(supportHistory).values({ threadId, actorId: actor.id, action: "assignment", fromValue: null, toValue: String(actor.id) });
    return { ok: true };
  });
}

export const convertInput = z.object({
  key: z.string().uuid(), spaceId: agendaId, slot: slotInput, formula: z.enum(keys(formulas)),
  guests: z.number().int().min(1).max(200), use: z.string().trim().min(3).max(240), needs: z.string().trim().max(1400).optional(),
}).strict();

/** Question → demande de location sur le même fil : même référence, même conversation, aucune occupation. */
export async function convertQuestion(actor: Actor, threadId: string, input: z.infer<typeof convertInput>) {
  const perms = await permissionsFor(actor);
  allow(perms.convert, "Conversion non autorisée pour votre rôle.");
  return db.transaction(async tx => {
    const [thread] = await tx.select().from(supportThreads).where(and(eq(supportThreads.id, threadId), threadScopeFor(actor))).for("update");
    if (!thread) throw new SupportError(404, "Demande introuvable.");
    const replay = await replayed(tx, input.key, threadId, "convert", input);
    if (replay?.done) return replay.done;
    const [existing] = await tx.select({ id: agendaDossiers.threadId }).from(agendaDossiers).where(eq(agendaDossiers.threadId, threadId));
    if (existing || thread.kind !== "question") throw new SupportError(409, "Cette conversation porte déjà une demande.");
    const slot = validSlot(input.slot);
    await lockRooms(tx, [input.spaceId]);
    const quote = await assessRental(tx, { spaceId: input.spaceId, slot, formula: input.formula, guests: input.guests }, slot);
    await tx.insert(agendaDossiers).values({ threadId, kind: "rental", spaceId: input.spaceId, current: slot, snapshot: snapshot(quote),
      form: { formula: input.formula, offer: null, use: input.use, guests: input.guests, needs: input.needs || null, organisation: null } });
    await tx.update(supportThreads).set({ kind: "space_request", category: "location", spaceId: input.spaceId, contextLabel: quote.title, updatedAt: new Date() }).where(eq(supportThreads.id, threadId));
    await tx.insert(agendaEvents).values({ threadId, actorId: actor.id, spaceId: input.spaceId, field: "status", to: "received", data: { convertedFrom: "question" } });
    await tx.insert(supportHistory).values({ threadId, actorId: actor.id, action: "converted", fromValue: "question", toValue: "space_request" });
    await recordDecision(tx, input.key, replay?.fingerprint, threadId, "convert", actor.id, { ok: true });
    return { ok: true };
  });
}

/** Intérêt pour une formation → inscription sur une session publiée, sur le même fil. */
export async function attachSession(actor: Actor, threadId: string, input: { key: string; sessionId: string; version?: string }) {
  const perms = await permissionsFor(actor);
  allow(perms.attach, "Rattachement non autorisé pour votre rôle.");
  return db.transaction(async tx => {
    const [session] = await tx.select().from(agendaSessions).where(eq(agendaSessions.id, input.sessionId)).for("update");
    if (!session) throw new SupportError(404, "Session introuvable.");
    const [thread] = await tx.select().from(supportThreads).where(and(eq(supportThreads.id, threadId), threadScopeFor(actor))).for("update");
    if (!thread) throw new SupportError(404, "Demande introuvable.");
    const replay = await replayed(tx, input.key, threadId, "attach", input);
    if (replay?.done) return replay.done;
    const [row] = await tx.select().from(agendaDossiers).where(eq(agendaDossiers.threadId, threadId)).for("update");
    if (!row || row.kind !== "interest") throw new SupportError(409, "Seule une demande de dates peut être rattachée à une session.");
    checkVersion(row, input.version);
    if (session.trainingId !== row.trainingId) throw new SupportError(400, "La session ne correspond pas à la formation demandée.");
    const quote = await priceTraining(tx, { trainingId: row.trainingId!, sessionId: session.id, variant: session.variant ?? row.snapshot.variant ?? "" }, session);
    const status = quote.availability === "waitlist" ? "waitlist" : row.status === "received" ? "received" : "review";
    await tx.update(agendaDossiers).set({ kind: "training", sessionId: session.id, snapshot: snapshot(quote), status, updatedAt: new Date() }).where(eq(agendaDossiers.threadId, threadId));
    await tx.update(supportThreads).set({ kind: "training_application", updatedAt: new Date() }).where(eq(supportThreads.id, threadId));
    const [event] = await tx.insert(agendaEvents).values({ threadId, actorId: actor.id, sessionId: session.id, field: "status", from: row.status, to: status,
      reason: "Votre demande est rattachée à une session programmée.", data: { attachedFrom: "interest" } }).returning();
    await notifyAgendaClient(tx, threadId, `event:${event.id}`);
    await recordDecision(tx, input.key, replay?.fingerprint, threadId, "attach", actor.id, { ok: true });
    return { ok: true };
  });
}

export const teamRequestInput = z.object({
  key: z.string().uuid(), kind: z.enum(["rental", "interest", "question"]), channel: z.enum(["phone", "onsite", "email", "other"]),
  firstName: z.string().trim().min(2).max(80), lastName: z.string().trim().min(2).max(80),
  email: z.string().trim().max(254).email().transform(v => v.toLowerCase()), phone: z.string().trim().max(35).regex(/^[+\d().\s-]*$/).optional(),
  note: z.string().trim().min(4).max(2000),
  spaceId: agendaId.optional(), slot: slotInput.optional(), formula: z.enum(keys(formulas)).optional(), guests: z.number().int().min(1).max(200).optional(),
  use: z.string().trim().min(3).max(240).optional(), trainingId: agendaId.optional(), variant: z.string().trim().min(1).max(180).optional(),
  category: z.enum(categoryKeys).optional(),
  retroReason: z.string().trim().min(4).max(400).optional(),
}).strict();

const channels = { phone: "téléphone", onsite: "accueil sur place", email: "e-mail", other: "autre canal" } as const;

/** Demande reçue par téléphone ou à l'accueil, saisie par l'équipe à l'état « Reçue » (aucune confirmation implicite). */
export async function createTeamRequest(actor: Actor, input: z.infer<typeof teamRequestInput>) {
  const perms = await permissionsFor(actor);
  allow(perms.createRequest, "Saisie non autorisée pour votre rôle.");
  return db.transaction(async tx => {
    const [existing] = await tx.select().from(supportThreads).where(eq(supportThreads.submissionKey, input.key));
    if (existing) return { reference: existing.reference, threadId: existing.id, created: false };
    const name = `${input.firstName} ${input.lastName}`;
    const message = `Demande saisie par l’équipe (${channels[input.channel]}) : ${input.note}`;
    const fingerprint = randomUUID();
    if (input.retroReason && input.kind !== "rental") throw new SupportError(400, "La saisie rétroactive concerne seulement une location d’espace.");
    if (input.kind === "rental") {
      if (!input.spaceId || !input.slot || !input.formula || !input.guests || !input.use) throw new SupportError(400, "Espace, créneau, formule, nombre de personnes et usage sont requis.");
      const slot = validSlot(input.slot);
      // Saisie rétroactive : réservation déjà réalisée (suivi), direction ou responsable planning, motif obligatoire, aucun e-mail au client.
      const retro = input.retroReason ? { retro: 1 } : null; // motif conservé dans l'événement interne seulement
      if (retro && !perms.retroactive && !perms.retroManage) throw new SupportError(403, "La saisie rétroactive relève du responsable planning ou de la direction.");
      await lockRooms(tx, [input.spaceId]);
      // Gestion rétroactive habilitée : aucune limite d'ancienneté ; sinon, saisie rétroactive limitée (RETRO_DAYS).
      const quote = await assessRental(tx, { spaceId: input.spaceId, slot, formula: input.formula, guests: input.guests }, slot, false, undefined, { retro: retro ? (perms.retroManage ? "any" : true) : false });
      const { thread } = await createSupportThread(tx, { key: input.key, fingerprint, kind: "space_request", category: "location", subject: `Demande de location · ${quote.title}`,
        name, email: input.email, phone: input.phone || null, message, context: { spaceId: input.spaceId, label: quote.title }, enteredBy: actor.id, silent: Boolean(retro) });
      await tx.insert(agendaDossiers).values({ threadId: thread.id, kind: "rental", spaceId: input.spaceId, current: slot, snapshot: snapshot(quote),
        form: { formula: input.formula, offer: null, use: input.use, guests: input.guests, needs: null, organisation: null, ...retro } });
      await tx.insert(agendaEvents).values({ threadId: thread.id, actorId: actor.id, spaceId: input.spaceId, field: "status", to: "received", data: { enteredBy: actor.id, channel: input.channel, ...(retro && { retro: input.retroReason }) } });
      return { reference: thread.reference, threadId: thread.id, created: true };
    }
    if (input.kind === "interest") {
      if (!input.trainingId || !input.variant) throw new SupportError(400, "Formation et variante sont requises.");
      const quote = await priceTraining(tx, { trainingId: input.trainingId, sessionId: null, variant: input.variant });
      const { thread } = await createSupportThread(tx, { key: input.key, fingerprint, kind: "training_date_interest", category: "formation", subject: `Intérêt pour les prochaines dates · ${quote.title}`,
        name, email: input.email, phone: input.phone || null, message, context: { trainingId: input.trainingId, label: quote.title }, enteredBy: actor.id });
      await tx.insert(agendaDossiers).values({ threadId: thread.id, kind: "interest", trainingId: input.trainingId, snapshot: snapshot(quote), funding: null, fundingStatus: "pending", form: { situation: null, organisation: null } });
      await tx.insert(agendaEvents).values({ threadId: thread.id, actorId: actor.id, field: "status", to: "received", data: { enteredBy: actor.id, channel: input.channel } });
      return { reference: thread.reference, threadId: thread.id, created: true };
    }
    const { thread } = await createSupportThread(tx, { key: input.key, fingerprint, kind: "question", category: input.category ?? "autre", subject: "Demande reçue par l’équipe",
      name, email: input.email, phone: input.phone || null, message, context: {}, enteredBy: actor.id });
    return { reference: thread.reference, threadId: thread.id, created: true };
  });
}

export async function resolveAlert(actor: Actor, id: number, reason: string) {
  const perms = await permissionsFor(actor);
  allow(perms.board, "Non autorisé.");
  const [row] = await db.update(planningAlerts).set({ resolvedAt: new Date(), resolvedBy: actor.id, data: { reason } })
    .where(and(eq(planningAlerts.id, id), isNull(planningAlerts.resolvedAt))).returning({ id: planningAlerts.id });
  return { ok: true, unchanged: !row };
}

// ——— Équipe et accès (direction) ———

export async function teamMembers(actor: Actor) {
  const perms = await permissionsFor(actor);
  allow(perms.teamAccess, "Réservé à la direction.");
  const rows = await db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName, email: users.email, role: users.role, agent: supportAgents.userId, teamRole: planningRoles.role })
    .from(users).leftJoin(supportAgents, and(eq(supportAgents.userId, users.id), isNull(supportAgents.revokedAt)))
    .leftJoin(planningRoles, and(eq(planningRoles.userId, users.id), isNull(planningRoles.revokedAt)))
    .where(and(ne(users.role, "client"))).orderBy(users.lastName);
  const agents = await db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName, email: users.email, teamRole: planningRoles.role })
    .from(supportAgents).innerJoin(users, eq(users.id, supportAgents.userId)).leftJoin(planningRoles, and(eq(planningRoles.userId, users.id), isNull(planningRoles.revokedAt)))
    .where(isNull(supportAgents.revokedAt));
  const all = await db.select({ key: planningSettings.key, enabled: planningSettings.enabled, reason: planningSettings.reason, updatedAt: planningSettings.updatedAt }).from(planningSettings);
  const grantOf = (id: number) => { const g = all.find(r => r.key === retroGrantKey(id)); return g ? { enabled: g.enabled, reason: g.reason, updatedAt: g.updatedAt.toISOString() } : null; };
  return [...rows.map(r => ({ ...r, effective: "direction", retroGrant: null })), ...agents.map(a => ({ ...a, role: "client", effective: a.teamRole ?? "agent", retroGrant: a.teamRole === "planning" ? grantOf(a.id) : null }))];
}

export async function grantRole(actor: Actor, input: { email: string; role: "planning" | "accueil"; verified: true }) {
  const perms = await permissionsFor(actor);
  allow(perms.teamAccess, "Réservé à la direction.");
  return db.transaction(async tx => {
    const [user] = await tx.select({ id: users.id, role: users.role }).from(users).where(eq(users.email, input.email));
    if (!user || user.role !== "client") throw new SupportError(400, "Sélectionnez un compte existant, vérifié avec la personne.");
    await tx.insert(supportAgents).values({ userId: user.id, grantedBy: actor.id })
      .onConflictDoUpdate({ target: supportAgents.userId, set: { grantedBy: actor.id, grantedAt: new Date(), revokedAt: null } });
    await tx.insert(planningRoles).values({ userId: user.id, role: input.role, grantedBy: actor.id })
      .onConflictDoUpdate({ target: planningRoles.userId, set: { role: input.role, grantedBy: actor.id, grantedAt: new Date(), revokedAt: null } });
    // Passage à l'accueil : la permission de gestion rétroactive tombe (jamais conservée hors du rôle de responsable planning).
    if (input.role !== "planning") await tx.update(planningSettings).set({ enabled: false, reason: "Rôle changé : permission retirée", updatedBy: actor.id, updatedAt: new Date() })
      .where(and(eq(planningSettings.key, retroGrantKey(user.id)), eq(planningSettings.enabled, true)));
    return { ok: true, userId: user.id };
  });
}

export async function revokeRole(actor: Actor, userId: number) {
  const perms = await permissionsFor(actor);
  allow(perms.teamAccess, "Réservé à la direction.");
  await db.update(planningRoles).set({ revokedAt: new Date() }).where(and(eq(planningRoles.userId, userId), isNull(planningRoles.revokedAt)));
  await db.update(planningSettings).set({ enabled: false, reason: "Rôle retiré : permission retirée", updatedBy: actor.id, updatedAt: new Date() })
    .where(and(eq(planningSettings.key, retroGrantKey(userId)), eq(planningSettings.enabled, true)));
  return { ok: true };
}

export async function updateSetting(actor: Actor, key: string, enabled: boolean, reason: string) {
  const perms = await permissionsFor(actor);
  allow(perms.teamAccess, "Réservé à la direction.");
  if (!isSettingKey(key)) throw new SupportError(404, "Réglage inconnu.");
  const previous = (await readSettings()).rows.find(r => r.key === key)?.enabled ?? settingDefaults[key as SettingKey];
  await saveSetting(key, enabled, reason, actor.id);
  // Historique des décisions : chaque changement (auteur, date réelle, motif) reste lisible, même après un nouveau changement.
  await db.insert(agendaEvents).values({ actorId: actor.id, field: "setting", from: previous ? "enabled" : "disabled", to: enabled ? "enabled" : "disabled", reason, data: { key } });
  return { ok: true };
}

/**
 * Permission nominative « gestion rétroactive » accordée par la direction à un responsable planning (jamais à l'accueil).
 * Stockée comme un réglage (motif, auteur, date) et tracée ; sans effet tant que la décision de la direction est désactivée.
 */
export async function setRetroGrant(actor: Actor, userId: number, enabled: boolean, reason: string) {
  const perms = await permissionsFor(actor);
  allow(perms.teamAccess, "Réservé à la direction.");
  const [member] = await db.select({ role: planningRoles.role }).from(planningRoles).where(and(eq(planningRoles.userId, userId), isNull(planningRoles.revokedAt)));
  if (enabled && member?.role !== "planning") throw new SupportError(409, "Cette permission s’accorde seulement à un responsable planning (jamais à l’accueil).");
  await saveSetting(retroGrantKey(userId) as SettingKey, enabled, reason, actor.id);
  await db.insert(agendaEvents).values({ actorId: actor.id, field: "setting", to: enabled ? "enabled" : "disabled", reason, data: { key: "retro_grant", userId } });
  return { ok: true };
}

/** Annulation d'une ancienne réservation : désormais tracée (auteur, date, motif) dans agenda_events. */
export async function traceLegacyCancel(tx: typeof db | Tx, input: { bookingId: number; spaceId: number | null; from: string; actorId: number; reason: string | null }) {
  await tx.insert(agendaEvents).values({ spaceId: input.spaceId, actorId: input.actorId, field: "legacy_booking", from: input.from, to: "cancelled",
    reason: input.reason, data: { bookingId: input.bookingId, internalReason: input.reason } });
}
export type { Schedule };
