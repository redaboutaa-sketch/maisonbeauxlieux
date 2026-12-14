// Administration › Packs d'heures : catalogue (grille, prix par espace, prix horaire équivalent, validité appliquée,
// vente par pack), packs détenus par les clients (solde, consommations, paiement, remboursement) et ajustements tracés.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supportApi, supportError } from "@/lib/support-api";
import { formatParis } from "@shared/agenda";

type Admin = {
  globalSales: { enabled: boolean; reason: string | null; setting: boolean }; gridValidities: "confirmed" | "proposed"; validityFrom: string | null; canAdjust: boolean;
  catalog: { hours: number; name: string; enabled: boolean; validity: string | null; proposedValidityDays: number | null; saleSetting: boolean;
    prices: { spaceId: number; space: string; price: string | null; hourly: string | null }[] }[];
  packs: { id: number; hours: number; client: { name: string; email: string }; space: string | null; status: string; paymentStatus: string; amount: string; createdAt: string;
    balance: { totalMinutes: number; usedMinutes: number; remainingMinutes: number; availableMinutes: number; active: boolean;
      validity: { status: string; purchasedOn?: string; validUntil?: string; note?: string } } | null;
    order: { reference: string; payment: string; paidAt: string | null; amountCents: number; refund: string; refundedCents: number; livemode: boolean } | null;
    uses: { threadId: string; minutes: number; startsAt: string; status: string; space: string | null }[];
    movements: { kind: string; minutes: number; source: string; reason: string | null; at: string }[] }[];
};
const h = (m: number) => `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, "0")}` : ""}`;
const euro = (v: string | number) => Number(v).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const statusLabels: Record<string, string> = { confirmed: "Actif", cancelled: "Désactivé", refunded: "Remboursé", pending: "En attente" };
const refundLabels: Record<string, string> = { pending: "remboursement en cours", succeeded: "remboursé", failed: "remboursement en échec" };

export function Packs() {
  const cache = useQueryClient();
  const path = "/api/team/planning/packs";
  const query = useQuery({ queryKey: [path], queryFn: () => supportApi<Admin>(path), staleTime: 0 });
  const [filter, setFilter] = useState("");
  const [target, setTarget] = useState<{ kind: "sale"; hours: number; enabled: boolean } | { kind: "status"; id: number; status: "confirmed" | "cancelled" | "refunded" } | null>(null);
  const [reason, setReason] = useState("");
  const act = useMutation({
    mutationFn: () => target!.kind === "sale" ? supportApi(`/api/team/planning/team/settings/pack_sale_${target!.hours}h`, "PUT", { enabled: target!.enabled, reason })
      : supportApi(`${path}/${target!.id}/status`, "POST", { status: target!.status, reason }),
    onSuccess: () => { setTarget(null); setReason(""); cache.invalidateQueries({ predicate: q => String(q.queryKey[0]).startsWith("/api/") }); },
  });
  const d = query.data;
  if (query.isLoading) return <p role="status">Chargement…</p>;
  if (query.error || !d) return <p className="pl-alert" role="alert">{supportError(query.error)}</p>;
  const rows = d.packs.filter(p => !filter || `${p.client.name} ${p.client.email} ${p.space ?? ""}`.toLowerCase().includes(filter.toLowerCase()));
  const form = target && <form className="pl-card space-y-2" onSubmit={e => { e.preventDefault(); act.mutate(); }}>
    <p className="text-sm font-medium">{target.kind === "sale" ? `${target.enabled ? "Ouvrir" : "Fermer"} la vente en ligne du pack ${target.hours} h`
      : target.status === "confirmed" ? "Réactiver ce pack" : target.status === "refunded" ? "Clôturer ce pack (remboursé dans Stripe) : plus aucune heure disponible" : "Désactiver ce pack : plus aucune heure disponible"}</p>
    {target.kind === "status" && target.status !== "confirmed" && <p className="pl-note">Les heures déjà consommées restent consommées. Aucun remboursement n’est déclenché ici : il se fait dans le Dashboard Stripe.</p>}
    <label className="pl-field"><span>Motif *</span><input value={reason} onChange={e => setReason(e.target.value)} minLength={4} maxLength={400} required /></label>
    {act.error && <p className="pl-alert" role="alert">{supportError(act.error)}</p>}
    <div className="flex gap-2"><button type="submit" className="pl-btn pl-btn-primary" disabled={act.isPending || reason.trim().length < 4}>Valider</button>
      <button type="button" className="pl-btn" onClick={() => setTarget(null)}>Annuler</button></div>
  </form>;
  return <section className="space-y-5" aria-labelledby="packs-titre" data-testid="admin-packs">
    <h1 id="packs-titre" className="pl-title">Packs d’heures</h1>
    <div className="pl-card space-y-1 text-sm">
      <p><strong>Vente en ligne {d.globalSales.enabled ? "ouverte" : "fermée"}</strong>{d.globalSales.reason ? ` · ${d.globalSales.reason}` : ""}</p>
      <p>Validités de la grille : {d.gridValidities === "confirmed" ? "confirmées (appliquées)" : "proposées, non appliquées"} · règle appliquée aux achats en ligne : {d.catalog[0]?.validity ?? "aucune"}
        {d.validityFrom ? ` (en vigueur depuis le ${d.validityFrom.split("-").reverse().join("/")})` : ""}.</p>
      <p className="text-[color:var(--pl-muted)]">Ouverture générale et fermeture : Plus › Équipe et accès (réglage de la direction). Les prix se modifient dans la grille tarifaire et les fiches des espaces.</p>
    </div>
    <h2 className="pl-h2">Catalogue</h2>
    {form && target?.kind === "sale" && form}
    <div className="overflow-x-auto"><table className="w-full text-sm" data-testid="packs-catalog">
      <thead><tr className="text-left text-[color:var(--pl-muted)]"><th className="py-1 pr-3">Pack</th><th className="pr-3">Validité appliquée</th><th className="pr-3">Prix par espace (prix horaire)</th><th className="pr-3">Vente</th></tr></thead>
      <tbody>{d.catalog.map(c => <tr key={c.hours} className="border-t align-top">
        <td className="py-2 pr-3 font-medium">{c.name} · {c.hours} h</td>
        <td className="pr-3">{c.validity ?? "—"}{c.proposedValidityDays ? <><br /><span className="text-xs text-[color:var(--pl-muted)]">Grille : {c.proposedValidityDays} jours proposés (non confirmés)</span></> : null}</td>
        <td className="pr-3">{c.prices.map(p => <span key={p.spaceId} className="mr-3 inline-block">{p.space} : {p.price ? `${euro(p.price)} (${euro(p.hourly!)}/h)` : "—"}</span>)}</td>
        <td className="pr-3"><span className="pl-chip" data-tone={c.enabled ? "ok" : undefined}>{c.enabled ? "En vente" : c.saleSetting ? "Fermée (réglage général)" : "Fermée"}</span>
          {d.canAdjust && <button type="button" className="ml-2 underline" onClick={() => { setTarget({ kind: "sale", hours: c.hours, enabled: !c.saleSetting }); setReason(""); }}>{c.saleSetting ? "Fermer" : "Ouvrir"}</button>}</td>
      </tr>)}</tbody></table></div>
    <h2 className="pl-h2">Packs des clients ({d.packs.length})</h2>
    <input className="pl-input w-full max-w-sm" placeholder="Rechercher un client ou un espace" value={filter} onChange={e => setFilter(e.target.value)} aria-label="Rechercher un client ou un espace" />
    {form && target?.kind === "status" && form}
    {!rows.length ? <p className="pl-note">Aucun pack.</p> : <ul className="space-y-3">{rows.map(p => <li key={p.id} className="pl-card space-y-1 text-sm" data-testid={`admin-pack-${p.id}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium">Pack {p.hours} h · {p.space ?? "tous espaces"} · {p.client.name} <span className="text-[color:var(--pl-muted)]">{p.client.email}</span></p>
        <span className="pl-chip" data-tone={p.status === "confirmed" && p.balance?.active ? "ok" : "warn"}>{statusLabels[p.status] ?? p.status}{p.balance?.validity.status === "expired" ? " · expiré" : ""}</span>
      </div>
      {p.balance && <p>Consommées {h(p.balance.usedMinutes)} sur {h(p.balance.totalMinutes)} · solde {h(Math.max(p.balance.remainingMinutes, 0))} · disponible {h(p.balance.availableMinutes)}
        {p.balance.validity.purchasedOn ? ` · acheté le ${p.balance.validity.purchasedOn.split("-").reverse().join("/")} · valable jusqu’au ${p.balance.validity.validUntil!.split("-").reverse().join("/")}` : ` · ${p.balance.validity.note ?? ""}`}</p>}
      <p className="text-[color:var(--pl-muted)]">{euro(p.amount)} · {p.order ? `paiement en ligne ${p.order.reference}${p.order.paidAt ? ` le ${formatParis(p.order.paidAt)}` : ""}${!p.order.livemode ? " (test)" : ""}${p.order.refund !== "none" ? ` · ${refundLabels[p.order.refund] ?? p.order.refund}${p.order.refundedCents ? ` ${euro(p.order.refundedCents / 100)}` : ""}` : ""}` : "acquis hors paiement en ligne"}</p>
      {(p.uses.length > 0 || p.movements.length > 0) && <details><summary>Historique ({p.uses.length} réservation(s), {p.movements.length} mouvement(s))</summary>
        <ul className="mt-1 space-y-0.5 text-xs">{p.uses.map(u => <li key={u.threadId}>{formatParis(u.startsAt)} · {u.space ?? ""} · {h(u.minutes)} {u.status === "active" ? "débitées" : "rendues"}</li>)}
          {p.movements.map((m, i) => <li key={`m${i}`} className="text-[color:var(--pl-muted)]">{formatParis(m.at)} · {m.kind} · {m.minutes ? h(Math.abs(m.minutes)) : ""} · {m.source}{m.reason ? ` · ${m.reason}` : ""}</li>)}</ul></details>}
      {d.canAdjust && <div className="flex flex-wrap gap-2 pt-1">
        {p.status === "confirmed" && <button type="button" className="pl-btn" onClick={() => { setTarget({ kind: "status", id: p.id, status: "refunded" }); setReason(""); }}>Clôturer (remboursé)</button>}
        {p.status === "confirmed" && <button type="button" className="pl-btn" onClick={() => { setTarget({ kind: "status", id: p.id, status: "cancelled" }); setReason(""); }}>Désactiver</button>}
        {p.status === "cancelled" && p.paymentStatus === "paid" && <button type="button" className="pl-btn" onClick={() => { setTarget({ kind: "status", id: p.id, status: "confirmed" }); setReason(""); }}>Réactiver</button>}
      </div>}
    </li>)}</ul>}
  </section>;
}
