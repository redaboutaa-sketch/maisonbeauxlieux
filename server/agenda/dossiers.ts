import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { agendaDossiers, agendaEvents, agendaOccupations, agendaSessions, planningAlerts, planningDecisions, siteContent, supportThreads } from "@shared/schema";
import { LAUNCH_OFFER_KEY, launchOfferHidden } from "@shared/tarif";
import { appointmentInput, dateKey, durationFits, edgeMargins, formulas, margins, parisLocal, type Appointment, fundingStates, keys, money, rentalForm, rentalQuoteInput, scheduleGapLabels, shortSpaceName, scheduleGaps, slotInput, trainingForm, type AgendaQuote, type Slot } from "@shared/agenda";
import { db } from "../db";
import { mailHealth } from "../support/mail";
import { createSupportThread, digest, limit, notifyTeam, SupportError, threadScopeFor, type Actor, type Tx } from "../support/service";
import { permissionsFor, readSettings, type Permissions } from "../planning/permissions";
import { appointmentCovers, checkConflict, checkSchedule, clientWindow, lockRooms, rentalExtent, roomConfiguration, validSlot, type Executor } from "./rooms";
import { taxConfig } from "../tarif/tax";
import { fromCents, toCents, vatFromHt, type TaxBreakdown } from "@shared/vat";
import { confirmedSeats, normalizedPrice, notifyAgendaClient, priceTraining, quoteWithFingerprint, snapshot, type Session } from "./sessions";
import { queueReviewInvitation } from "../reviews/invitations";
import { adjustForfaitUse, releaseForfaitUse, useForfait } from "../planning/credit";
import { holdRental } from "../payment/service";
import { afterDossierChange } from "../payment/settlement";
import { paymentConfig } from "../payment/config";

/** Libellé de l'achat (Checkout, Dashboard) : espace, format et créneau, sans donnée personnelle. */
function paymentLabel(row: Dossier, quote: { title?: string | null; duration?: string | null }, slot: Slot) {
  const day = parisLocal(new Date(slot.start));
  return `Location ${quote.title ?? "espace"} · ${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)} ${day.slice(11, 16)}–${parisLocal(new Date(slot.end)).slice(11, 16)}${quote.duration ? ` (${quote.duration})` : ""}`.slice(0, 200);
}

type Dossier = typeof agendaDossiers.$inferSelect;
type Rental = z.infer<typeof rentalQuoteInput>;
const live = ["received", "review", "incomplete", "waitlist", "confirmed", "proposed", "payment"];
/** payment : location acceptée sous réserve du paiement en ligne (option temporaire exclusive, confirmée par le serveur après paiement). */
const desired = ["review", "incomplete", "waitlist", "confirmed", "refused", "cancelled", "completed", "proposed", "payment"] as const;
export const agreementInput = z.object({
  date: dateKey, channel: z.enum(["phone", "email", "onsite", "other"]), note: z.string().trim().min(4).max(300),
}).strict();
export const decisionInput = z.object({
  status: z.enum(desired).optional(), fundingStatus: z.enum(keys(fundingStates)).optional(),
  /** Message visible par le demandeur (historique client). */
  reason: z.string().trim().max(700).optional(), proposal: slotInput.optional(),
  price: money.optional(), priceReason: z.string().trim().max(400).optional(), scheduleReason: z.string().trim().max(400).optional(),
  /** Jour « sur rendez-vous » (D1) : accord daté du client, canal et plage convenue (couvrant le créneau et ses marges). */
  appointment: appointmentInput.optional(),
  /** Confirmation réglée par un forfait du client (identifiant du forfait) : débit à la confirmation, aucun montant. */
  forfait: z.number().int().positive().optional(),
  /** Clé d'idempotence de la décision (double clic, nouvelle tentative réseau). */
  key: z.string().uuid().optional(),
  /** Version lue par l'équipe (updatedAt du dossier) : refus si le dossier a changé entre-temps. */
  version: z.string().max(40).optional(),
  /** Motif interne, jamais renvoyé au client ni envoyé par e-mail. */
  internalReason: z.string().trim().max(700).optional(),
  /** Accord daté du client pour un montant différent (D3). */
  agreement: agreementInput.optional(),
  /** Proposition : acceptée par le client, elle passe en « paiement attendu » au lieu d'être confirmée directement. */
  payOnline: z.boolean().optional(),
}).strict().refine(data => data.status || data.fundingStatus);

/** Validation humaine d'un créneau : note de rendez-vous (D1) ou dérogation (désactivée tant qu'elle n'est pas validée). */
export type HumanCheck = { derogation?: string; appointment?: Appointment; retro?: boolean | "any" };

/** Dossier saisi après coup (suivi) : réservation passée enregistrée par la direction ou le responsable planning. */
export const isRetro = (row: { form?: unknown } | null | undefined) => Boolean((row?.form as { retro?: unknown } | null | undefined)?.retro);

/** État des règles pour un créneau, affiché à l'équipe avant une confirmation ou une proposition (aucune écriture). */
export async function slotRules(store: Executor, spaceId: number, slot: Slot, retro: boolean | "any" = false) {
  const { policy } = await roomConfiguration(store, spaceId);
  let open: string;
  try { open = checkSchedule(policy, slot, new Date(), retro); } catch (error) { open = error instanceof SupportError && /délai/.test(error.message) ? "lead" : error instanceof SupportError && /pas de/.test(error.message) ? "step" : "past"; }
  const gaps = scheduleGaps(policy);
  const state = gaps.length ? "incomplete" : open === "available" ? "checked" : open;
  return { state: state as "checked" | "incomplete" | "appointment" | "outside" | "lead" | "step" | "past" | "unknown",
    gaps: gaps.map(g => scheduleGapLabels[g]), derogation: (await readSettings(store)).rulesDerogation };
}

export async function assessRental(store: Executor, input: Rental, slot: Slot, committing = false, excludeThread?: string, human: HumanCheck = {}, originated = false): Promise<AgendaQuote> {
  const { room, policy } = await roomConfiguration(store, input.spaceId);
  if (!room.isActive) throw new SupportError(404, "Cet espace n’est plus disponible.");
  // Offre de lancement retirée à la bascule de grille : jamais cumulée avec la grille en vigueur.
  if (input.offer === "lancement" && !committing) { // nouveaux devis et dépôts ; une demande déjà reçue reste traitée par l’équipe
    const [flag] = await store.select({ value: siteContent.value }).from(siteContent)
      .where(and(eq(siteContent.section, LAUNCH_OFFER_KEY.section), eq(siteContent.key, LAUNCH_OFFER_KEY.key)));
    if (launchOfferHidden(flag?.value)) throw new SupportError(409, "L’offre de lancement n’est plus proposée : le tarif en vigueur s’applique. Faites une demande sans l’offre.");
  }
  // Capacité totale : toutes les personnes présentes (professionnel·le, formateur·rice, assistant·e·s, client·e·s).
  if (policy?.capacity != null && input.guests > policy.capacity) {
    throw new SupportError(400, `Capacité dépassée : ${input.guests} personnes pour ${policy.capacity} au total dans cet espace (professionnel·le et intervenant·e·s compris).`);
  }
  const open = checkSchedule(policy, slot, new Date(), human.retro);
  const gaps = scheduleGaps(policy);
  // Dérogation aux règles : décision non validée, désactivée par défaut. Un motif seul ne suffit jamais.
  const derogation = committing && (human.derogation?.length ?? 0) >= 4 && (await readSettings(store)).rulesDerogation;
  if (open === "outside" && !derogation) {
    const day = new Date(`${parisLocal(slot.start).slice(0, 10)}T12:00:00Z`).getUTCDay();
    const windows = (policy?.openings ?? []).filter(o => o.day === day).map(o => clientWindow(policy, o)).map(w => `${w.start}–${w.end}`);
    const { before, after } = edgeMargins(policy);
    throw new SupportError(409, windows.length
      ? before || after ? `Hors des plages d’ouverture : avec la préparation (${before} min) et le nettoyage (${after} min), le créneau client doit tenir entre ${windows.join(" ou ")}.`
        : `Hors des horaires d’ouverture : le créneau doit tenir entre ${windows.join(" ou ")}.`
      : "Le créneau est hors des plages d’ouverture validées.");
  }
  if (committing && gaps.length && !derogation) {
    throw new SupportError(409, `Règles de l’espace à compléter (${gaps.map(g => scheduleGapLabels[g]).join(", ")}) : confirmation et proposition impossibles tant qu’elles ne sont pas renseignées. Un motif ne remplace pas ces règles.`, { gaps });
  }
  // D1 · Dimanche « sur rendez-vous » : jamais automatique. Accord daté, canal et plage convenue couvrant le créneau et ses marges.
  if (committing && open === "appointment" && !derogation) {
    if (!human.appointment) throw new SupportError(409, "Jour sur rendez-vous : indiquez le rendez-vous convenu avec le client (accord daté, canal et plage convenue).");
    if (!appointmentCovers(policy, slot, human.appointment)) {
      const { before, after } = margins(policy);
      throw new SupportError(409, `La plage convenue (${human.appointment.start}–${human.appointment.end}) doit couvrir le créneau client et ses marges (${before} min avant, ${after} min après).`);
    }
  }
  const complete = open === "available" && gaps.length === 0;
  // Postes individuels (réservation par poste ouverte) : à l'heure, nombre demandé ; autres formules et packs, salle entière.
  const { seats, wholeRoom } = await rentalExtent(store, policy, input);
  if (!originated) await checkConflict(store, room.id, slot, policy, { threadId: excludeThread, seats });
  const elapsed = (Date.parse(slot.end) - Date.parse(slot.start)) / 60_000;
  const rate = policy?.rates.find(r => r.formula === input.formula);
  if (committing && policy && policy.rates.length && !rate) throw new SupportError(400, `La formule « ${formulas[input.formula]} » n’est pas proposée pour cet espace.`);
  if (rate && !durationFits(rate, elapsed)) {
    throw new SupportError(400, rate.min === rate.max ? `La formule « ${formulas[input.formula]} » correspond à ${rate.min / 60} h consécutives de temps client.`
      : `Durée non conforme : ${rate.min} min minimum${rate.step ? `, puis par pas de ${rate.step} min` : ""}, ${rate.max} min au plus.`);
  }
  // Prix du catalogue uniquement : demi-journée et journée ; à l'heure seulement si une offre horaire est publiée (sinon tarif à valider ou forfait).
  let price = rate && !input.offer
    ? normalizedPrice(input.formula === "half_day" ? room.halfDayPrice : input.formula === "full_day" ? room.dayPrice : null)
    : null;
  let tax: TaxBreakdown | undefined;
  if (rate && !input.offer && input.formula === "hour" && policy?.hourlyOffer) {
    const cents = BigInt(normalizedPrice(room.hourlyPrice)!.replace(".", "")) * BigInt(elapsed) * BigInt(seats ?? 1);
    price = null;
    if (cents % BigInt(60) === BigInt(0)) {
      const exactCents = Number(cents / BigInt(60));
      // Tarif horaire HT (décision de la direction + taux confirmé) : TVA ajoutée une seule fois ; price = TTC à régler.
      const taxes = await taxConfig(store);
      if (taxes.hourlyHt && taxes.vatRateBp != null) {
        tax = { basis: "HT", ...vatFromHt(exactCents, taxes.vatRateBp) };
        price = fromCents(tax.ttcCents);
      } else price = fromCents(exactCents);
    }
  }
  // Pack d'heures : la salle entière est réglée en heures. Le tarif d'un poste ne s'applique pas ; sans pack, l'équipe valide le montant.
  if (wholeRoom && input.formula === "hour") { price = null; tax = undefined; }
  return quoteWithFingerprint({
    price, currency: "EUR", availability: complete ? "checked" : "unknown",
    title: shortSpaceName(room.name), duration: `${Math.floor(elapsed / 60)} h${elapsed % 60 ? ` ${elapsed % 60} min` : ""}`, dateSlots: [slot],
    variant: formulas[input.formula], ...(tax && { tax }), ...(seats != null && { seats }), ...(wholeRoom && { wholeRoom }),
  }, [room.id, input.formula, input.offer ?? null, input.guests, seats ?? null, ...(wholeRoom ? ["salle"] : [])]);
}

function receipt(reference: string, created: boolean) {
  const mail = mailHealth();
  return { reference, created, emailEnabled: mail.enabled && mail.smtpConfigured && mail.siteConfigured };
}

async function findRetry(tx: Tx, key: string, fingerprint: string) {
  const [thread] = await tx.select().from(supportThreads).where(eq(supportThreads.submissionKey, key));
  if (!thread) return null;
  if (thread.submissionHash !== fingerprint) throw new SupportError(409, "Cette référence d’envoi est déjà utilisée.");
  return { ...receipt(thread.reference, false), threadId: thread.id };
}

/** Dépôt par un compte connecté (application coworking) : demande rattachée au compte et marquée par sa provenance. */
export type SubmitReceipt = ReturnType<typeof receipt> & { threadId: string };
/** Demande déposée par un compte connecté : application, ou site quand l'adresse saisie est celle du compte (rattachée d'office). */
export type SubmitOrigin = { clientId: number; channel: "app" | "site"; extra?: Record<string, string | number | null> };
export async function submitAgenda(kind: "training", form: z.infer<typeof trainingForm>, ip: string): Promise<SubmitReceipt>;
export async function submitAgenda(kind: "rental", form: z.infer<typeof rentalForm>, ip: string, origin?: SubmitOrigin): Promise<SubmitReceipt>;
export async function submitAgenda(kind: "training" | "rental", form: z.infer<typeof trainingForm> | z.infer<typeof rentalForm>, ip: string, origin?: SubmitOrigin): Promise<SubmitReceipt> {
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
      // Applications déjà installées : leur récapitulatif d'une demande réglée par pack ne signale pas encore le pack.
      // Rien n'est à payer et la salle entière est réservée : ce récapitulatif reste accepté.
      if (form.pack && origin && quote.fingerprint !== form.quote && (await assessRental(tx, { ...form, pack: undefined }, slot)).fingerprint === form.quote) {
        quote = { ...quote, fingerprint: form.quote };
      }
      context = { spaceId: form.spaceId, label: quote.title };
      record = { kind: "rental", spaceId: form.spaceId, current: slot,
        form: { formula: form.formula, offer: form.offer ?? null, use: form.use, guests: form.guests, needs: form.needs || null, organisation: form.organisation || null,
          ...(quote.seats != null && { seats: quote.seats }),
          ...(origin ? { channel: origin.channel, ...origin.extra } : {}) } };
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
      message: form.message || `${title} pour ${quote.title}.`, clientId: origin?.clientId, source: form.source,
    });
    if (!created.created) return { ...receipt(created.thread.reference, false), threadId: created.thread.id };
    await limit(tx, "agenda-network", ip, 12, 30 * 60_000);
    await limit(tx, "agenda-address", form.email, 6, 3600_000);
    await tx.insert(agendaDossiers).values({ ...record, threadId: created.thread.id, snapshot: snapshot(quote) });
    await tx.insert(agendaEvents).values({ threadId: created.thread.id, sessionId: record.sessionId, spaceId: record.spaceId, field: "status", to: record.status ?? "received" });
    return { ...receipt(created.thread.reference, true), threadId: created.thread.id };
  });
}

const threadScope = threadScopeFor;

/** Montants retirés côté serveur pour les rôles qui ne doivent pas les voir (D8), y compris dans l'historique. */
export function withoutAmounts<T extends { snapshot?: unknown; proposalQuote?: unknown; validatedPrice?: unknown; validatedReason?: unknown; events?: unknown }>(dossier: T): T {
  // Montant et décomposition HT / TVA / TTC retirés ensemble.
  const strip = (quote: unknown) => quote && typeof quote === "object" ? { ...quote, price: null, tax: undefined, priceHidden: true } : quote;
  const events = Array.isArray(dossier.events) ? dossier.events.map((event: { data?: Record<string, unknown> | null }) => {
    if (!event.data) return event;
    const { price: _p, priceReason: _r, catalogPrice: _c, agreedPrice: _a, debitedHours: _h, ...data } = event.data;
    return { ...event, data: { ...data, ...(data.proposal && typeof data.proposal === "object" ? { proposal: data.proposal } : {}) } };
  }) : dossier.events;
  return { ...dossier, snapshot: strip(dossier.snapshot), proposalQuote: strip(dossier.proposalQuote), validatedPrice: null, validatedReason: null, amountsHidden: true, events };
}

export const versionOf = (row: { updatedAt: Date }) => row.updatedAt.toISOString();
export function checkVersion(row: { updatedAt: Date }, version?: string) {
  if (version && version !== versionOf(row)) {
    throw new SupportError(409, "Le dossier a changé depuis l’ouverture de la fiche. Actualisez-la avant de décider.", { stale: true, version: versionOf(row) });
  }
}

/**
 * Idempotence : à appeler après le verrou du fil. Un rejeu identique renvoie le résultat enregistré sans effet ;
 * la même clé avec un contenu différent est refusée.
 */
export async function replayed(tx: Tx, key: string | undefined, threadId: string, action: string, payload: unknown) {
  if (!key) return null;
  const fingerprint = digest(JSON.stringify([threadId, action, payload]));
  const [previous] = await tx.select().from(planningDecisions).where(eq(planningDecisions.key, key));
  if (!previous) return { fingerprint, done: null as Record<string, unknown> | null };
  if (previous.fingerprint !== fingerprint || previous.threadId !== threadId) throw new SupportError(409, "Cette décision a déjà été utilisée pour une autre action.");
  return { fingerprint, done: { ...(previous.result ?? {}), replay: true } };
}
export async function recordDecision(tx: Tx, key: string | undefined, fingerprint: string | undefined, threadId: string, action: string, actorId: number, result: Record<string, unknown>) {
  if (!key || !fingerprint) return;
  await tx.insert(planningDecisions).values({ key, threadId, actorId, action, fingerprint, result });
}

export async function raiseAlert(tx: Tx, threadId: string, kind: string, message: string, data: Record<string, unknown> = {}) {
  await tx.insert(planningAlerts).values({ threadId, kind, message, data });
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
    // Seuls les champs destinés au client : jamais data (motif interne, accord, prix de décision).
    return { ...dossier, validatedReason: undefined, reference: thread.reference, session,
      events: events.filter(event => ["status", "funding", "slot", "reschedule", "payment"].includes(event.field))
        .map(({ id, field, from, to, at, reason }) => ({ id, field, from, to, at, reason })) };
  }
  const perms = await permissionsFor(actor);
  const detail = { ...dossier, session, events, reference: thread.reference, name: thread.name, email: thread.email, phone: thread.phone, assignee: thread.assigneeId,
    version: versionOf(dossier) };
  return perms.amounts ? detail : withoutAmounts(detail);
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
  const perms = await permissionsFor(actor);
  const visible = perms.amounts ? rows : rows.map(row => ({ ...row, snapshot: { ...row.snapshot, price: null } }));
  return { rows: visible.slice(0, 25), more: rows.length > 25 };
}

/** Demande enregistrée, relue pour un devis : mêmes formule, postes et pack partout (confirmation, déplacement, régularisation). */
export function rentalFields(row: Pick<Dossier, "form" | "spaceId">, slot: Slot, change: { spaceId?: number; pack?: boolean } = {}): Rental {
  return { spaceId: change.spaceId ?? row.spaceId!, slot, formula: row.form.formula as Rental["formula"], guests: Number(row.form.guests), offer: row.form.offer === "lancement" ? "lancement" : undefined,
    ...(typeof row.form.seats === "number" && { seats: row.form.seats }), ...((change.pack || row.form.forfaitWish) && { pack: true }) };
}
/** Étendue réellement confirmée (postes, ou salle entière), enregistrée au dossier : c'est elle que lisent le planning et les disponibilités. */
export function confirmedExtent(form: Dossier["form"], quote: Pick<AgendaQuote, "seats">, pack = false): Dossier["form"] {
  const { seats: _seats, ...rest } = form;
  return { ...rest, ...(quote.seats != null && { seats: quote.seats }), ...(pack && { forfaitWish: 1 }) };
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
  // Paiement attendu : la suite dépend de l'état réel du paiement (confirmation par le serveur, retrait de l'option depuis Paiements).
  if (row.status === "payment") throw new SupportError(409, "Un paiement en ligne est attendu pour cette demande : retirez d’abord l’option depuis « Paiements » (la session Stripe est close avant toute libération).");
  if (next === "payment" && (row.kind !== "rental" || !["received", "review"].includes(row.status))) throw new SupportError(409, "Ce changement d’état n’est pas autorisé.");
  if (!live.includes(row.status) || (row.status === "confirmed" && !["cancelled", "completed"].includes(next))
      || (row.status !== "confirmed" && next === "completed")
      || (row.kind === "interest" && ["confirmed", "waitlist", "proposed", "completed"].includes(next))
      || (row.kind !== "rental" && next === "proposed") || (row.kind === "rental" && ["incomplete", "waitlist"].includes(next))
      || (row.status === "proposed" && next === "confirmed")) throw new SupportError(409, "Ce changement d’état n’est pas autorisé.");
}

export async function decideDossier(threadId: string, actor: Actor, form: z.infer<typeof decisionInput>) {
  const result = await db.transaction(async tx => {
    const initial = await authorized(tx, threadId, actor);
    const perms = await permissionsFor(actor, tx);
    // Lock order: session, shared thread, dossier, room. Session edits also lock before
    // updating any of their dossiers. Decisions for the same room serialize.
    let session: Session | undefined;
    if (initial.dossier.sessionId) [session] = await tx.select().from(agendaSessions).where(eq(agendaSessions.id, initial.dossier.sessionId)).for("update");
    await tx.select({ id: supportThreads.id }).from(supportThreads).where(eq(supportThreads.id, threadId)).for("update");
    const { thread: owner } = await authorized(tx, threadId, actor);
    const { key, version, ...payload } = form;
    const replay = await replayed(tx, key, threadId, "decision", payload);
    if (replay?.done) return replay.done;
    const [row] = await tx.select().from(agendaDossiers).where(eq(agendaDossiers.threadId, threadId)).for("update");
    checkVersion(row, version);
    const next = form.status ?? row.status;
    validateTransition(row, next);
    if (next !== row.status) {
      if (next === "cancelled" && row.status === "confirmed" && !perms.cancelConfirmed) throw new SupportError(403, "L’annulation d’une réservation confirmée est réservée au responsable planning et à la direction.");
      if ((next === "confirmed" || next === "payment") && perms.confirm === "never") throw new SupportError(403, "Votre rôle ne permet pas de confirmer : proposez le créneau ou transmettez au responsable planning.");
      if (next === "payment" && (form.forfait != null || isRetro(row))) throw new SupportError(400, "Une réservation réglée par forfait ou saisie a posteriori ne passe pas par le paiement en ligne.");
    }
    if (!perms.manualPrice && (form.price != null || form.priceReason || form.scheduleReason || form.agreement)) {
      throw new SupportError(403, "Les montants manuels, dérogations et accords tarifaires relèvent du responsable planning.");
    }
    const now = new Date();
    const changes: Partial<typeof agendaDossiers.$inferInsert> = {};
    let outcome: Record<string, unknown> = { ok: true };
    if (next !== row.status || next === "proposed") {
      if (["refused", "cancelled", "proposed"].includes(next) && (!form.reason || form.reason.length < 4)) throw new SupportError(400, "Précisez le motif qui sera visible par le demandeur.");
      if (row.kind === "training" && next === "confirmed") {
        if (!session || session.status !== "published" || session.firstAt <= now) throw new SupportError(409, "Session non ouverte à la confirmation.");
        if (await confirmedSeats(tx, session.id) >= session.capacity) throw new SupportError(409, "Cette session est complète.");
        if (perms.confirm === "catalog" && row.snapshot.price == null) throw new SupportError(403, "Tarif à confirmer : transmettez au responsable planning.");
      }
      let agreement: z.infer<typeof agreementInput> | undefined;
      let catalogPrice: string | null | undefined;
      let forfaitTrace: Record<string, unknown> | undefined;
      if (row.kind === "rental" && ["confirmed", "proposed", "cancelled", "payment"].includes(next)) {
        await lockRooms(tx, [row.spaceId]);
        if (next === "cancelled") {
          const released = await tx.update(agendaOccupations).set({ releasedAt: now }).where(and(eq(agendaOccupations.threadId, threadId), isNull(agendaOccupations.releasedAt)))
            .returning({ id: agendaOccupations.id, start: agendaOccupations.startsAt, end: agendaOccupations.endsAt });
          outcome = { ok: true, released: released.map(r => ({ id: r.id, start: r.start.toISOString(), end: r.end.toISOString() })) };
          // Forfait : restitution avant le début ; après le début, consommation conservée (correction de la direction seulement).
          const credit = await releaseForfaitUse(tx, { threadId, actorId: actor.id, reason: form.internalReason, now });
          if (credit) { outcome = { ...outcome, forfait: credit }; forfaitTrace = credit; }
        } else {
          const slot = next === "proposed" ? form.proposal && validSlot(form.proposal) : row.current;
          if (!slot) throw new SupportError(400, "Renseignez le début et la fin du créneau.");
          // Saisie rétroactive : confirmation d'un créneau passé, réservée à la direction et au responsable planning.
          // Gestion rétroactive habilitée (réglage de la direction) : plus de limite d'ancienneté pour un dossier saisi après coup.
          const retro = next === "confirmed" && isRetro(row) ? (perms.retroManage ? "any" as const : true) : false;
          if (retro && !perms.retroactive && !perms.retroManage) throw new SupportError(403, "Une réservation rétroactive est confirmée par le responsable planning ou la direction.");
          const quote = await assessRental(tx, rentalFields(row, slot, { pack: form.forfait != null }), slot, true, threadId, { derogation: form.scheduleReason, appointment: form.appointment, retro }).catch(error => {
            if ((next === "confirmed" || next === "payment") && perms.confirm === "catalog" && error instanceof SupportError && error.status === 409 && !/chevauche/.test(error.message)) {
              throw new SupportError(403, "L’accueil confirme seulement une demande conforme aux règles de l’espace et au prix catalogue. Proposez le créneau ou transmettez au responsable planning.");
            }
            throw error;
          });
          catalogPrice = quote.price;
          if (next !== "proposed") changes.form = confirmedExtent(row.form, quote, form.forfait != null);
          if (form.forfait != null) {
            if (next !== "confirmed" || !["direction", "planning"].includes(perms.role)) throw new SupportError(403, "Le règlement par forfait est confirmé par le responsable planning ou la direction.");
            if (form.price != null || form.agreement) throw new SupportError(400, "Une réservation réglée par forfait ne porte pas de montant.");
            const used = await useForfait(tx, { threadId, bookingId: form.forfait, clientId: owner.clientId, spaceId: row.spaceId!, slot, actorId: actor.id, now });
            forfaitTrace = used;
            changes.validatedPrice = "0.00";
            changes.validatedReason = `Réglée par forfait (${used.minutes} min débitées)`;
            await occupy(tx, row, slot);
          } else {
          const acceptedPrice = form.price != null ? normalizedPrice(form.price) : quote.price;
          if (acceptedPrice == null) throw new SupportError(400, "Le tarif doit être validé avant confirmation ou contre-proposition.");
          if (form.price != null && acceptedPrice !== quote.price && (!form.priceReason || form.priceReason.length < 4)) throw new SupportError(400, "Motivez le montant validé hors des règles de prix.");
          if ((next === "confirmed" || next === "payment") && row.snapshot.price !== acceptedPrice) {
            // D3 : exception tarifaire seulement si la direction l'a activée et avec un accord daté du client.
            if (!perms.priceException || !form.agreement) throw new SupportError(409, "Le montant diffère de la demande initiale. Soumettez d’abord une proposition au client.");
            agreement = form.agreement;
          }
          if ((next === "confirmed" || next === "payment") && perms.confirm === "catalog" && (quote.availability !== "checked" || form.scheduleReason || acceptedPrice !== quote.price || row.snapshot.price !== quote.price)) {
            throw new SupportError(403, "L’accueil confirme seulement une demande conforme aux règles de l’espace et au prix catalogue. Proposez le créneau ou transmettez au responsable planning.");
          }
          // Renvoi d'une proposition identique (même créneau, même montant) : aucun nouvel événement ni e-mail.
          if (next === "proposed" && row.status === "proposed" && row.proposal?.start === slot.start && row.proposal?.end === slot.end
              && row.proposalQuote?.price === acceptedPrice && (await activeProposalEvent(tx, threadId, false))?.reason === (form.reason ?? null)) {
            await recordDecision(tx, key, replay?.fingerprint, threadId, "decision", actor.id, { ok: true, unchanged: true });
            return { ok: true, unchanged: true };
          }
          changes.validatedPrice = acceptedPrice;
          changes.validatedReason = form.priceReason || null;
          if (next === "proposed") {
            if (form.payOnline && !paymentConfig().enabled) throw new SupportError(409, "Le paiement en ligne n’est pas ouvert : proposez le créneau sans paiement en ligne.");
            changes.proposal = slot;
            changes.proposalQuote = { ...snapshot(quote), price: acceptedPrice };
          } else if (next === "payment") {
            if (agreement) throw new SupportError(400, "Un montant convenu hors catalogue se confirme directement, sans paiement en ligne.");
            const order = await holdRental(tx, { threadId, clientId: owner.clientId, spaceId: row.spaceId!, slot, price: acceptedPrice, tax: (changes.proposalQuote ?? row.snapshot).tax, formula: String(row.form.formula ?? ""),
              label: paymentLabel(row, quote, slot), actorId: actor.id, now });
            outcome = { ...outcome, payment: { order: order.id, reference: order.reference, holdUntil: order.holdUntil?.toISOString() } };
          } else {
            await occupy(tx, row, slot);
          }
          }
        }
      }
      // Formation confirmée : le montant de la demande devient le montant validé (base d'un règlement éventuel).
      if (row.kind === "training" && next === "confirmed" && row.validatedPrice == null && row.snapshot.price != null) changes.validatedPrice = row.snapshot.price;
      if (next === "completed") {
        const ended = row.kind === "rental" && row.current ? new Date(row.current.end) <= now : session?.status === "completed";
        if (!ended) throw new SupportError(409, "Marquez une expérience terminée seulement après sa réalisation.");
        changes.completedAt = now;
      }
      if (next !== "proposed") { changes.proposal = null; changes.proposalQuote = null; }
      changes.status = next;
      const [event] = await tx.insert(agendaEvents).values({
        threadId, actorId: actor.id, sessionId: row.sessionId, spaceId: row.spaceId, field: "status", from: row.status, to: next,
        reason: form.reason, data: { ...(form.payOnline && next === "proposed" ? { payOnline: true } : {}), ...(outcome.payment ? { payment: outcome.payment } : {}), scheduleReason: form.scheduleReason, appointment: form.appointment, priceReason: form.priceReason, proposal: changes.proposal, price: changes.validatedPrice,
          // D3 : montant catalogue et montant convenu distingués (auteur = actorId, date = createdAt de l'événement).
          ...(catalogPrice !== undefined && changes.validatedPrice !== undefined && catalogPrice !== changes.validatedPrice ? { catalogPrice, agreedPrice: changes.validatedPrice } : {}),
          internalReason: form.internalReason || undefined, agreement, ...(outcome.released ? { released: outcome.released } : {}), ...(forfaitTrace ? { forfait: forfaitTrace } : {}) },
      }).returning();
      await notifyAgendaClient(tx, threadId, `event:${event.id}`);
      if (next === "completed" && !isRetro(row)) await queueReviewInvitation(tx, row, now);
      outcome = { ...outcome, event: event.id };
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
    await recordDecision(tx, key, replay?.fingerprint, threadId, "decision", actor.id, outcome);
    return outcome;
  });
  // Réservation annulée, terminée ou montant modifié : un règlement en ligne devenu obsolète est clos (session Stripe expirée).
  await afterDossierChange(threadId);
  return result;
}

/** Version active d'une proposition : identifiant de l'événement qui l'a émise (une proposition remplacée devient caduque). */
export async function activeProposalEvent(store: Executor, threadId: string, move: boolean) {
  const [event] = await store.select().from(agendaEvents)
    .where(and(eq(agendaEvents.threadId, threadId), eq(agendaEvents.field, move ? "reschedule" : "status"), eq(agendaEvents.to, "proposed")))
    .orderBy(desc(agendaEvents.id)).limit(1);
  return event;
}

export async function answerProposal(threadId: string, actor: Actor, proposalKey: string, accept: boolean) {
  const result = await db.transaction(async tx => {
    await tx.select({ id: supportThreads.id }).from(supportThreads).where(eq(supportThreads.id, threadId)).for("update");
    const { thread } = await authorized(tx, threadId, actor);
    const [row] = await tx.select().from(agendaDossiers).where(eq(agendaDossiers.threadId, threadId)).for("update");
    const move = row.status === "confirmed" && Boolean(row.proposal);
    const proposalEvent = await activeProposalEvent(tx, threadId, move);
    if (row.kind !== "rental" || (row.status !== "proposed" && !move) || !row.proposal || !row.proposalQuote?.price || String(proposalEvent?.id) !== proposalKey) {
      throw new SupportError(409, "Cette proposition n’est plus active. Actualisez le dossier.");
    }
    // D4 : une proposition est valable 72 heures depuis son émission ; au-delà, elle ne peut plus être acceptée.
    if (Date.now() >= proposalEvent.at.getTime() + 72 * 3600_000) {
      throw new SupportError(409, "Cette proposition a expiré. L’équipe revient vers vous avec une nouvelle proposition.");
    }
    const target = row.proposal as Slot & { spaceId?: number };
    const targetSpace = target.spaceId ?? row.spaceId!;
    await lockRooms(tx, [row.spaceId, targetSpace]);
    const now = new Date();
    let conflict: string | null = null;
    // Étendue acceptée (postes ou salle entière), enregistrée avec l'occupation.
    let form = row.form;
    if (accept) {
      const data = proposalEvent.data as { scheduleReason?: string; appointment?: Appointment };
      try {
        const quote = await assessRental(tx, rentalFields(row, target, { spaceId: targetSpace }), target, true, threadId, { derogation: data.scheduleReason, appointment: data.appointment });
        form = confirmedExtent(row.form, quote);
      } catch (error) {
        if (!(error instanceof SupportError) || error.status !== 409) throw error;
        conflict = error.message;
      }
    }
    if (conflict) {
      // Le créneau a été pris entre-temps : on conserve l'occupation de l'autre dossier, on trace et on alerte, puis on répond 409.
      const fallback = move ? "confirmed" : "review";
      await tx.update(agendaDossiers).set({ status: fallback, updatedAt: now, proposal: null, proposalQuote: null, ...(move ? {} : { validatedPrice: null }) })
        .where(eq(agendaDossiers.threadId, threadId));
      const message = move
        ? "Le nouveau créneau n’est plus disponible : votre réservation actuelle est conservée. L’équipe revient vers vous."
        : "Ce créneau n’est plus disponible. Votre demande repasse en étude ; l’équipe revient vers vous.";
      const [event] = await tx.insert(agendaEvents).values({ threadId, actorId: actor.id, spaceId: targetSpace, field: move ? "reschedule" : "status",
        from: "proposed", to: move ? "conflict" : "review", reason: message, data: { internalReason: conflict, proposal: target } }).returning();
      await raiseAlert(tx, threadId, move ? "move_conflict" : "proposal_conflict",
        `${thread.reference} : acceptation impossible, ${move ? "réservation actuelle conservée" : "dossier remis en étude"} (${conflict})`, { event: event.id, proposal: target });
      await notifyTeam(tx, thread, "message", `proposal:${event.id}`);
      await notifyAgendaClient(tx, threadId, `event:${event.id}`);
      return { conflict: message };
    }
    if (move) {
      // Forfait : seule la différence de durée est débitée (solde vérifié, sinon 409 et réservation actuelle conservée) ou restituée.
      const credit = accept ? await adjustForfaitUse(tx, { threadId, slot: target, spaceId: targetSpace, actorId: actor.id, ref: `proposal-${proposalEvent.id}`, now }) : null;
      if (accept) {
        await tx.update(agendaOccupations).set({ releasedAt: now }).where(and(eq(agendaOccupations.threadId, threadId), isNull(agendaOccupations.releasedAt)));
        await occupy(tx, { ...row, spaceId: targetSpace }, target);
      }
      const current = accept ? { start: target.start, end: target.end } : row.current;
      await tx.update(agendaDossiers).set({ updatedAt: now, proposal: null, proposalQuote: null,
        ...(accept ? { form, current, spaceId: targetSpace, validatedPrice: credit ? row.validatedPrice : row.proposalQuote.price } : {}) }).where(eq(agendaDossiers.threadId, threadId));
      const [event] = await tx.insert(agendaEvents).values({ threadId, actorId: actor.id, spaceId: targetSpace, field: accept ? "slot" : "reschedule",
        from: accept ? `${row.current?.start}/${row.current?.end}` : "proposed", to: accept ? `${target.start}/${target.end}` : "refused",
        reason: accept ? "Déplacement accepté par le client" : "Déplacement refusé par le client : la réservation actuelle est conservée",
        data: { mode: "proposal", previous: row.current, previousSpace: row.spaceId, next: target, nextSpace: targetSpace } }).returning();
      if (thread.spaceId !== targetSpace && accept) await tx.update(supportThreads).set({ spaceId: targetSpace }).where(eq(supportThreads.id, threadId));
      await notifyTeam(tx, thread, "message", `proposal:${event.id}`);
      await notifyAgendaClient(tx, threadId, `event:${event.id}`);
      return { ok: true };
    }
    const payOnline = accept && Boolean((proposalEvent.data as { payOnline?: boolean } | null)?.payOnline);
    if (payOnline && !paymentConfig().enabled) throw new SupportError(409, "Le paiement en ligne est momentanément indisponible : l’équipe revient vers vous pour confirmer ce créneau.");
    let payment: Record<string, unknown> | undefined;
    if (payOnline) {
      // Proposition « à régler en ligne » : option temporaire et paiement attendu, confirmation par le serveur après paiement.
      const order = await holdRental(tx, { threadId, clientId: thread.clientId, spaceId: row.spaceId!, slot: row.proposal, price: row.proposalQuote.price!, tax: row.proposalQuote.tax,
        formula: String(row.form.formula ?? ""), label: paymentLabel(row, row.proposalQuote, row.proposal), actorId: actor.id, now });
      payment = { order: order.id, reference: order.reference, holdUntil: order.holdUntil?.toISOString() };
    } else if (accept) await occupy(tx, row, row.proposal);
    const next = payOnline ? "payment" : accept ? "confirmed" : "review";
    await tx.update(agendaDossiers).set({ status: next, updatedAt: now, form, current: accept ? row.proposal : row.current,
      proposal: null, proposalQuote: null, validatedPrice: accept ? row.proposalQuote.price : null,
    }).where(eq(agendaDossiers.threadId, threadId));
    const [event] = await tx.insert(agendaEvents).values({ threadId, actorId: actor.id, spaceId: row.spaceId, field: "status", from: "proposed", to: next,
      reason: payOnline ? "Proposition acceptée par le client : paiement en ligne attendu" : accept ? "Proposition acceptée par le client" : "Proposition refusée par le client",
      ...(payment ? { data: { payment } } : {}) }).returning();
    await notifyTeam(tx, thread, "message", `proposal:${event.id}`);
    await notifyAgendaClient(tx, threadId, `event:${event.id}`);
    return { ok: true };
  });
  await afterDossierChange(threadId);
  if ("conflict" in result) throw new SupportError(409, result.conflict as string);
  return result;
}
