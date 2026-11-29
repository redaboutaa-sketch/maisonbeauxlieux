// Rapport d'incompatibilités avec les règles proposées (lecture seule, aucune donnée personnelle : identifiants et dates).
//   PGOPTIONS="-c default_transaction_read_only=on" tsx script/planning-rules-report.ts > rapport.md
// Aucune réservation n'est annulée, déplacée ni modifiée : chaque cas est à traiter explicitement par l'équipe.
import { sql } from "drizzle-orm";
import { proposedSpaceRules, parisLocal, type Slot } from "../shared/agenda";

const { db } = await import("../server/db");
const { checkSchedule, slotsOverlap } = await import("../server/agenda/rooms");
const rules = { ...proposedSpaceRules, reason: "rapport" };
const now = new Date();
const lines: string[] = [];
const out = (line = "") => lines.push(line);
const fmt = (iso: string) => parisLocal(iso).replace("T", " ");
const window = (slot: Slot) => {
  try { const state = checkSchedule(rules, slot, new Date(0)); return state === "available" ? null : state === "appointment" ? "dimanche (sur rendez-vous)" : "hors 09:15–19:45 (marges comprises)"; }
  catch (error) { return (error as Error).message; }
};
try {
  await db.transaction(async tx => {
    await tx.execute(sql`set transaction read only`);
    const q = async <T,>(query: ReturnType<typeof sql>) => (await tx.execute(query)).rows as T[];
    out(`# Rapport · règles proposées (${parisLocal(now).replace("T", " ")}, base ${process.env.DATABASE_URL?.split("/").pop()?.split("?")[0]})`);
    out("Règles : capacité 5 personnes au total, préparation 15 min, nettoyage 15 min, délai 2 h, lun.–sam. 09:00–20:00 (client 09:15–19:45), dimanche sur rendez-vous, débuts par 15 min, 1 h puis pas de 30 min, demi-journée 4 h, journée 8 h.");
    const spaces = await q<{ id: number; name: string; rules: boolean }>(sql`select s.id, s.name, p.space_id is not null as rules from spaces s left join agenda_policies p on p.space_id = s.id where s.is_active order by s.id`);
    out("\n## Espaces actifs"); for (const s of spaces) out(`- #${s.id} ${s.name.split(" - ")[0]} : ${s.rules ? "règles enregistrées" : "aucune règle"}`);
    type Occ = { id: string; space_id: number; type: string; starts_at: Date; ends_at: Date; source: string };
    const occupations = await q<Occ>(sql`
      select id::text, space_id, type, starts_at, ends_at, 'planning' as source from agenda_occupations where released_at is null and ends_at > now()
      union all select 'reservation-' || b.id, b.space_id, b.booking_type, (b.date::date + b.start_time::time) at time zone 'Europe/Paris', (b.date::date + b.end_time::time) at time zone 'Europe/Paris', 'ancienne réservation'
        from bookings b where b.status = 'confirmed' and b.date is not null and b.start_time ~ '^\\d\\d:\\d\\d$' and b.end_time ~ '^\\d\\d:\\d\\d$' and b.space_id is not null and b.date::date >= current_date
      union all select 'forfait-' || f.id, f.space_id, 'forfait', (f.date::date + f.start_time::time) at time zone 'Europe/Paris', (f.date::date + f.end_time::time) at time zone 'Europe/Paris', 'créneau de forfait'
        from forfait_slots f join bookings b on b.id = f.booking_id where f.status = 'confirmed' and b.status = 'confirmed' and f.date::date >= current_date`);
    out(`\n## Occupations à venir (${occupations.length})`);
    let issues = 0;
    for (const o of occupations) {
      const slot = { start: new Date(o.starts_at).toISOString(), end: new Date(o.ends_at).toISOString() };
      const problems: string[] = [];
      if (["rental", "training", "forfait"].includes(o.type) || o.source !== "planning") { const w = window(slot); if (w) problems.push(w); }
      for (const other of occupations) {
        if (other.id <= o.id || other.space_id !== o.space_id) continue;
        const b = { start: new Date(other.starts_at).toISOString(), end: new Date(other.ends_at).toISOString() };
        const m = (x: Occ) => ["block", "closure"].includes(x.type) ? { before: 0, after: 0 } : { before: 15, after: 15 };
        if (slotsOverlap(slot, b, m(o), m(other))) problems.push(`moins de 30 min avec ${other.source} ${other.id.slice(0, 8)} (${fmt(b.start)})`);
      }
      if (problems.length) { issues++; out(`- ${o.source} ${o.id.slice(0, 8)} · espace #${o.space_id} · ${fmt(slot.start)}–${parisLocal(slot.end).slice(11)} : ${problems.join(" ; ")}`); }
    }
    if (!issues) out("- Aucune incompatibilité.");
    // Demandes ouvertes : créneau demandé confronté aux règles (aucune modification ; à traiter en proposant un autre créneau).
    const open = await q<{ thread_id: string; status: string; formula: string; guests: number; start: string; end: string }>(sql`
      select thread_id::text, status, form->>'formula' as formula, (form->>'guests')::int as guests, current_slot->>'start' as start, current_slot->>'end' as "end"
      from agenda_dossiers where kind = 'rental' and status in ('received','review','proposed') and current_slot is not null order by current_slot->>'start'`);
    out(`\n## Demandes de location ouvertes face aux règles (${open.length})`);
    for (const r of open) {
      const slot = { start: r.start, end: r.end };
      const problems: string[] = [];
      if (Date.parse(r.start) <= now.getTime()) problems.push("créneau passé");
      else { const w = window(slot); if (w) problems.push(w); }
      const minutes = (Date.parse(r.end) - Date.parse(r.start)) / 60_000;
      const rate = rules.rates.find(x => x.formula === r.formula);
      if (rate && !(minutes >= rate.min && minutes <= rate.max && (!rate.step || (minutes - rate.min) % rate.step === 0))) problems.push(`durée ${minutes} min non conforme à « ${r.formula} »`);
      if (r.guests > rules.capacity) problems.push(`${r.guests} personnes`);
      out(`- dossier ${r.thread_id.slice(0, 8)} · ${r.status} · ${fmt(slot.start)}–${parisLocal(slot.end).slice(11)} · ${r.formula} : ${problems.length ? problems.join(" ; ") : "conforme"}`);
    }
    const guests = await q<{ thread_id: string; guests: number; status: string }>(sql`select thread_id::text, (form->>'guests')::int as guests, status from agenda_dossiers
      where kind = 'rental' and status in ('received','review','proposed','confirmed') and (form->>'guests')::int > ${rules.capacity}`);
    out(`\n## Demandes de location au-delà de ${rules.capacity} personnes (${guests.length})`);
    for (const g of guests) out(`- dossier ${g.thread_id.slice(0, 8)} · ${g.guests} personnes · ${g.status} (signification du nombre à vérifier avec le client)`);
    const hasStaff = (await q<{ n: number }>(sql`select count(*)::int as n from information_schema.columns where table_name = 'agenda_sessions' and column_name = 'staff'`))[0].n > 0;
    const sessions = await q<{ id: string; capacity: number; staff: number | null; status: string; first_at: Date }>(hasStaff
      ? sql`select id::text, capacity, staff, status, first_at from agenda_sessions where status in ('draft','published') and last_at > now()`
      : sql`select id::text, capacity, null::int as staff, status, first_at from agenda_sessions where status in ('draft','published') and last_at > now()`);
    out(`\n## Sessions à venir (${sessions.length})`);
    for (const s of sessions) {
      const total = s.capacity + (s.staff ?? 1);
      if (s.staff == null || total > rules.capacity) out(`- session ${s.id.slice(0, 8)} (${fmt(new Date(s.first_at).toISOString())}) : ${s.capacity} places + ${s.staff ?? "? (non renseigné, 1 supposé)"} intervenant(s) = ${total}${total > rules.capacity ? ` > ${rules.capacity}` : ""}`);
    }
    // Réconciliation forfaits (utile après un retour arrière) : consommation active d'une réservation annulée ou refusée,
    // ou dont la durée a changé sans ajustement (écritures faites par une version antérieure). Correction : direction, tracée.
    const hasUses = (await q<{ present: boolean }>(sql`select to_regclass('credit_uses') is not null as present`))[0].present;
    if (hasUses) {
      const drift = await q<{ thread_id: string; booking_id: number; minutes: number; status: string; slot_minutes: number | null }>(sql`
        select u.thread_id::text, u.booking_id, u.minutes, d.status,
          (extract(epoch from ((d.current_slot->>'end')::timestamptz - (d.current_slot->>'start')::timestamptz)) / 60)::int as slot_minutes
        from credit_uses u join agenda_dossiers d on d.thread_id = u.thread_id where u.status = 'active'`);
      const bad = drift.filter(r => !["confirmed", "completed"].includes(r.status) || (r.slot_minutes != null && r.slot_minutes !== r.minutes));
      out(`\n## Réconciliation des forfaits (${bad.length} écart(s) sur ${drift.length} consommation(s) active(s))`);
      for (const r of bad) out(`- dossier ${r.thread_id.slice(0, 8)} · forfait #${r.booking_id} : ${r.minutes} min consommées, dossier « ${r.status} »${r.slot_minutes !== r.minutes ? `, créneau actuel ${r.slot_minutes} min` : ""} — correction explicite de la direction à décider`);
    }
    const hasValidity = (await q<{ present: boolean }>(sql`select to_regclass('credit_validity') is not null as present`))[0].present;
    const forfaits = await q<{ id: number; type: string; status: string; payment: string; expires: string | null }>(hasValidity
      ? sql`select b.id, b.booking_type as type, b.status, b.payment_status as payment, v.expires_on as expires from bookings b left join credit_validity v on v.booking_id = b.id where b.booking_type like 'forfait_%' order by b.id`
      : sql`select b.id, b.booking_type as type, b.status, b.payment_status as payment, null as expires from bookings b where b.booking_type like 'forfait_%' order by b.id`);
    out(`\n## Forfaits (${forfaits.length}) : date d’achat validée`);
    for (const f of forfaits) out(`- forfait #${f.id} (${f.type}, ${f.status}, paiement ${f.payment}) : ${f.expires ? `échéance enregistrée, premier jour sans validité ${f.expires}` : "aucune date d’achat validée (aucun champ de paiement daté) — validité non appliquée, à signaler"}`);
  });
  console.log(lines.join("\n"));
} finally {
  await db.$client.end();
}
