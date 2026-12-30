// Suivi commercial : prospects à relancer, chiffres réels et heures offertes. Règles : docs/suivi-commercial.md.
import { randomUUID } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { agendaEvents, commercialActions, commercialHeures, commercialSuivi, commercialUtilisations, siteContent, supportThreads } from "@shared/schema";
import { dateKey, parisLocal } from "@shared/agenda";
import { actionKeys, hoursUntil, prospectState, sourceKeys, type Outcome, type Source } from "@shared/commercial";
import { OFFER_KEY, readOffer } from "@shared/offer";
import { db } from "../db";
import { SupportError, type Actor } from "../support/service";
import { displayName, permissionsFor } from "../planning/permissions";
import { computeIndicators } from "../planning/commercial";
import { exemptSettlement, voidSettlement } from "../payment/settlement";
import { settlementState } from "../payment/settlement-state";

const rows = async <T>(query: ReturnType<typeof sql>) => (await db.execute(query)).rows as T[];
const day = (d: Date | string) => parisLocal(new Date(d)).slice(0, 10);
const today = () => day(new Date());
const n = (v: unknown) => Number(v ?? 0);
/** Prospects : direction, responsable planning, accueil. Chiffres et heures : direction et responsable planning. Montants : direction. */
async function access(actor: Actor, need: "prospects" | "lead" | "direction") {
  const perms = await permissionsFor(actor);
  const lead = ["direction", "planning"].includes(perms.role);
  if (need === "prospects" ? !perms.board : need === "lead" ? !lead : perms.role !== "direction") {
    throw new SupportError(403, need === "direction" ? "Réservé à la direction." : need === "lead" ? "Réservé au responsable planning et à la direction." : "Accès réservé à l’équipe.");
  }
  return { ...perms, lead, direction: perms.role === "direction" };
}

// ——— Prospects ———
type ProspectRow = {
  id: string; reference: string; name: string; email: string; phone: string | null; category: string; subject: string; label: string | null; created_at: string;
  dossier: string | null; funding: string | null; source: Source | null; next_on: string | null; outcome: Outcome; reason: string | null; app: boolean;
  last_client: string | null; last_team: string | null; actions: { kind: string; note: string; at: string; by: string }[] | null;
};
const closed = sql`('confirmed', 'completed', 'refused', 'cancelled')`;
export async function prospects(actor: Actor, view: "open" | "closed") {
  const perms = await access(actor, "prospects");
  const found = await rows<ProspectRow>(sql`
    select t.id, t.reference, t.name, t.email, t.phone, t.category, t.subject, t.context_label as label, t.created_at, d.status as dossier, d.funding, s.source, s.next_on,
      coalesce(s.outcome, 'open') as outcome, s.reason, coalesce(d.form->>'channel' = 'app', false) as app,
      (select max(m.created_at) from support_messages m where m.thread_id = t.id and m.author = 'client') as last_client,
      greatest((select max(m.created_at) from support_messages m where m.thread_id = t.id and m.author = 'team'),
        (select max(a.at) from commercial_actions a where a.thread_id = t.id and a.kind <> 'note'),
        (select max(e.at) from agenda_events e where e.thread_id = t.id and e.field = 'status' and e.actor_id is not null)) as last_team,
      (select json_agg(json_build_object('kind', x.kind, 'note', x.note, 'at', x.at, 'by', x.first_name) order by x.at desc)
        from (select a.kind, a.note, a.at, u.first_name from commercial_actions a join users u on u.id = a.actor_id where a.thread_id = t.id order by a.at desc limit 5) x) as actions
    from support_threads t left join agenda_dossiers d on d.thread_id = t.id left join commercial_suivi s on s.thread_id = t.id
    where ${view === "closed" ? sql`coalesce(s.outcome, 'open') <> 'open'`
      : sql`coalesce(s.outcome, 'open') = 'open' and t.status in ('new', 'active', 'waiting') and coalesce(d.status, 'received') not in ${closed}`}
    order by t.created_at desc limit 300`);
  const now = new Date(), date = today(), rank = { reply: 0, due: 1, planned: 2, recent: 3 };
  return {
    role: perms.role, truncated: found.length === 300,
    prospects: found.map(p => {
      const lastClientAt = new Date(p.last_client ?? p.created_at), lastTeamAt = p.last_team ? new Date(p.last_team) : null;
      return { id: p.id, reference: p.reference, name: displayName(p.name, perms.fullNames), email: perms.fullNames ? p.email : null, phone: perms.fullNames ? p.phone : null,
        category: p.category, subject: p.subject, label: p.label, createdAt: new Date(p.created_at).toISOString(), dossier: p.dossier, funding: perms.lead ? p.funding : null,
        source: p.source, app: p.app, nextOn: p.next_on, outcome: p.outcome, reason: p.reason, actions: p.actions ?? [],
        lastTeamAt: lastTeamAt?.toISOString() ?? null, state: prospectState({ lastClientAt, lastTeamAt, nextOn: p.next_on }, date, now) };
    }).sort((a, b) => rank[a.state] - rank[b.state] || (a.nextOn ?? "").localeCompare(b.nextOn ?? "") || a.createdAt.localeCompare(b.createdAt)),
  };
}

export const followUpInput = z.object({
  action: z.object({ kind: z.enum(actionKeys), note: z.string().trim().max(700) }).strict().optional(),
  nextOn: dateKey.nullable().optional(), source: z.enum(sourceKeys).nullable().optional(),
  outcome: z.enum(["open", "won", "lost"]).optional(), reason: z.string().trim().max(300).optional(),
}).strict()
  .refine(v => v.action?.kind !== "note" || v.action.note, "Écrivez la note.")
  .refine(v => v.outcome !== "lost" || (v.reason?.length ?? 0) >= 3, "Précisez pourquoi la demande reste sans suite.");
export async function followUp(actor: Actor, threadId: string, input: z.infer<typeof followUpInput>) {
  await access(actor, "prospects");
  if (input.nextOn && input.nextOn < today()) throw new SupportError(400, "Choisissez une date de relance à venir.");
  return db.transaction(async tx => {
    const [thread] = await tx.select({ id: supportThreads.id }).from(supportThreads).where(eq(supportThreads.id, threadId)).for("update");
    if (!thread) throw new SupportError(404, "Demande introuvable.");
    if (input.action) await tx.insert(commercialActions).values({ id: randomUUID(), threadId, ...input.action, actorId: actor.id });
    // Un contact fait sans nouvelle date efface la relance déjà honorée ; une simple note ne change rien.
    const nextOn = input.nextOn !== undefined ? input.nextOn : input.action && input.action.kind !== "note" ? null : undefined;
    const change = { ...(nextOn !== undefined && { nextOn }), ...(input.source !== undefined && { source: input.source }),
      ...(input.outcome && { outcome: input.outcome, reason: input.outcome === "open" ? null : input.reason || null, ...(input.outcome !== "open" && { nextOn: null }) }), updatedBy: actor.id, updatedAt: new Date() };
    await tx.insert(commercialSuivi).values({ threadId, ...change }).onConflictDoUpdate({ target: commercialSuivi.threadId, set: change });
    return { ok: true };
  });
}

// ——— Chiffres ———
export async function figures(actor: Actor, from: string, to: string) {
  const perms = await access(actor, "lead");
  if (!dateKey.safeParse(from).success || !dateKey.safeParse(to).success || from > to) throw new SupportError(400, "Période invalide.");
  const start = sql`(${from}::date)::timestamp at time zone 'Europe/Paris'`, end = sql`((${to}::date + 1))::timestamp at time zone 'Europe/Paris'`;
  const received = sql`t.created_at >= ${start} and t.created_at < ${end}`;
  const [base, byTraining, funding, bySource, models, hours] = await Promise.all([
    computeIndicators(from, to),
    rows<{ title: string; requests: number; converted: number; sessions: number; seats: number; capacity: number; cents: string }>(sql`
      with r as (select coalesce(d.training_id, t.training_id) as id, count(*)::int as requests,
          count(*) filter (where d.kind = 'training' and d.status in ('confirmed', 'completed'))::int as converted
        from support_threads t left join agenda_dossiers d on d.thread_id = t.id where coalesce(d.training_id, t.training_id) is not null and ${received} group by 1),
      s as (select s.training_id as id, count(*)::int as sessions, sum(s.capacity)::int as capacity,
          sum((select count(*) from agenda_dossiers d where d.session_id = s.id and d.kind = 'training' and d.status in ('confirmed', 'completed')))::int as seats
        from agenda_sessions s where s.status in ('published', 'completed') and s.first_at >= ${start} and s.first_at < ${end} group by 1),
      c as (select s.training_id as id, sum(round(d.validated_price * 100))::bigint as cents from agenda_dossiers d join agenda_sessions s on s.id = d.session_id
        where d.kind = 'training' and d.status in ('confirmed', 'completed') and s.first_at >= ${start} and s.first_at < ${end} group by 1)
      select tr.title, coalesce(r.requests, 0) as requests, coalesce(r.converted, 0) as converted, coalesce(s.sessions, 0) as sessions, coalesce(s.seats, 0) as seats,
        coalesce(s.capacity, 0) as capacity, coalesce(c.cents, 0) as cents
      from trainings tr left join r on r.id = tr.id left join s on s.id = tr.id left join c on c.id = tr.id
      where r.id is not null or s.id is not null or c.id is not null order by coalesce(c.cents, 0) desc, requests desc, tr.title`),
    rows<{ funding: string; status: string; count: number }>(sql`
      select d.funding, coalesce(d.funding_status, 'pending') as status, count(*)::int as count from agenda_dossiers d join support_threads t on t.id = d.thread_id
      where d.funding is not null and d.funding <> 'personal' and d.status not in ('refused', 'cancelled') and ${received} group by 1, 2 order by 3 desc`),
    rows<{ source: string; count: number; converted: number }>(sql`
      select coalesce(s.source, case when d.form->>'channel' = 'app' then 'app' end, 'unknown') as source, count(*)::int as count,
        count(*) filter (where d.status in ('confirmed', 'completed') or s.outcome = 'won')::int as converted
      from support_threads t left join agenda_dossiers d on d.thread_id = t.id left join commercial_suivi s on s.thread_id = t.id where ${received} group by 1 order by 2 desc`),
    rows<{ status: string; count: number }>(sql`
      select b.status, count(*)::int as count from modeles_reservations b join modeles_creneaux c on c.id = b.slot_id where c.start_at >= ${start} and c.start_at < ${end} group by 1`),
    offeredHours(actor),
  ]);
  const { payments, rentals, trainings, ...rest } = base, money = perms.direction;
  return { money, ...rest,
    rentals: { confirmed: rentals.confirmed, revenueCents: money ? rentals.revenueCents : null },
    trainings: { ...trainings, revenueCents: money ? trainings.revenueCents : null }, payments: money ? payments : null,
    byTraining: byTraining.map(t => ({ ...t, cents: money ? n(t.cents) : null })), funding, bySource,
    models: Object.fromEntries(models.map(m => [m.status, m.count])) as Record<string, number>, hours: hours.totals };
}

// ——— Heures offertes ———
type GrantRow = { id: string; dossier_id: string; name: string; reference: string; training: string; hours: number; validity_days: number; scope: "poste" | "salle"; last_at: string; granted_at: string; cancelled_at: string | null; reason: string | null; dossier_status: string;
  uses: { id: string; reference: string; space: string; start: string; end: string; status: string }[] | null };
const minutesOf = (u: { start: string; end: string }) => Math.round((Date.parse(u.end) - Date.parse(u.start)) / 60_000);
const counted = (u: { status: string }) => ["confirmed", "completed"].includes(u.status);

async function grants(id?: string) {
  const found = await rows<GrantRow>(sql`
    select h.id, h.dossier_id, t.name, t.reference, tr.title as training, h.hours, h.validity_days, h.scope, s.last_at, h.granted_at, h.cancelled_at, h.reason, d.status as dossier_status,
      (select json_agg(json_build_object('id', u.rental_id, 'reference', rt.reference, 'space', rt.context_label, 'start', rd.current_slot->>'start', 'end', rd.current_slot->>'end', 'status', rd.status) order by rd.current_slot->>'start')
        from commercial_utilisations u join agenda_dossiers rd on rd.thread_id = u.rental_id join support_threads rt on rt.id = u.rental_id where u.grant_id = h.id) as uses
    from commercial_heures h join agenda_dossiers d on d.thread_id = h.dossier_id join support_threads t on t.id = h.dossier_id
      join agenda_sessions s on s.id = d.session_id join trainings tr on tr.id = s.training_id
    ${id ? sql`where h.id = ${id}` : sql``} order by h.granted_at desc`);
  return found.map(g => {
    const uses = (g.uses ?? []).map(u => ({ ...u, minutes: minutesOf(u), counted: counted(u) }));
    const usedMinutes = uses.filter(u => u.counted).reduce((sum, u) => sum + u.minutes, 0), until = hoursUntil(day(g.last_at), g.validity_days);
    // Inscription annulée après coup : les heures ne sont plus utilisables, celles déjà consommées restent comptées.
    const state = g.cancelled_at || !["confirmed", "completed"].includes(g.dossier_status) ? "cancelled" : until < today() ? "expired" : usedMinutes >= g.hours * 60 ? "used" : new Date(g.last_at) > new Date() ? "upcoming" : "active";
    return { id: g.id, dossierId: g.dossier_id, name: g.name, reference: g.reference, training: g.training, hours: g.hours, scope: g.scope, from: day(g.last_at), endsAt: new Date(g.last_at).toISOString(), until, state: state as "cancelled" | "expired" | "used" | "upcoming" | "active",
      usedMinutes, remainingMinutes: Math.max(0, g.hours * 60 - usedMinutes), reason: g.reason, uses };
  });
}

async function offerSettings() {
  const [row] = await db.select({ value: siteContent.value }).from(siteContent).where(and(eq(siteContent.section, OFFER_KEY.section), eq(siteContent.key, OFFER_KEY.key)));
  return readOffer(row?.value);
}
/** Inscriptions confirmées qui remplissent les conditions de l'offre et n'ont pas encore reçu leurs heures. */
async function eligible() {
  const offer = await offerSettings();
  if (!offer.trainings.length || !offer.startDate || !offer.endDate || !offer.scope) return [];
  const slugs = sql.join(offer.trainings.map(s => sql`${s}`), sql`, `);
  const found = await rows<{ id: string; name: string; reference: string; training: string; created_at: string; last_at: string; funding: string | null; funding_status: string | null }>(sql`
    select d.thread_id as id, t.name, t.reference, tr.title as training, t.created_at, s.last_at, d.funding, d.funding_status
    from agenda_dossiers d join support_threads t on t.id = d.thread_id join agenda_sessions s on s.id = d.session_id join trainings tr on tr.id = s.training_id
    where d.kind = 'training' and d.status in ('confirmed', 'completed') and tr.slug in (${slugs})
      and (t.created_at at time zone 'Europe/Paris')::date between ${offer.startDate}::date and ${offer.endDate}::date
      and not exists (select 1 from commercial_heures h where h.dossier_id = d.thread_id) order by s.last_at`);
  return found.map(f => ({ id: f.id, name: f.name, reference: f.reference, training: f.training, registeredOn: day(f.created_at), endsOn: day(f.last_at), funding: f.funding,
    hours: offer.hours, until: hoursUntil(day(f.last_at), offer.validityDays), excluded: f.funding === "cpf" && !offer.cpf }));
}
export async function offeredHours(actor: Actor) {
  const perms = await access(actor, "lead"), [list, waiting] = await Promise.all([grants(), eligible()]);
  const live = list.filter(g => g.state !== "cancelled"), sum = (key: "usedMinutes" | "remainingMinutes", of = live) => of.reduce((t, g) => t + g[key], 0);
  return { direction: perms.direction, grants: list, eligible: waiting, totals: {
    granted: live.reduce((t, g) => t + g.hours, 0), people: live.length, usedMinutes: list.reduce((t, g) => t + g.usedMinutes, 0),
    remainingMinutes: sum("remainingMinutes", live.filter(g => g.state === "active" || g.state === "upcoming")), expiredMinutes: sum("remainingMinutes", live.filter(g => g.state === "expired")),
    waiting: waiting.filter(e => !e.excluded).length } };
}
/** Locations confirmées de la même personne, dans la période de validité et pas encore rattachées ni réglées autrement. */
async function candidates(grant: Awaited<ReturnType<typeof grants>>[number]) {
  const found = await rows<{ id: string; reference: string; space: string; start: string; end: string; seats: string | null; whole: boolean }>(sql`
    select d.thread_id as id, t.reference, t.context_label as space, d.current_slot->>'start' as start, d.current_slot->>'end' as end, d.form->>'seats' as seats,
      coalesce((d.snapshot->>'wholeRoom')::boolean, false) as whole
    from agenda_dossiers d join support_threads t on t.id = d.thread_id join support_threads o on o.id = ${grant.dossierId}
    where d.kind = 'rental' and d.status in ('confirmed', 'completed') and d.current_slot is not null and (t.client_id = o.client_id or lower(t.email) = lower(o.email))
      and not exists (select 1 from commercial_utilisations u where u.rental_id = d.thread_id) and not exists (select 1 from credit_uses c where c.thread_id = d.thread_id and c.status = 'active')
    order by d.current_slot->>'start'`);
  return found.map(r => ({ id: r.id, reference: r.reference, space: r.space, start: r.start, end: r.end, minutes: minutesOf(r),
    // Offre limitée à un poste : une salle entière ou plusieurs postes ne sont pas couverts.
    covered: grant.scope === "salle" || (!r.whole && n(r.seats ?? 1) <= 1) })).filter(r => new Date(r.start) >= new Date(grant.endsAt) && day(r.start) <= grant.until);
}
export async function grantRentals(actor: Actor, id: string) {
  await access(actor, "lead");
  const [grant] = await grants(id);
  if (!grant) throw new SupportError(404, "Attribution introuvable.");
  return { rentals: await candidates(grant) };
}
export async function grantHours(actor: Actor, dossierId: string) {
  await access(actor, "direction");
  const found = (await eligible()).find(e => e.id === dossierId), offer = await offerSettings();
  if (!found) throw new SupportError(409, "Cette inscription ne remplit pas les conditions de l’offre, ou ses heures sont déjà attribuées.");
  if (found.excluded) throw new SupportError(409, "Inscription financée par le CPF : l’offre ne s’applique pas.");
  const [row] = await db.insert(commercialHeures).values({ id: randomUUID(), dossierId, hours: offer.hours, validityDays: offer.validityDays, scope: offer.scope as "poste" | "salle", grantedBy: actor.id })
    .onConflictDoNothing().returning({ id: commercialHeures.id });
  if (!row) throw new SupportError(409, "Les heures de cette inscription sont déjà attribuées.");
  await db.insert(agendaEvents).values({ threadId: dossierId, actorId: actor.id, field: "offered_hours", to: `${offer.hours} h`, data: { grantId: row.id } });
  return { ok: true, id: row.id };
}
export async function cancelGrant(actor: Actor, id: string, reason: string) {
  await access(actor, "direction");
  if (reason.trim().length < 4) throw new SupportError(400, "Précisez le motif.");
  const [row] = await db.update(commercialHeures).set({ cancelledAt: new Date(), cancelledBy: actor.id, reason: reason.trim() }).where(and(eq(commercialHeures.id, id), isNull(commercialHeures.cancelledAt))).returning({ dossierId: commercialHeures.dossierId });
  if (!row) throw new SupportError(409, "Attribution introuvable ou déjà retirée.");
  await db.insert(agendaEvents).values({ threadId: row.dossierId, actorId: actor.id, field: "offered_hours", to: "cancelled", data: { grantId: id, internalReason: reason.trim() } });
  return { ok: true };
}
/** Couvre une location confirmée avec les heures offertes : solde vérifié sous verrou, puis dispense de règlement (mécanisme existant). */
export async function useHours(actor: Actor, id: string, rentalId: string) {
  await access(actor, "lead");
  const settlement = await settlementState(db, rentalId);
  if (settlement.paidCents > 0) throw new SupportError(409, "Un règlement est déjà enregistré pour cette location.");
  await db.transaction(async tx => {
    await tx.select({ id: commercialHeures.id }).from(commercialHeures).where(eq(commercialHeures.id, id)).for("update");
    const [grant] = await grants(id);
    if (!grant) throw new SupportError(404, "Attribution introuvable.");
    if (grant.state !== "active") throw new SupportError(409, grant.state === "upcoming" ? "Les heures s’utilisent après la fin de la formation." : "Ces heures ne sont plus utilisables.");
    const rental = (await candidates(grant)).find(r => r.id === rentalId);
    if (!rental) throw new SupportError(409, "Cette location ne peut pas être couverte : personne, dates ou règlement différents.");
    if (!rental.covered) throw new SupportError(409, "L’offre donne accès à un poste, pas à la salle entière.");
    if (rental.minutes > grant.remainingMinutes) throw new SupportError(409, "Il ne reste pas assez d’heures offertes pour cette location.");
    await tx.insert(commercialUtilisations).values({ rentalId, grantId: id, actorId: actor.id });
  });
  if (settlement.state !== "none") {
    try {
      const { id: settlementId } = await exemptSettlement(actor, rentalId, { key: randomUUID(), reason: "Heures offertes avec la formation" }) as { id: string };
      await db.update(commercialUtilisations).set({ settlementId }).where(eq(commercialUtilisations.rentalId, rentalId));
    } catch (error) {
      await db.delete(commercialUtilisations).where(eq(commercialUtilisations.rentalId, rentalId)); // rien n'est couvert si la dispense échoue
      throw error;
    }
  }
  return { ok: true };
}
/** Détache une location : ses heures reviennent au solde et le règlement est de nouveau demandé. */
export async function releaseHours(actor: Actor, rentalId: string) {
  await access(actor, "direction");
  const [use] = await db.select().from(commercialUtilisations).where(eq(commercialUtilisations.rentalId, rentalId));
  if (!use) throw new SupportError(404, "Cette location n’utilise pas d’heures offertes.");
  if (use.settlementId) await voidSettlement(actor, use.settlementId, "Heures offertes retirées");
  await db.delete(commercialUtilisations).where(eq(commercialUtilisations.rentalId, rentalId));
  await db.insert(agendaEvents).values({ threadId: rentalId, actorId: actor.id, field: "offered_hours", to: "released", data: { grantId: use.grantId } });
  return { ok: true };
}
