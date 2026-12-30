// Indicateurs commerciaux (refonte du 16/12/2026) : direction uniquement, lecture seule, données réelles. Une valeur non calculable
// vaut null (jamais un chiffre fictif). Règles de calcul : docs/indicateurs-commerciaux.md.
import { sql } from "drizzle-orm";
import { db } from "../db";
import { permissionsFor } from "./permissions";
import { SupportError, type Actor } from "../support/service";

export type CommercialIndicators = {
  from: string; to: string;
  prospects: { total: number; byCategory: Record<string, number> };
  requests: { created: number; confirmed: number; conversionRate: number | null };
  rentals: { confirmed: number; revenueCents: number };
  trainings: { confirmed: number; revenueCents: number; seats: number; capacity: number; fillRate: number | null };
  payments: { collectedOnlineCents: number; collectedManualCents: number; refundedCents: number; remainingCents: number };
  packs: { sold: number; hoursSold: number; hoursUsed: number };
};

const day = /^\d{4}-\d{2}-\d{2}$/;
const rows = async <T>(query: ReturnType<typeof sql>) => (await db.execute(query)).rows as T[];
const n = (v: unknown) => Number(v ?? 0);

export async function commercialIndicators(actor: Actor, from: string, to: string): Promise<CommercialIndicators> {
  if (!(await permissionsFor(actor)).teamAccess) throw new SupportError(403, "Réservé à la direction.");
  if (!day.test(from) || !day.test(to) || from > to) throw new SupportError(400, "Période invalide.");
  return computeIndicators(from, to);
}
/** Période [from, to] en jours calendaires de Paris (to inclus). Accès vérifié par l'appelant. */
export async function computeIndicators(from: string, to: string): Promise<CommercialIndicators> {
  const start = sql`(${from}::date)::timestamp at time zone 'Europe/Paris'`;
  const end = sql`((${to}::date + 1))::timestamp at time zone 'Europe/Paris'`;

  // Prospects : demandes reçues (toutes origines) créées sur la période, par catégorie.
  const prospects = await rows<{ category: string; count: number }>(sql`
    select category, count(*)::int as count from support_threads where created_at >= ${start} and created_at < ${end} group by category`);
  // Demandes de location ou d'inscription créées sur la période, et celles confirmées depuis (conversion).
  const [conv] = await rows<{ created: number; confirmed: number }>(sql`
    select count(*)::int as created, count(*) filter (where d.status in ('confirmed', 'completed'))::int as confirmed
    from agenda_dossiers d join support_threads t on t.id = d.thread_id
    where d.kind in ('rental', 'training') and t.created_at >= ${start} and t.created_at < ${end}`);
  // Chiffre d'affaires des réservations confirmées dont la prestation a lieu sur la période (montant validé TTC).
  const [rental] = await rows<{ count: number; cents: number }>(sql`
    select count(*)::int as count, coalesce(sum(round(d.validated_price * 100)) filter (where not exists (select 1 from commercial_utilisations h where h.rental_id = d.thread_id)), 0)::bigint as cents from agenda_dossiers d
    where d.kind = 'rental' and d.status in ('confirmed', 'completed')
      and (d.current_slot->>'start')::timestamptz >= ${start} and (d.current_slot->>'start')::timestamptz < ${end}`);
  const [training] = await rows<{ count: number; cents: number }>(sql`
    select count(*)::int as count, coalesce(sum(round(d.validated_price * 100)), 0)::bigint as cents from agenda_dossiers d join agenda_sessions s on s.id = d.session_id
    where d.kind = 'training' and d.status in ('confirmed', 'completed') and s.first_at >= ${start} and s.first_at < ${end}`);
  // Remplissage : inscriptions confirmées / capacité des sessions publiées commençant sur la période.
  const [fill] = await rows<{ seats: number; capacity: number }>(sql`
    select coalesce(sum((select count(*) from agenda_dossiers d where d.session_id = s.id and d.kind = 'training' and d.status in ('confirmed', 'completed'))), 0)::int as seats,
      coalesce(sum(s.capacity), 0)::int as capacity
    from agenda_sessions s where s.status = 'published' and s.first_at >= ${start} and s.first_at < ${end}`);
  // Encaissements réels : paiements en ligne reçus (date de paiement) et règlements hors ligne non annulés (date de réception).
  const [online] = await rows<{ paid: number; refunded: number }>(sql`
    select coalesce(sum(amount_cents), 0)::bigint as paid, coalesce(sum(refunded_cents), 0)::bigint as refunded from payment_orders
    where payment = 'succeeded' and livemode and paid_at >= ${start} and paid_at < ${end}`);
  const [manual] = await rows<{ cents: number }>(sql`
    select coalesce(sum(amount_cents), 0)::bigint as cents from payment_settlements
    where voided_at is null and amount_cents is not null and received_on >= ${from} and received_on <= ${to}`);
  // Reste à régler : réservations confirmées de la période (hors forfait) dont le montant validé dépasse les règlements reçus.
  const [remaining] = await rows<{ cents: number }>(sql`
    select coalesce(sum(greatest(0, round(d.validated_price * 100)
      - coalesce((select sum(o.amount_cents - o.refunded_cents) from payment_orders o where o.thread_id = d.thread_id and o.payment = 'succeeded'), 0)
      - coalesce((select sum(m.amount_cents) from payment_settlements m where m.thread_id = d.thread_id and m.voided_at is null and m.amount_cents is not null), 0))), 0)::bigint as cents
    from agenda_dossiers d left join agenda_sessions s on s.id = d.session_id
    where d.status = 'confirmed' and d.validated_price is not null
      and not exists (select 1 from credit_uses u where u.thread_id = d.thread_id and u.status = 'active')
      and not exists (select 1 from commercial_utilisations h where h.rental_id = d.thread_id)
      and coalesce(s.first_at, (d.current_slot->>'start')::timestamptz) >= ${start} and coalesce(s.first_at, (d.current_slot->>'start')::timestamptz) < ${end}`);
  // Packs : achats payés sur la période (heures vendues) et heures consommées sur des créneaux de la période.
  const [packs] = await rows<{ sold: number; hours: number }>(sql`
    select count(*)::int as sold, coalesce(sum(pack_hours), 0)::int as hours from payment_orders
    where kind = 'pack' and payment = 'succeeded' and livemode and paid_at >= ${start} and paid_at < ${end}`);
  const [used] = await rows<{ minutes: number }>(sql`
    select coalesce(sum(minutes), 0)::int as minutes from credit_uses where status = 'active' and starts_at >= ${start} and starts_at < ${end}`);

  const byCategory = Object.fromEntries(prospects.map(p => [p.category, n(p.count)]));
  return {
    from, to,
    prospects: { total: prospects.reduce((s, p) => s + n(p.count), 0), byCategory },
    requests: { created: n(conv?.created), confirmed: n(conv?.confirmed), conversionRate: n(conv?.created) ? n(conv.confirmed) / n(conv.created) : null },
    rentals: { confirmed: n(rental?.count), revenueCents: n(rental?.cents) },
    trainings: { confirmed: n(training?.count), revenueCents: n(training?.cents), seats: n(fill?.seats), capacity: n(fill?.capacity), fillRate: n(fill?.capacity) ? n(fill.seats) / n(fill.capacity) : null },
    payments: { collectedOnlineCents: n(online?.paid) - n(online?.refunded), collectedManualCents: n(manual?.cents), refundedCents: n(online?.refunded), remainingCents: n(remaining?.cents) },
    packs: { sold: n(packs?.sold), hoursSold: n(packs?.hours), hoursUsed: Math.round(n(used?.minutes) / 60 * 10) / 10 },
  };
}
