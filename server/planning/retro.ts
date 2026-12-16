// Gestion rétroactive des réservations (administration) : confirmer, corriger, réaliser, régler, annuler ou clôturer une
// location dont le créneau est passé. Décision de la direction « Gestion rétroactive des réservations » (désactivée par défaut) :
// direction habilitée dès l'activation, responsable planning sur permission nominative, jamais l'accueil ni un client.
//
// Règles tenues ici, côté serveur :
// - les dates techniques ne sont jamais antidatées : l'événement porte la date réelle de l'opération ; la prestation garde
//   son créneau ; un règlement porte sa date réelle de réception (déclarée) ;
// - aucune notification automatique (ni e-mail de statut, ni invitation à payer, ni demande d'avis) ; option explicite
//   « Informer le client » avec un message propre à une prestation passée, idempotent ;
// - confirmation ≠ paiement : la situation du règlement est déclarée (non reçu, reçu, forfait, aucun, à vérifier) ;
//   aucune transaction Stripe n'est créée ni déclenchée ;
// - conflits signalés explicitement, jamais résolus en déplaçant ou annulant une autre réservation ; passer outre est
//   réservé à la direction, avec justification tracée ;
// - forfait : éligibilité appréciée à la date de la prestation (achat antérieur, validité), solde jamais négatif, un seul débit.
import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { agendaDossiers, agendaEvents, agendaOccupations, bookings, creditUses, creditValidity, paymentSettlements, spaces, supportThreads } from "@shared/schema";
import { agendaId, appointmentInput, dateKey, formulas, keys, money, parisLocal, scheduleGapLabels, scheduleGaps, shortSpaceName, slotInput, type Slot } from "@shared/agenda";
import { retroActions, retroMotives, retroSettlementModes, type RetroAction } from "@shared/retro";
import { db } from "../db";
import { notifyClient, queueSupportMail, SupportError, threadScopeFor, type Actor, type Tx } from "../support/service";
import { agreementInput, assessRental, checkVersion, recordDecision, replayed, slotRules, versionOf } from "../agenda/dossiers";
import { findConflicts, lockRooms, roomConfiguration, validSlot } from "../agenda/rooms";
import { normalizedPrice } from "../agenda/sessions";
import { adjustForfaitUse, releaseForfaitUse, useForfait } from "./credit";
import { today } from "./balance";
import { permissionsFor, readSettings, type Permissions } from "./permissions";
import { explain } from "./actions";
import { afterDossierChange, manualMethods } from "../payment/settlement";
import { centsOf, settlementState } from "../payment/settlement-state";

const settlementInput = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("unpaid") }).strict(),
  z.object({ mode: z.literal("received"), amount: money, method: z.enum(keys(manualMethods)), receivedOn: dateKey }).strict(),
  z.object({ mode: z.literal("forfait"), bookingId: agendaId }).strict(),
  z.object({ mode: z.literal("none"), justification: z.string().trim().min(4).max(400) }).strict(),
  z.object({ mode: z.literal("verify") }).strict(),
]);

export const retroInput = z.object({
  key: z.string().uuid(), version: z.string().max(40).optional(),
  action: z.enum(keys(retroActions)),
  motive: z.enum(keys(retroMotives)), comment: z.string().trim().max(700).optional(),
  /** Confirmation explicite de l'opérateur (case « Je confirme cette régularisation »). */
  confirmed: z.literal(true),
  spaceId: agendaId.optional(), slot: slotInput.optional(),
  price: money.optional(), priceReason: z.string().trim().max(400).optional(), agreement: agreementInput.optional(),
  scheduleReason: z.string().trim().max(400).optional(), appointment: appointmentInput.optional(),
  /** Passer outre un conflit historique : direction seulement, justification obligatoire. */
  conflictReason: z.string().trim().max(400).optional(),
  /** Confirmer et marquer la prestation comme réalisée dans la même opération. */
  completed: z.boolean().optional(),
  settlement: settlementInput.optional(),
  /** Annulation après le début d'une réservation réglée par forfait : restituer les heures (direction seulement). */
  restoreForfait: z.boolean().optional(),
  /** Message visible par le client dans son espace (annulation, clôture). */
  clientMessage: z.string().trim().max(700).optional(),
  /** « Informer le client de cette régularisation » : désactivé par défaut. */
  notify: z.boolean().default(false),
}).strict();
export type RetroInput = z.infer<typeof retroInput>;

const live = ["received", "review", "proposed"];
const isPast = (slot: Slot | null | undefined, now: Date) => Boolean(slot && Date.parse(slot.start) <= now.getTime());

/** Contrôle d'accès commun : réglage de la direction actif et habilitation de la personne (jamais l'accueil, jamais un client). */
export function requireRetro(actor: Actor, perms: Permissions, enabled: boolean) {
  if (actor.mode === "client") throw new SupportError(403, "Accès réservé à l’équipe.");
  if (!enabled) throw new SupportError(403, "La gestion rétroactive des réservations n’est pas activée par la direction (Équipe et accès › Décisions de la direction).");
  if (!perms.retroManage) throw new SupportError(403, "La gestion rétroactive est réservée à la direction et aux responsables planning habilités par la direction.");
}

async function context(store: typeof db | Tx, actor: Actor, threadId: string) {
  const [found] = await store.select({ d: agendaDossiers, t: supportThreads }).from(agendaDossiers).innerJoin(supportThreads, eq(supportThreads.id, agendaDossiers.threadId))
    .where(and(eq(agendaDossiers.threadId, threadId), threadScopeFor(actor)));
  if (!found) throw new SupportError(404, "Dossier introuvable.");
  if (found.d.kind !== "rental") throw new SupportError(409, "La gestion rétroactive concerne les locations d’espace.");
  return found;
}

/** Forfait utilisable pour une prestation passée : acquis avant la prestation et valable à sa date (jamais de date d'achat modifiée). */
async function forfaitEligibleAt(tx: Tx, bookingId: number, slot: Slot) {
  const [pack] = await tx.select({ createdAt: bookings.createdAt }).from(bookings).where(eq(bookings.id, bookingId));
  if (!pack) throw new SupportError(404, "Forfait introuvable.");
  const [validity] = await tx.select().from(creditValidity).where(eq(creditValidity.bookingId, bookingId));
  const day = parisLocal(slot.start).slice(0, 10);
  if (validity ? validity.purchasedOn > day : pack.createdAt.getTime() > Date.parse(slot.start)) {
    throw new SupportError(409, `Ce forfait a été acquis après la prestation (${validity ? validity.purchasedOn.split("-").reverse().join("/") : "date d’enregistrement postérieure"}) : il ne peut pas la régler.`);
  }
}

/** Aperçu sans écriture : règles du créneau (passé accepté), conflits expliqués, tarif catalogue. */
export async function retroPreview(actor: Actor, threadId: string, input: { spaceId?: number; slot?: { start: string; end: string } }) {
  const perms = await permissionsFor(actor);
  const settings = await readSettings();
  requireRetro(actor, perms, settings.retroManagement);
  const { d } = await context(db, actor, threadId);
  const slot = input.slot ? validSlot(input.slot) : d.current;
  const spaceId = input.spaceId ?? d.spaceId;
  if (!slot || !spaceId) throw new SupportError(400, "Renseignez l’espace et le créneau.");
  const { room, policy } = await roomConfiguration(db, spaceId);
  const conflicts = await findConflicts(db, spaceId, slot, policy, { threadId });
  const rules = await slotRules(db, spaceId, slot, "any");
  let price: string | null = null;
  let blocker: string | null = null;
  try {
    price = (await assessRental(db, { spaceId, slot, formula: d.form.formula as keyof typeof formulas, guests: Number(d.form.guests), offer: d.form.offer === "lancement" ? "lancement" : undefined, ...(typeof d.form.seats === "number" && { seats: d.form.seats }) },
      slot, false, threadId, { retro: "any" }, true)).price;
  } catch (error) { if (error instanceof SupportError) blocker = error.message; else throw error; }
  return {
    past: isPast(slot, new Date()), slot, spaceId, room: shortSpaceName(room.name), rules, blocker,
    price: perms.amounts ? { catalog: price, validated: d.validatedPrice, requested: d.snapshot.price } : { hidden: true },
    conflicts: conflicts.map(c => ({ type: c.type, label: c.label, start: c.start, end: c.end, marginOnly: c.marginOnly, explanation: explain(shortSpaceName(room.name), slot, c) })),
    canOverrideConflict: perms.role === "direction",
    gaps: scheduleGaps(policy).map(g => scheduleGapLabels[g]),
  };
}

/** Une opération rétroactive, motivée, confirmée explicitement, tracée et idempotente (clé). */
export async function regularize(actor: Actor, threadId: string, input: RetroInput) {
  if (input.motive === "other" && (input.comment ?? "").length < 4) throw new SupportError(400, "Précisez le motif dans le commentaire.");
  const result = await db.transaction(async tx => {
    const perms = await permissionsFor(actor, tx);
    const settings = await readSettings(tx);
    requireRetro(actor, perms, settings.retroManagement);
    await tx.select({ id: supportThreads.id }).from(supportThreads).where(eq(supportThreads.id, threadId)).for("update");
    const { t } = await context(tx, actor, threadId);
    const { key, version, ...payload } = input;
    const replay = await replayed(tx, key, threadId, `retro:${input.action}`, payload);
    if (replay?.done) return replay.done;
    const [row] = await tx.select().from(agendaDossiers).where(eq(agendaDossiers.threadId, threadId)).for("update");
    checkVersion(row, version);
    const now = new Date();
    const action: RetroAction = input.action;
    const before = { status: row.status, slot: row.current, spaceId: row.spaceId, price: row.validatedPrice };
    const motive = `${retroMotives[input.motive]}${input.comment ? ` — ${input.comment}` : ""}`;
    const trace: Record<string, unknown> = { action, actionLabel: retroActions[action], motive: input.motive, motiveLabel: retroMotives[input.motive], comment: input.comment ?? null,
      actorId: actor.id, role: perms.role, at: now.toISOString(), reference: t.reference, before, notified: input.notify };
    const warnings: string[] = [];
    if (!perms.manualPrice && (input.price || input.agreement || input.scheduleReason)) throw new SupportError(403, "Les montants et dérogations relèvent du responsable planning.");
    if (input.conflictReason && perms.role !== "direction") throw new SupportError(403, "Passer outre un conflit historique est réservé à la direction.");
    if (input.restoreForfait && perms.role !== "direction") throw new SupportError(403, "La restitution d’heures après le début d’une prestation est réservée à la direction.");

    // Conflits historiques : alerte explicite ; jamais de déplacement ni d'annulation d'une autre réservation.
    const conflictsFor = async (spaceId: number, slot: Slot) => {
      const { room, policy } = await roomConfiguration(tx, spaceId);
      const found = await findConflicts(tx, spaceId, slot, policy, { threadId });
      if (!found.length) return null;
      const details = found.map(c => ({ label: c.label, start: c.start, end: c.end, explanation: explain(shortSpaceName(room.name), slot, c) }));
      if (!input.conflictReason || input.conflictReason.length < 4) {
        throw new SupportError(409, `Conflit historique : ${details[0].explanation} Aucune autre réservation n’est modifiée.${perms.role === "direction" ? " La direction peut passer outre avec une justification." : ""}`, { conflicts: details });
      }
      return { reason: input.conflictReason, conflicts: details };
    };
    const occupy = async (spaceId: number, slot: Slot) => {
      const { policy } = await roomConfiguration(tx, spaceId);
      await tx.insert(agendaOccupations).values({ id: randomUUID(), type: "rental", threadId, spaceId, startsAt: new Date(slot.start), endsAt: new Date(slot.end),
        before: policy?.before ?? 0, after: policy?.after ?? 0 });
    };
    const fields = (spaceId: number, slot: Slot) => ({ spaceId, slot, formula: row.form.formula as keyof typeof formulas, guests: Number(row.form.guests),
      offer: row.form.offer === "lancement" ? "lancement" as const : undefined, ...(typeof row.form.seats === "number" && { seats: row.form.seats }) });
    const event = async (values: Omit<typeof agendaEvents.$inferInsert, "threadId" | "actorId">) => {
      const [created] = await tx.insert(agendaEvents).values({ threadId, actorId: actor.id, spaceId: row.spaceId, ...values,
        data: { ...(values.data ?? {}), internalReason: motive, retro: { ...trace } } }).returning();
      return created;
    };
    const changes: Partial<typeof agendaDossiers.$inferInsert> = {};
    let last: { id: number; data: Record<string, unknown> | null } | undefined;
    let paymentImpact: Record<string, unknown> | null = null;
    let forfaitImpact: Record<string, unknown> | null = null;

    if (action === "confirm") {
      if (!live.includes(row.status)) throw new SupportError(409, row.status === "payment" ? "Un paiement en ligne est attendu : traitez-le depuis Administration › Paiements." : "Seule une demande en attente peut être confirmée rétroactivement.");
      const slot = input.slot ? validSlot(input.slot) : row.current;
      const spaceId = input.spaceId ?? row.spaceId;
      if (!slot || !spaceId) throw new SupportError(400, "Renseignez l’espace et le créneau.");
      if (!isPast(slot, now)) throw new SupportError(409, "Ce créneau est à venir : utilisez la confirmation habituelle.");
      if (input.completed && Date.parse(slot.end) > now.getTime()) throw new SupportError(409, "La prestation n’est pas encore terminée : elle ne peut pas être marquée comme réalisée.");
      await lockRooms(tx, [row.spaceId, spaceId]);
      const quote = await assessRental(tx, fields(spaceId, slot), slot, true, threadId, { derogation: input.scheduleReason, appointment: input.appointment, retro: "any" }, true);
      const override = await conflictsFor(spaceId, slot);
      if (override) trace.conflictOverride = override;
      const settlement = input.settlement ?? { mode: "unpaid" as const };
      if (settlement.mode === "forfait") {
        if (input.price || input.agreement) throw new SupportError(400, "Une réservation réglée par forfait ne porte pas de montant.");
        await forfaitEligibleAt(tx, settlement.bookingId, slot);
        const used = await useForfait(tx, { threadId, bookingId: settlement.bookingId, clientId: t.clientId, spaceId, slot, actorId: actor.id, now: new Date(slot.start) });
        forfaitImpact = { ...used, assessedOn: parisLocal(slot.start).slice(0, 10) };
        changes.validatedPrice = "0.00";
        changes.validatedReason = `Réglée par forfait (${used.minutes} min débitées, régularisation)`;
      } else {
        const accepted = input.price != null ? normalizedPrice(input.price) : quote.price ?? row.snapshot.price;
        if (accepted == null) throw new SupportError(400, "Le tarif doit être validé : indiquez le montant de la prestation.");
        if (input.price != null && accepted !== quote.price && (!input.priceReason || input.priceReason.length < 4)) throw new SupportError(400, "Motivez le montant validé hors des règles de prix.");
        // D3 : montant différent de la demande seulement avec l'exception tarifaire activée et l'accord daté du client.
        // Demande déposée « tarif à confirmer » (aucun prix présenté) : le tarif catalogue exact du créneau s'applique sans accord.
        const catalogFill = row.snapshot.price == null && quote.price != null && accepted === quote.price;
        if (row.snapshot.price !== accepted && !catalogFill && (!perms.priceException || !input.agreement)) {
          throw new SupportError(409, "Le montant diffère de la demande initiale : indiquez l’accord du client (date, canal), exception tarifaire D3.");
        }
        changes.validatedPrice = accepted;
        changes.validatedReason = input.priceReason || null;
        if (quote.price !== accepted) trace.price = { catalog: quote.price, agreed: accepted, agreement: input.agreement ?? null };
      }
      await occupy(spaceId, slot);
      const final = input.completed ? "completed" : "confirmed";
      Object.assign(changes, { status: final, current: slot, spaceId, proposal: null, proposalQuote: null, form: { ...row.form, retro: 1 }, ...(input.completed ? { completedAt: now } : {}) });
      if (spaceId !== row.spaceId) {
        const [room] = await tx.select({ name: spaces.name }).from(spaces).where(eq(spaces.id, spaceId));
        await tx.update(supportThreads).set({ spaceId, contextLabel: room?.name ?? t.contextLabel }).where(eq(supportThreads.id, threadId));
      }
      trace.after = { status: final, slot, spaceId, price: changes.validatedPrice };
      // Deux événements si la prestation est aussi réalisée : la date réelle de confirmation reste lisible (état de règlement).
      last = await event({ spaceId, field: "status", from: row.status, to: "confirmed", data: { price: changes.validatedPrice, ...(forfaitImpact ? { forfait: forfaitImpact } : {}),
        ...(input.scheduleReason ? { scheduleReason: input.scheduleReason } : {}), ...(input.agreement ? { agreement: input.agreement } : {}), ...(input.priceReason ? { priceReason: input.priceReason } : {}) } });
      if (input.completed) last = await event({ spaceId, field: "status", from: "confirmed", to: "completed" });
      await tx.update(agendaDossiers).set({ ...changes, updatedAt: now }).where(eq(agendaDossiers.threadId, threadId));
      changes.status = final;
      // Règlement déclaré : jamais « payé » par défaut, aucune transaction Stripe.
      const due = centsOf(changes.validatedPrice) ?? 0;
      if (settlement.mode === "received") {
        const cents = centsOf(settlement.amount) ?? 0;
        if (cents <= 0) throw new SupportError(400, "Indiquez le montant reçu.");
        if (cents > due) throw new SupportError(409, `Le montant reçu dépasse le montant validé (${(due / 100).toFixed(2)} €).`);
        if (settlement.receivedOn > today(now)) throw new SupportError(400, "La date de réception ne peut pas être future.");
        const id = randomUUID();
        await tx.insert(paymentSettlements).values({ id, threadId, kind: "manual", amountCents: cents, method: settlement.method, receivedOn: settlement.receivedOn, reason: motive, actorId: actor.id, requestKey: `retro:${key}` });
        await event({ spaceId, field: "payment", to: cents === due ? "paid" : "partial", reason: cents === due ? "Règlement enregistré par l’équipe : réservation réglée" : "Règlement partiel enregistré par l’équipe",
          data: { settlement: id, method: settlement.method, receivedOn: settlement.receivedOn } });
        paymentImpact = { mode: "received", amountCents: cents, remainingCents: due - cents, method: settlement.method, receivedOn: settlement.receivedOn };
      } else if (settlement.mode === "none") {
        if (due === 0) throw new SupportError(409, "Aucun montant n’est dû pour cette réservation.");
        await tx.insert(paymentSettlements).values({ id: randomUUID(), threadId, kind: "exempt", reason: `${settlement.justification} (${motive})`, actorId: actor.id, requestKey: `retro:${key}` });
        await event({ spaceId, field: "payment_admin", from: "unpaid", to: "exempt", reason: settlement.justification });
        paymentImpact = { mode: "none", justification: settlement.justification };
      } else if (settlement.mode === "verify") {
        if (due > 0) await tx.insert(paymentSettlements).values({ id: randomUUID(), threadId, kind: "verify", reason: motive, actorId: actor.id, requestKey: `retro:${key}` });
        paymentImpact = { mode: "verify" };
      } else paymentImpact = { mode: settlement.mode };
      trace.payment = paymentImpact;
    } else if (action === "move") {
      if (!["confirmed", "completed"].includes(row.status) || !row.current) throw new SupportError(409, "Seule une réservation confirmée ou réalisée se corrige ainsi.");
      if (!isPast(row.current, now)) throw new SupportError(409, "Cette réservation est à venir : utilisez « Déplacer ».");
      if (!input.slot) throw new SupportError(400, "Indiquez le créneau corrigé.");
      const slot = validSlot(input.slot);
      const spaceId = input.spaceId ?? row.spaceId!;
      if (!isPast(slot, now)) throw new SupportError(409, "Le créneau corrigé doit rester antérieur à la date actuelle : pour une date à venir, utilisez « Déplacer ».");
      if (slot.start === row.current.start && slot.end === row.current.end && spaceId === row.spaceId) throw new SupportError(400, "Le créneau corrigé est identique à l’actuel.");
      await lockRooms(tx, [row.spaceId, spaceId]);
      const quote = await assessRental(tx, fields(spaceId, slot), slot, true, threadId, { derogation: input.scheduleReason, appointment: input.appointment, retro: "any" }, true);
      const override = await conflictsFor(spaceId, slot);
      if (override) trace.conflictOverride = override;
      const credit = await adjustForfaitUse(tx, { threadId, slot, spaceId, actorId: actor.id, ref: `retro-${key}`, now: new Date(slot.start) });
      if (credit) forfaitImpact = credit;
      if (credit && input.price) throw new SupportError(400, "Une réservation réglée par forfait ne porte pas de montant.");
      let price = row.validatedPrice;
      if (!credit && input.price != null) {
        price = normalizedPrice(input.price);
        if (price !== row.validatedPrice && (!input.priceReason || input.priceReason.length < 4)) throw new SupportError(400, "Motivez la correction du montant.");
      }
      if (!credit && quote.price != null && quote.price !== price) warnings.push(`Le tarif catalogue du créneau corrigé est ${quote.price} € ; le montant validé reste ${price ?? "—"} €.`);
      await tx.update(agendaOccupations).set({ releasedAt: now }).where(and(eq(agendaOccupations.threadId, threadId), isNull(agendaOccupations.releasedAt)));
      await occupy(spaceId, slot);
      Object.assign(changes, { current: slot, spaceId, validatedPrice: price, ...(price !== row.validatedPrice ? { validatedReason: input.priceReason ?? null } : {}) });
      if (spaceId !== row.spaceId) {
        const [room] = await tx.select({ name: spaces.name }).from(spaces).where(eq(spaces.id, spaceId));
        await tx.update(supportThreads).set({ spaceId, contextLabel: room?.name ?? t.contextLabel }).where(eq(supportThreads.id, threadId));
      }
      trace.after = { status: row.status, slot, spaceId, price };
      if (price !== row.validatedPrice) paymentImpact = { previousPrice: row.validatedPrice, price };
      last = await event({ spaceId, field: "slot", from: `${row.current.start}/${row.current.end}`, to: `${slot.start}/${slot.end}`,
        data: { mode: "retro", previous: row.current, previousSpace: row.spaceId, next: slot, nextSpace: spaceId, price, previousPrice: row.validatedPrice, ...(credit ? { forfait: credit } : {}) } });
      await tx.update(agendaDossiers).set({ ...changes, updatedAt: now }).where(eq(agendaDossiers.threadId, threadId));
    } else if (action === "complete") {
      if (row.status !== "confirmed" || !row.current) throw new SupportError(409, "Seule une réservation confirmée peut être marquée comme réalisée.");
      if (Date.parse(row.current.end) > now.getTime()) throw new SupportError(409, "Marquez une prestation réalisée seulement après sa fin.");
      Object.assign(changes, { status: "completed", completedAt: now });
      trace.after = { ...before, status: "completed" };
      // Aucune demande d'avis automatique pour une régularisation.
      last = await event({ field: "status", from: "confirmed", to: "completed" });
      await tx.update(agendaDossiers).set({ ...changes, updatedAt: now }).where(eq(agendaDossiers.threadId, threadId));
    } else if (action === "forfait") {
      if (!["confirmed", "completed"].includes(row.status) || !row.current) throw new SupportError(409, "Seule une réservation confirmée ou réalisée se régularise ainsi.");
      if (!isPast(row.current, now)) throw new SupportError(409, "Cette réservation est à venir : le forfait se choisit à la confirmation.");
      if (input.settlement?.mode !== "forfait") throw new SupportError(400, "Choisissez le forfait du client.");
      const state = await settlementState(tx, threadId, now);
      if (state.forfait) throw new SupportError(409, "Cette réservation est déjà réglée par un forfait : aucun second débit.");
      if (state.paidCents > 0 || state.dueOrder) throw new SupportError(409, "Un règlement est déjà enregistré pour cette réservation : un forfait ne peut plus la couvrir (double encaissement).");
      await forfaitEligibleAt(tx, input.settlement.bookingId, row.current);
      const used = await useForfait(tx, { threadId, bookingId: input.settlement.bookingId, clientId: t.clientId, spaceId: row.spaceId!, slot: row.current, actorId: actor.id, now: new Date(row.current.start) });
      forfaitImpact = { ...used, assessedOn: parisLocal(row.current.start).slice(0, 10) };
      Object.assign(changes, { validatedPrice: "0.00", validatedReason: `Réglée par forfait (${used.minutes} min débitées, régularisation)` });
      trace.after = { ...before, price: "0.00" };
      paymentImpact = { previousPrice: row.validatedPrice, price: "0.00", mode: "forfait" };
      last = await event({ field: "payment_admin", from: "unpaid", to: "forfait", reason: "Réservation couverte par un forfait", data: { forfait: forfaitImpact } });
      await tx.update(agendaDossiers).set({ ...changes, updatedAt: now }).where(eq(agendaDossiers.threadId, threadId));
    } else if (action === "cancel") {
      if (row.status !== "confirmed" || !row.current) throw new SupportError(409, "Seule une réservation confirmée peut être annulée ici.");
      if (!isPast(row.current, now)) throw new SupportError(409, "Cette réservation est à venir : utilisez « Annuler ».");
      await lockRooms(tx, [row.spaceId]);
      const released = await tx.update(agendaOccupations).set({ releasedAt: now }).where(and(eq(agendaOccupations.threadId, threadId), isNull(agendaOccupations.releasedAt)))
        .returning({ id: agendaOccupations.id });
      const credit = await releaseForfaitUse(tx, { threadId, actorId: actor.id, reason: motive, correction: Boolean(input.restoreForfait), now });
      if (credit) forfaitImpact = credit;
      const state = await settlementState(tx, threadId, now);
      if (state.paidOnlineCents > 0) warnings.push("Un paiement en ligne a été reçu : un remboursement éventuel se traite depuis Administration › Paiements (aucun remboursement automatique).");
      if (state.manualCents > 0) warnings.push("Un règlement hors ligne est enregistré : un remboursement éventuel se fait hors application et se trace dans le dossier.");
      paymentImpact = { paidOnlineCents: state.paidOnlineCents, manualCents: state.manualCents, refund: "manuel" };
      Object.assign(changes, { status: "cancelled", proposal: null, proposalQuote: null });
      trace.after = { ...before, status: "cancelled" };
      last = await event({ field: "status", from: row.status, to: "cancelled", reason: input.clientMessage || "Réservation annulée par l’équipe (régularisation administrative).",
        data: { released: released.length, ...(credit ? { forfait: credit } : {}) } });
      await tx.update(agendaDossiers).set({ ...changes, updatedAt: now }).where(eq(agendaDossiers.threadId, threadId));
    } else {
      // Clôture d'une demande ancienne jamais confirmée : aucune occupation, aucun paiement.
      if (!live.includes(row.status)) throw new SupportError(409, "Seule une demande en attente peut être clôturée ici.");
      if (!isPast(row.current, now)) throw new SupportError(409, "Ce créneau est à venir : utilisez « Refuser ».");
      Object.assign(changes, { status: "refused", proposal: null, proposalQuote: null });
      trace.after = { ...before, status: "refused" };
      last = await event({ field: "status", from: row.status, to: "refused", reason: input.clientMessage || "Demande clôturée par l’équipe : le créneau demandé est passé." });
      await tx.update(agendaDossiers).set({ ...changes, updatedAt: now }).where(eq(agendaDossiers.threadId, threadId));
    }
    trace.payment = paymentImpact;
    trace.forfait = forfaitImpact;
    // Trace complète (anciennes et nouvelles valeurs, impacts paiement et forfait) sur l'événement final de l'opération.
    if (last) await tx.update(agendaEvents).set({ data: { ...(last.data ?? {}), retro: { ...trace } } }).where(eq(agendaEvents.id, last.id));
    // Notification explicite seulement : message propre à une prestation passée, une fois par opération (clé de l'événement).
    if (input.notify && last) {
      await notifyClient(tx, t, "status", `agenda:regul:${last.id}`);
      await queueSupportMail(tx, threadId, "status", `regul:${last.id}`);
    }
    const outcome = { ok: true, action, event: last?.id ?? null, status: changes.status ?? row.status, warnings, notified: input.notify, payment: paymentImpact, forfait: forfaitImpact };
    await recordDecision(tx, key, replay?.fingerprint, threadId, `retro:${action}`, actor.id, outcome);
    return outcome;
  });
  await afterDossierChange(threadId);
  return result;
}

/** E-mail « régularisation » (option explicite) : prestation passée, aucun rendez-vous à venir, aucune invitation à payer. */
export async function regularizationMail(threadId: string, eventId: number, reference: string, follow: string) {
  const [row] = await db.select({ e: agendaEvents, d: agendaDossiers, space: spaces.name }).from(agendaEvents)
    .innerJoin(agendaDossiers, eq(agendaDossiers.threadId, agendaEvents.threadId)).leftJoin(spaces, eq(spaces.id, agendaDossiers.spaceId))
    .where(and(eq(agendaEvents.id, eventId), eq(agendaEvents.threadId, threadId)));
  if (!row) return null;
  const slot = row.d.current;
  const when = slot ? `${new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(slot.start))}, ${parisLocal(slot.start).slice(11, 16)}–${parisLocal(slot.end).slice(11, 16)}` : "";
  const place = row.space ? shortSpaceName(row.space) : "votre espace";
  const outcome = row.d.status === "refused" ? "votre demande a été clôturée"
    : row.d.status === "cancelled" ? "cette réservation a été annulée"
    : "votre réservation a été enregistrée comme confirmée";
  const body = `Référence : ${reference}\n\nNotre équipe a mis à jour le dossier de votre réservation passée${when ? ` du ${when}` : ""} (${place}) : ${outcome}.\n\nIl s’agit d’une régularisation administrative d’une prestation passée : aucun nouveau rendez-vous n’est prévu à cette date.\n\nVous pouvez consulter le dossier dans Mon compte → Mes messages : ${follow}`;
  return { subject: "Régularisation de votre réservation", body };
}

export { versionOf };
