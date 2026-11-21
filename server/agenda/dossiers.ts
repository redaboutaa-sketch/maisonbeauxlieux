import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { agendaDossiers, agendaEvents, agendaOccupations, agendaSessions, supportThreads } from "@shared/schema";
import { formulas, fundingStates, keys, money, rentalForm, rentalQuoteInput, slotInput, trainingForm, type AgendaQuote, type Slot } from "@shared/agenda";
import { db } from "../db";
import { mailHealth } from "../support/mail";
import { createSupportThread, digest, limit, notifyTeam, SupportError, type Actor, type Tx } from "../support/service";
import { checkConflict, checkSchedule, lockRooms, roomConfiguration, validSlot, type Executor } from "./rooms";
import { confirmedSeats, normalizedPrice, notifyAgendaClient, priceTraining, quoteWithFingerprint, snapshot, type Session } from "./sessions";
import { queueReviewInvitation } from "../reviews/invitations";

type Dossier = typeof agendaDossiers.$inferSelect;
type Rental = z.infer<typeof rentalQuoteInput>;
const live = ["received", "review", "incomplete", "waitlist", "confirmed", "proposed"];
const desired = ["review", "incomplete", "waitlist", "confirmed", "refused", "cancelled", "completed", "proposed"] as const;
export const decisionInput = z.object({
  status: z.enum(desired).optional(), fundingStatus: z.enum(keys(fundingStates)).optional(),
  reason: z.string().trim().max(700).optional(), proposal: slotInput.optional(),
  price: money.optional(), priceReason: z.string().trim().max(400).optional(), scheduleReason: z.string().trim().max(400).optional(),
}).strict().refine(data => data.status || data.fundingStatus);

export async function assessRental(store: Executor, input: Rental, slot: Slot, committing = false, excludeThread?: string, scheduleReason?: string, originated = false): Promise<AgendaQuote> {
  const { room, policy } = await roomConfiguration(store, input.spaceId);
  if (!room.isActive) throw new SupportError(404, "Cet espace n’est plus disponible.");
  if (policy?.capacity != null && input.guests > policy.capacity) throw new SupportError(400, "Le nombre de personnes dépasse la capacité validée pour cet espace.");
  const open = checkSchedule(policy, slot, new Date());
  if (open === "outside" && (!committing || !scheduleReason || scheduleReason.length < 4)) throw new SupportError(409, "Le créneau est hors des plages validées.");
  if (committing && (open !== "available" || policy?.capacity == null) && (!scheduleReason || scheduleReason.length < 4)) {
    throw new SupportError(409, "Validez les plages et la capacité, ou consignez une dérogation vérifiée.");
  }
  if (!originated) await checkConflict(store, room.id, slot, policy, { threadId: excludeThread });
  const elapsed = (Date.parse(slot.end) - Date.parse(slot.start)) / 60_000;
  const rate = policy?.rates.find(r => r.formula === input.formula);
  if (rate && (elapsed < rate.min || elapsed > rate.max)) throw new SupportError(400, "La durée ne correspond pas aux bornes de la formule choisie.");
  let price = rate && !input.offer
    ? normalizedPrice(input.formula === "half_day" ? room.halfDayPrice : input.formula === "full_day" ? room.dayPrice : null)
    : null;
  if (rate && !input.offer && input.formula === "hour" && elapsed % 60 === 0) {
    const exactCents = BigInt(normalizedPrice(room.hourlyPrice)!.replace(".", "")) * BigInt(elapsed / 60);
    price = `${exactCents / BigInt(100)}.${String(exactCents % BigInt(100)).padStart(2, "0")}`;
  }
  return quoteWithFingerprint({
    price, currency: "EUR", availability: open === "available" && policy?.capacity != null ? "checked" : "unknown",
    title: room.name, duration: `${Math.floor(elapsed / 60)} h${elapsed % 60 ? ` ${elapsed % 60} min` : ""}`, dateSlots: [slot],
    variant: formulas[input.formula],
  }, [room.id, input.formula, input.offer ?? null, input.guests]);
}

function receipt(reference: string, created: boolean) {
  const mail = mailHealth();
  return { reference, created, emailEnabled: mail.enabled && mail.smtpConfigured && mail.siteConfigured };
}

async function findRetry(tx: Tx, key: string, fingerprint: string) {
  const [thread] = await tx.select().from(supportThreads).where(eq(supportThreads.submissionKey, key));
  if (!thread) return null;
  if (thread.submissionHash !== fingerprint) throw new SupportError(409, "Cette référence d’envoi est déjà utilisée.");
  return receipt(thread.reference, false);
}

export async function submitAgenda(kind: "training", form: z.infer<typeof trainingForm>, ip: string): Promise<ReturnType<typeof receipt>>;
export async function submitAgenda(kind: "rental", form: z.infer<typeof rentalForm>, ip: string): Promise<ReturnType<typeof receipt>>;
export async function submitAgenda(kind: "training" | "rental", form: z.infer<typeof trainingForm> | z.infer<typeof rentalForm>, ip: string) {
  const fingerprint = digest(JSON.stringify([kind, form]));
  return db.transaction(async tx => {
    // This lock is only for identical HTTP retries. Room and seat decisions use separate locks.
    await tx.execute(sql`select pg_advisory_xact_lock(78320::integer, hashtext(${form.key}))`);
    const duplicate = await findRetry(tx, form.key, fingerprint);
    if (duplicate) return duplicate;
    let quote: AgendaQuote;
    let context: { trainingId?: number; spaceId?: number; label: string };
    let record: Omit<typeof agendaDossiers.$inferInsert, "threadId" | "snapshot">;
    if ("spaceId" in form) {
      const slot = validSlot(form.slot);
      await lockRooms(tx, [form.spaceId]);
      quote = await assessRental(tx, form, slot);
      context = { spaceId: form.spaceId, label: quote.title };
      record = { kind: "rental", spaceId: form.spaceId, current: slot,
        form: { formula: form.formula, offer: form.offer ?? null, use: form.use, guests: form.guests, needs: form.needs || null, organisation: form.organisation || null } };
    } else {
      const [session] = form.sessionId ? await tx.select().from(agendaSessions).where(eq(agendaSessions.id, form.sessionId)).for("update") : [];
      if (form.sessionId && !session) throw new SupportError(404, "Session indisponible.");
      quote = await priceTraining(tx, form, session);
      context = { trainingId: form.trainingId, label: quote.title };
      record = { kind: form.sessionId ? "training" : "interest", sessionId: form.sessionId, trainingId: form.trainingId,
        status: quote.availability === "waitlist" ? "waitlist" : "received", funding: form.funding, fundingStatus: "pending",
        form: { situation: form.situation, organisation: form.organisation || null } };
    }
    if (quote.fingerprint !== form.quote) throw new SupportError(409, "Les dates, la disponibilité ou le tarif ont changé. Actualisez le récapitulatif avant l’envoi.");
    const title = record.kind === "training" ? "Demande d’inscription" : record.kind === "interest" ? "Intérêt pour les prochaines dates" : "Demande de location";
    const created = await createSupportThread(tx, {
      key: form.key, fingerprint, kind: record.kind === "training" ? "training_application" : record.kind === "interest" ? "training_date_interest" : "space_request",
      category: record.kind === "rental" ? "location" : "formation", subject: `${title} · ${quote.title}`,
      name: `${form.firstName} ${form.lastName}`, email: form.email, phone: form.phone, context,
      message: form.message || `${title} pour ${quote.title}.`,
    });
    if (!created.created) return receipt(created.thread.reference, false);
    await limit(tx, "agenda-network", ip, 12, 30 * 60_000);
    await limit(tx, "agenda-address", form.email, 6, 3600_000);
    await tx.insert(agendaDossiers).values({ ...record, threadId: created.thread.id, snapshot: snapshot(quote) });
    await tx.insert(agendaEvents).values({ threadId: created.thread.id, sessionId: record.sessionId, spaceId: record.spaceId, field: "status", to: record.status ?? "received" });
    return receipt(created.thread.reference, true);
  });
}

function threadScope(actor: Actor) {
  return actor.mode === "agent" ? eq(supportThreads.assigneeId, actor.id) : actor.mode === "client" ? eq(supportThreads.clientId, actor.id) : undefined;
}
async function authorized(store: Executor, threadId: string, actor: Actor) {
  const [row] = await store.select({ dossier: agendaDossiers, thread: supportThreads }).from(agendaDossiers)
    .innerJoin(supportThreads, eq(supportThreads.id, agendaDossiers.threadId))
    .where(and(eq(agendaDossiers.threadId, threadId), threadScope(actor)));
  if (!row) throw new SupportError(404, "Dossier introuvable.");
  return row;
}

export async function dossierDetail(threadId: string, actor: Actor) {
  const { dossier, thread } = await authorized(db, threadId, actor);
  const [session] = dossier.sessionId ? await db.select({ slots: agendaSessions.slots, location: agendaSessions.location, status: agendaSessions.status })
    .from(agendaSessions).where(eq(agendaSessions.id, dossier.sessionId)) : [];
  const events = await db.select().from(agendaEvents).where(eq(agendaEvents.threadId, threadId)).orderBy(desc(agendaEvents.id)).limit(100);
  if (actor.mode === "client") {
    return { ...dossier, validatedReason: undefined, reference: thread.reference, session, events: events.filter(event => ["status", "funding"].includes(event.field))
      .map(({ id, field, from, to, at, reason }) => ({ id, field, from, to, at, reason })) };
  }
  return { ...dossier, session, events, reference: thread.reference, name: thread.name, email: thread.email, phone: thread.phone, assignee: thread.assigneeId };
}

export async function teamDossiers(actor: Actor, filters: { kind?: string; status?: string; id?: number; session?: string; funding?: string; page: number }) {
  const rows = await db.select({ id: agendaDossiers.threadId, kind: agendaDossiers.kind, status: agendaDossiers.status, snapshot: agendaDossiers.snapshot,
    funding: agendaDossiers.funding, createdAt: supportThreads.createdAt, reference: supportThreads.reference, name: supportThreads.name })
    .from(agendaDossiers).innerJoin(supportThreads, eq(supportThreads.id, agendaDossiers.threadId))
    .where(and(threadScope(actor), filters.kind ? eq(agendaDossiers.kind, filters.kind as Dossier["kind"]) : undefined,
      filters.status ? eq(agendaDossiers.status, filters.status) : undefined,
      filters.id ? eq(filters.kind === "rental" ? agendaDossiers.spaceId : agendaDossiers.trainingId, filters.id) : undefined,
      filters.session ? eq(agendaDossiers.sessionId, filters.session) : undefined,
      filters.funding ? eq(agendaDossiers.funding, filters.funding) : undefined))
    .orderBy(desc(agendaDossiers.updatedAt), desc(supportThreads.id)).limit(26).offset(filters.page * 25);
  return { rows: rows.slice(0, 25), more: rows.length > 25 };
}

function rentalFields(row: Dossier, slot: Slot): Rental {
  return { spaceId: row.spaceId!, slot, formula: row.form.formula as Rental["formula"], guests: Number(row.form.guests), offer: row.form.offer === "lancement" ? "lancement" : undefined };
}

async function occupy(tx: Tx, row: Dossier, slot: Slot) {
  const { policy } = await roomConfiguration(tx, row.spaceId!);
  await tx.insert(agendaOccupations).values({
    id: randomUUID(), type: "rental", threadId: row.threadId, spaceId: row.spaceId!, startsAt: new Date(slot.start),
    endsAt: new Date(slot.end), before: policy?.before ?? 0, after: policy?.after ?? 0,
  });
}

function validateTransition(row: Dossier, next: string) {
  if (row.status === next) return;
  if (!live.includes(row.status) || (row.status === "confirmed" && !["cancelled", "completed"].includes(next))
      || (row.status !== "confirmed" && next === "completed")
      || (row.kind === "interest" && ["confirmed", "waitlist", "proposed", "completed"].includes(next))
      || (row.kind !== "rental" && next === "proposed") || (row.kind === "rental" && ["incomplete", "waitlist"].includes(next))
      || (row.status === "proposed" && next === "confirmed")) throw new SupportError(409, "Ce changement d’état n’est pas autorisé.");
}

export async function decideDossier(threadId: string, actor: Actor, form: z.infer<typeof decisionInput>) {
  return db.transaction(async tx => {
    const initial = await authorized(tx, threadId, actor);
    // Lock order: session, shared thread, dossier, room. Session edits also lock before
    // updating any of their dossiers. Decisions for the same room serialize.
    let session: Session | undefined;
    if (initial.dossier.sessionId) [session] = await tx.select().from(agendaSessions).where(eq(agendaSessions.id, initial.dossier.sessionId)).for("update");
    await tx.select({ id: supportThreads.id }).from(supportThreads).where(eq(supportThreads.id, threadId)).for("update");
    await authorized(tx, threadId, actor);
    const [row] = await tx.select().from(agendaDossiers).where(eq(agendaDossiers.threadId, threadId)).for("update");
    const next = form.status ?? row.status;
    validateTransition(row, next);
    const now = new Date();
    const changes: Partial<typeof agendaDossiers.$inferInsert> = {};
    if (next !== row.status || next === "proposed") {
      if (["refused", "cancelled", "proposed"].includes(next) && (!form.reason || form.reason.length < 4)) throw new SupportError(400, "Précisez le motif qui sera visible par le demandeur.");
      if (row.kind === "training" && next === "confirmed") {
        if (!session || session.status !== "published" || session.firstAt <= now) throw new SupportError(409, "Session non ouverte à la confirmation.");
        if (await confirmedSeats(tx, session.id) >= session.capacity) throw new SupportError(409, "Cette session est complète.");
      }
      if (row.kind === "rental" && ["confirmed", "proposed", "cancelled"].includes(next)) {
        await lockRooms(tx, [row.spaceId]);
        if (next === "cancelled") {
          await tx.update(agendaOccupations).set({ releasedAt: now }).where(and(eq(agendaOccupations.threadId, threadId), isNull(agendaOccupations.releasedAt)));
        } else {
          const slot = next === "proposed" ? form.proposal && validSlot(form.proposal) : row.current;
          if (!slot) throw new SupportError(400, "Renseignez le début et la fin du créneau.");
          const quote = await assessRental(tx, rentalFields(row, slot), slot, true, threadId, form.scheduleReason);
          const acceptedPrice = form.price != null ? normalizedPrice(form.price) : quote.price;
          if (acceptedPrice == null) throw new SupportError(400, "Le tarif doit être validé avant confirmation ou contre-proposition.");
          if (form.price != null && acceptedPrice !== quote.price && (!form.priceReason || form.priceReason.length < 4)) throw new SupportError(400, "Motivez le montant validé hors des règles de prix.");
          if (next === "confirmed" && row.snapshot.price !== acceptedPrice) throw new SupportError(409, "Le montant diffère de la demande initiale. Soumettez d’abord une proposition au client.");
          changes.validatedPrice = acceptedPrice;
          changes.validatedReason = form.priceReason || null;
          if (next === "proposed") {
            changes.proposal = slot;
            changes.proposalQuote = { ...snapshot(quote), price: acceptedPrice };
          } else {
            await occupy(tx, row, slot);
          }
        }
      }
      if (next === "completed") {
        const ended = row.kind === "rental" && row.current ? new Date(row.current.end) <= now : session?.status === "completed";
        if (!ended) throw new SupportError(409, "Marquez une expérience terminée seulement après sa réalisation.");
        changes.completedAt = now;
      }
      if (next !== "proposed") { changes.proposal = null; changes.proposalQuote = null; }
      changes.status = next;
      const [event] = await tx.insert(agendaEvents).values({
        threadId, actorId: actor.id, sessionId: row.sessionId, spaceId: row.spaceId, field: "status", from: row.status, to: next,
        reason: form.reason, data: { scheduleReason: form.scheduleReason, priceReason: form.priceReason, proposal: changes.proposal, price: changes.validatedPrice },
      }).returning();
      await notifyAgendaClient(tx, threadId, `event:${event.id}`);
      if (next === "completed") await queueReviewInvitation(tx, row, now);
    }
    if (form.fundingStatus && form.fundingStatus !== row.fundingStatus) {
      if (row.kind === "rental") throw new SupportError(400, "Ce dossier ne concerne pas le financement d’une formation.");
      changes.fundingStatus = form.fundingStatus;
      const [event] = await tx.insert(agendaEvents).values({
        threadId, actorId: actor.id, sessionId: row.sessionId, field: "funding", from: row.fundingStatus, to: form.fundingStatus,
      }).returning();
      await notifyAgendaClient(tx, threadId, `event:${event.id}`);
    }
    if (Object.keys(changes).length) {
      await tx.update(agendaDossiers).set({ ...changes, updatedAt: now }).where(eq(agendaDossiers.threadId, threadId));
    }
    return { ok: true };
  });
}

export async function answerProposal(threadId: string, actor: Actor, proposalKey: string, accept: boolean) {
  return db.transaction(async tx => {
    await tx.select({ id: supportThreads.id }).from(supportThreads).where(eq(supportThreads.id, threadId)).for("update");
    const { thread } = await authorized(tx, threadId, actor);
    const [row] = await tx.select().from(agendaDossiers).where(eq(agendaDossiers.threadId, threadId)).for("update");
    const [proposalEvent] = await tx.select().from(agendaEvents).where(and(eq(agendaEvents.threadId, threadId), eq(agendaEvents.field, "status"), eq(agendaEvents.to, "proposed")))
      .orderBy(desc(agendaEvents.id)).limit(1);
    if (row.kind !== "rental" || row.status !== "proposed" || !row.proposal || !row.proposalQuote?.price || String(proposalEvent?.id) !== proposalKey) {
      throw new SupportError(409, "Cette proposition n’est plus active. Actualisez le dossier.");
    }
    await lockRooms(tx, [row.spaceId]);
    if (accept) {
      const data = proposalEvent.data as { scheduleReason?: string };
      await assessRental(tx, rentalFields(row, row.proposal), row.proposal, true, threadId, data.scheduleReason);
      await occupy(tx, row, row.proposal);
    }
    const next = accept ? "confirmed" : "review";
    await tx.update(agendaDossiers).set({ status: next, updatedAt: new Date(), current: accept ? row.proposal : row.current,
      proposal: null, proposalQuote: null, validatedPrice: accept ? row.proposalQuote.price : null,
    }).where(eq(agendaDossiers.threadId, threadId));
    const [event] = await tx.insert(agendaEvents).values({ threadId, actorId: actor.id, spaceId: row.spaceId, field: "status", from: "proposed", to: next,
      reason: accept ? "Proposition acceptée par le client" : "Proposition refusée par le client" }).returning();
    await notifyTeam(tx, thread, "message", `proposal:${event.id}`);
    await notifyAgendaClient(tx, threadId, `event:${event.id}`);
    return { ok: true };
  });
}
