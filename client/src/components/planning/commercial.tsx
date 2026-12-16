// Indicateurs commerciaux (direction) : données réelles de la base, période choisie ; aucune valeur fictive.
// Règles de calcul : docs/indicateurs-commerciaux.md.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { categories } from "@shared/support";

type Indicators = {
  prospects: { total: number; byCategory: Record<string, number> };
  requests: { created: number; confirmed: number; conversionRate: number | null };
  rentals: { confirmed: number; revenueCents: number };
  trainings: { confirmed: number; revenueCents: number; seats: number; capacity: number; fillRate: number | null };
  payments: { collectedOnlineCents: number; collectedManualCents: number; refundedCents: number; remainingCents: number };
  packs: { sold: number; hoursSold: number; hoursUsed: number };
};
const eur = (cents: number) => (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const pct = (v: number | null) => v == null ? "—" : `${Math.round(v * 100)} %`;
const iso = (d: Date) => d.toISOString().slice(0, 10);

export function CommercialPanel() {
  const now = new Date();
  const [from, setFrom] = useState(iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))));
  const [to, setTo] = useState(iso(now));
  const data = useQuery<Indicators>({ queryKey: [`/api/team/planning/commercial?from=${from}&to=${to}`] });
  const d = data.data;
  const tile = (label: string, value: string, note?: string) => <div className="pl-card p-3"><p className="text-xs text-[color:var(--pl-muted)]">{label}</p><p className="text-lg font-semibold">{value}</p>{note && <p className="text-xs text-[color:var(--pl-muted)]">{note}</p>}</div>;
  return <details className="pl-card p-4" data-testid="commercial-indicators">
    <summary className="cursor-pointer font-semibold">Indicateurs commerciaux (direction)</summary>
    <div className="mt-3 flex flex-wrap items-end gap-3 text-sm">
      <label className="grid gap-1">Du<input type="date" value={from} onChange={e => e.target.value && setFrom(e.target.value)} /></label>
      <label className="grid gap-1">Au<input type="date" value={to} onChange={e => e.target.value && setTo(e.target.value)} /></label>
    </div>
    {data.isError && <p role="alert" className="pl-alert mt-3">Indicateurs indisponibles.</p>}
    {d && <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      {tile("Prospects (demandes reçues)", String(d.prospects.total), Object.entries(d.prospects.byCategory).map(([k, v]) => `${categories[k as keyof typeof categories] ?? k} ${v}`).join(" · ") || "Aucune")}
      {tile("Taux de conversion", pct(d.requests.conversionRate), `${d.requests.confirmed} confirmées / ${d.requests.created} demandes de location ou d’inscription`)}
      {tile("Inscriptions confirmées", String(d.trainings.confirmed), `Remplissage ${pct(d.trainings.fillRate)} (${d.trainings.seats}/${d.trainings.capacity} places)`)}
      {tile("Locations confirmées", String(d.rentals.confirmed))}
      {tile("CA formations (confirmé)", eur(d.trainings.revenueCents), "Montants validés TTC, sessions de la période")}
      {tile("CA coworking (confirmé)", eur(d.rentals.revenueCents), "Montants validés TTC, créneaux de la période")}
      {tile("Encaissé", eur(d.payments.collectedOnlineCents + d.payments.collectedManualCents), `En ligne ${eur(d.payments.collectedOnlineCents)} (net) · hors ligne ${eur(d.payments.collectedManualCents)}`)}
      {tile("Reste à régler", eur(d.payments.remainingCents), "Réservations confirmées de la période")}
      {tile("Remboursements", eur(d.payments.refundedCents), "Sur les paiements en ligne de la période")}
      {tile("Packs d’heures", `${d.packs.sold} vendu${d.packs.sold > 1 ? "s" : ""}`, `${d.packs.hoursSold} h vendues · ${d.packs.hoursUsed} h utilisées`)}
    </div>}
    <p className="mt-3 text-xs text-[color:var(--pl-muted)]">Le chiffre d’affaires confirmé (montants validés) se distingue des encaissements réels (paiements reçus). Taux d’occupation des espaces : non calculé (définition des heures disponibles à valider).</p>
  </details>;
}
