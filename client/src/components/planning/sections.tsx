import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Schedule, Slot } from "@shared/agenda";
import { supportApi, supportError } from "@/lib/support-api";
import { PolicyEditor, BlockForm } from "@/components/agenda/admin-planning";
import { T, hhmm, longDay, roleLabels, roomShort, dayOf, newKey, type Overview, type Role } from "./api";

type Reservation = { threadId: string; reference: string; name: string; space: string | null; slot: Slot | null; status: string; proposal: Slot | null; price: string | null;
  retro?: boolean; settlement?: { state: string; label: string; remainingCents: number } | null };
type ReservationFilter = "upcoming" | "past" | "completed" | "unpaid" | "cancelled";

export function Reservations({ legacy, open, amounts = false }: { legacy?: ReactNode; open: (threadId: string) => void; amounts?: boolean }) {
  const [filter, setFilter] = useState<ReservationFilter>("upcoming");
  const rows = useQuery<Reservation[]>({ queryKey: [`${T}/reservations?filter=${filter}`], staleTime: 0 });
  return <div className="space-y-4">
    <h1 className="pl-h1">Réservations</h1>
    <div className="flex flex-wrap gap-1" role="group" aria-label="Filtre">
      {([["upcoming", "Confirmées à venir"], ["past", "Passées"], ["completed", "Prestations réalisées"], ...(amounts ? [["unpaid", "Passées non réglées"]] : []), ["cancelled", "Annulées"]] as [ReservationFilter, string][]).map(([k, v]) =>
        <button key={k} type="button" className="pl-btn" aria-pressed={filter === k} onClick={() => setFilter(k)}>{v}</button>)}
    </div>
    {rows.isError && <p role="alert" className="pl-alert">{supportError(rows.error)}</p>}
    <ul className="space-y-2">{rows.data?.map(r => <li key={r.threadId} className="pl-card p-3 text-sm">
      <button type="button" className="w-full text-left" onClick={() => open(r.threadId)} data-thread={r.threadId}>
        <strong>{r.slot ? `${longDay(dayOf(r.slot.start))}, ${hhmm(r.slot.start)}–${hhmm(r.slot.end)}` : "Sans créneau"}</strong> · {r.space} · {r.name} · {r.reference}
        {r.proposal && <span className="pl-chip ml-1" data-tone="warn">Déplacement proposé</span>}{r.price && <span className="ml-1">· {Number(r.price).toLocaleString("fr-FR", { style: "currency", currency: "EUR" })}</span>}
        {r.status === "completed" && <span className="pl-chip ml-1" data-tone="ok">Réalisée</span>}{r.retro && <span className="pl-chip ml-1">Régularisée</span>}
        {r.settlement && <span className="pl-chip ml-1" data-tone={["unpaid", "partial", "failed", "expired", "verify"].includes(r.settlement.state) ? "warn" : undefined}>{r.settlement.label}{r.settlement.remainingCents > 0 ? ` · reste ${(r.settlement.remainingCents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" })}` : ""}</span>}
      </button></li>)}</ul>
    {rows.data?.length === 0 && <p>Aucune réservation dans ce filtre.</p>}
    {legacy && <details className="pl-card p-3"><summary className="cursor-pointer font-medium">Anciennes réservations (avant le nouveau module) · lecture et annulation tracée</summary><div className="mt-3">{legacy}</div></details>}
  </div>;
}

export function Spaces({ catalog, overview }: { catalog?: ReactNode; overview?: Overview }) {
  const rooms = useQuery<{ id: number; name: string }[]>({ queryKey: ["/api/spaces"] });
  const [room, setRoom] = useState("");
  const policy = useQuery<{ policy: Schedule | null }>({ queryKey: [`/api/admin/agenda/rooms/${room}`], enabled: Boolean(room), staleTime: 0 });
  return <div className="space-y-4">
    <h1 className="pl-h1">Espaces</h1>
    {overview && overview.missingRules.length > 0 && <div className="pl-note"><p className="font-medium">Règles à fournir par la direction</p>
      <ul className="list-disc pl-5">{overview.missingRules.map(r => <li key={r.spaceId}>{r.name} : {r.missing.join(", ")}</li>)}</ul>
      <p className="mt-1">Pour chaque espace : plages d’ouverture par jour, capacité locative, marges de préparation et de nettoyage (min), délai minimum de réservation, bornes de durée de chaque formule. Les prix restent ceux du catalogue.</p></div>}
    <section className="pl-card space-y-3 p-4"><h2 className="pl-h2">Règles d’ouverture d’un espace</h2>
      <label className="pl-field max-w-sm"><span>Espace</span><select value={room} onChange={e => setRoom(e.target.value)}><option value="">Choisir</option>{(rooms.data ?? []).map(r => <option key={r.id} value={r.id}>{roomShort(r.name)}</option>)}</select></label>
      {policy.isError && <p role="alert" className="pl-alert">{supportError(policy.error)}</p>}
      {room && policy.data && <PolicyEditor key={room} roomId={room} init={policy.data.policy} />}
    </section>
    <BlockForm rooms={(rooms.data ?? []) as never} />
    {catalog && <details className="pl-card p-3"><summary className="cursor-pointer font-medium">Fiches des espaces (catalogue du site)</summary><div className="mt-3">{catalog}</div></details>}
  </div>;
}

type TeamData = { members: { id: number; firstName: string; lastName: string; email: string; effective: Role | "direction"; retroGrant?: { enabled: boolean; reason: string; updatedAt: string } | null }[];
  settings: { key: string; label: string; enabled: boolean; reason: string | null; updatedAt: string | null; history?: { to: string | null; reason: string | null; at: string; by: string | null }[] }[]; decisions?: { key: string; label: string }[];
  vat?: { rateBp: number | null; rates: { bp: number; label: string }[]; history: { to: string | null; reason: string | null; at: string; by: string | null }[] } };

/** Taux de TVA applicable (direction) : jamais supposé ; motif et confirmation explicite ; historique. */
function VatRate({ vat, htOn, refresh }: { vat: NonNullable<TeamData["vat"]>; htOn: boolean; refresh: () => void }) {
  const [rate, setRate] = useState<string>(vat.rateBp == null ? "" : String(vat.rateBp));
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const save = useMutation({ mutationFn: () => supportApi(`${T}/team/vat-rate`, "PUT", { rateBp: rate ? Number(rate) : null, reason, confirmed: true }),
    onSuccess: () => { setReason(""); setConfirmed(false); refresh(); } });
  const current = vat.rates.find(r => r.bp === vat.rateBp)?.label;
  return <div className="space-y-1 rounded border p-2 text-sm" data-testid="vat-rate">
    <p><strong>Taux de TVA applicable aux tarifs horaires HT</strong> · {current ? <span className="pl-chip" data-tone="ok">{current}</span> : <span className="pl-chip">Non confirmé</span>}
      {htOn && !current && " · « Tarifs horaires HT » reste sans effet tant qu’aucun taux n’est confirmé."}</p>
    <p className="text-xs">À confirmer d’après le régime fiscal de la société (expert-comptable). Aucun montant déjà accepté ou encaissé n’est modifié ; seuls les nouveaux devis à l’heure l’utilisent, si « Tarifs horaires HT » est activé.</p>
    <div className="flex flex-wrap items-end gap-2">
      <label className="pl-field"><span>Taux</span><select value={rate} onChange={e => setRate(e.target.value)}><option value="">Non confirmé</option>{vat.rates.map(r => <option key={r.bp} value={r.bp}>{r.label}</option>)}</select></label>
      <label className="pl-field"><span>Motif</span><input value={reason} onChange={e => setReason(e.target.value)} maxLength={400} /></label>
      <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} /> Je confirme ce taux</label>
      <button type="button" className="pl-btn" disabled={!confirmed || reason.trim().length < 4 || save.isPending || rate === (vat.rateBp == null ? "" : String(vat.rateBp))} onClick={() => save.mutate()}>Enregistrer</button>
    </div>
    {save.error && <p role="alert" className="pl-alert">{supportError(save.error)}</p>}
    {vat.history.length > 0 && <details className="text-xs"><summary className="cursor-pointer">Historique ({vat.history.length})</summary><ul className="mt-1 space-y-1">
      {vat.history.map((h, i) => <li key={i}>{new Date(h.at).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })} · {h.to}{h.by ? ` par ${h.by}` : ""}{h.reason ? ` · ${h.reason}` : ""}</li>)}</ul></details>}
  </div>;
}

export function TeamAccess({ legacy }: { legacy?: ReactNode }) {
  const cache = useQueryClient();
  const data = useQuery<TeamData>({ queryKey: [`${T}/team`], staleTime: 0 });
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"accueil" | "planning">("accueil");
  const [verified, setVerified] = useState(false);
  const refresh = () => cache.invalidateQueries({ queryKey: [`${T}/team`] });
  const grant = useMutation({ mutationFn: () => supportApi(`${T}/team/roles`, "POST", { email, role, verified: true }), onSuccess: () => { setEmail(""); setVerified(false); refresh(); } });
  const revoke = useMutation({ mutationFn: (id: number) => supportApi(`${T}/team/roles/${id}/revoke`, "POST", { key: newKey() }), onSuccess: refresh });
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const setting = useMutation({ mutationFn: (s: { key: string; enabled: boolean }) => supportApi(`${T}/team/settings/${s.key}`, "PUT", { enabled: s.enabled, reason: reasons[s.key] || "" }), onSuccess: refresh });
  const retroOn = Boolean(data.data?.settings.find(s => s.key === "retro_management")?.enabled);
  const grantRetro = useMutation({ mutationFn: (g: { id: number; enabled: boolean }) => supportApi(`${T}/team/retro-grants/${g.id}`, "PUT", { enabled: g.enabled, reason: reasons[`grant-${g.id}`] || "" }), onSuccess: refresh });
  return <div className="space-y-4">
    <h1 className="pl-h1">Équipe et accès</h1>
    {data.isError && <p role="alert" className="pl-alert">{supportError(data.error)}</p>}
    <section className="pl-card space-y-2 p-4"><h2 className="pl-h2">Rôles</h2>
      <p className="text-sm">Direction = administrateurs existants. Un rôle n’est jamais déduit : il est accordé nommément à un compte existant, vérifié avec la personne.</p>
      <ul className="space-y-1 text-sm">{data.data?.members.map(m => <li key={`${m.id}-${m.effective}`} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2">
        <span className="break-all">{m.firstName} {m.lastName} · {m.email}</span><span className="pl-chip">{m.effective === "direction" ? "Direction" : roleLabels[m.effective as Role]}</span>
        {m.effective !== "direction" && m.effective !== "agent" && <button type="button" className="pl-btn" onClick={() => revoke.mutate(m.id)}>Retirer le rôle</button>}
        {m.effective === "planning" && <div className="flex w-full flex-wrap items-end gap-2 border-t pt-2" data-testid={`retro-grant-${m.id}`}>
          <span className="text-xs">Gestion rétroactive des réservations : {m.retroGrant?.enabled ? <span className="pl-chip" data-tone="ok">Accordée</span> : <span className="pl-chip">Non accordée</span>}
            {m.retroGrant?.enabled && !retroOn && " (sans effet tant que la décision est désactivée)"}</span>
          <label className="pl-field"><span>Motif</span><input value={reasons[`grant-${m.id}`] ?? ""} onChange={e => setReasons({ ...reasons, [`grant-${m.id}`]: e.target.value })} maxLength={400} /></label>
          <button type="button" className="pl-btn" disabled={(reasons[`grant-${m.id}`] ?? "").trim().length < 4 || grantRetro.isPending} onClick={() => grantRetro.mutate({ id: m.id, enabled: !m.retroGrant?.enabled })}>
            {m.retroGrant?.enabled ? "Retirer la permission" : "Accorder la permission"}</button>
        </div>}
      </li>)}</ul>
      {grantRetro.error && <p role="alert" className="pl-alert">{supportError(grantRetro.error)}</p>}
      <form className="grid gap-2 sm:grid-cols-3" onSubmit={e => { e.preventDefault(); if (verified && !grant.isPending) grant.mutate(); }}>
        <label className="pl-field"><span>E-mail d’un compte existant</span><input type="email" required value={email} onChange={e => { setEmail(e.target.value); setVerified(false); }} /></label>
        <label className="pl-field"><span>Rôle</span><select value={role} onChange={e => setRole(e.target.value as "accueil")}><option value="accueil">Équipe accueil</option><option value="planning">Responsable planning</option></select></label>
        <label className="flex items-end gap-2 text-sm"><input type="checkbox" checked={verified} onChange={e => setVerified(e.target.checked)} />Compte vérifié avec la personne</label>
        <button type="submit" className="pl-btn pl-btn-primary" disabled={!verified || grant.isPending}>Accorder le rôle</button>
      </form>
      {(grant.error || revoke.error) && <p role="alert" className="pl-alert">{supportError(grant.error || revoke.error)}</p>}
    </section>
    <section className="pl-card space-y-2 p-4"><h2 className="pl-h2">Décisions de la direction</h2>
      <p className="text-sm">Décisions arrêtées le 29/11/2026. Chaque changement exige un motif et reste tracé.</p>
      {data.data?.decisions?.map(d => <p key={d.key} className="rounded border p-2 text-sm"><strong>{d.label}</strong> · <span className="pl-chip">Fixée</span></p>)}
      {data.data?.settings.map(s => <div key={s.key} className="space-y-1 rounded border p-2 text-sm">
        <p><strong>{s.label}</strong> · {s.enabled ? <span className="pl-chip" data-tone="ok">Activée</span> : <span className="pl-chip">Désactivée</span>}{s.reason && ` · ${s.reason}`}</p>
        <div className="flex flex-wrap items-end gap-2"><label className="pl-field"><span>Motif</span><input value={reasons[s.key] ?? ""} onChange={e => setReasons({ ...reasons, [s.key]: e.target.value })} maxLength={400} /></label>
          <button type="button" className="pl-btn" disabled={(reasons[s.key] ?? "").trim().length < 4 || setting.isPending} onClick={() => setting.mutate({ key: s.key, enabled: !s.enabled })}>{s.enabled ? "Désactiver" : "Activer"}</button></div>
        {s.history && s.history.length > 0 && <details className="text-xs"><summary className="cursor-pointer">Historique ({s.history.length})</summary><ul className="mt-1 space-y-1">
          {s.history.map((h, i) => <li key={i}>{new Date(h.at).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })} · {h.to === "enabled" ? "activée" : "désactivée"}{h.by ? ` par ${h.by}` : ""}{h.reason ? ` · ${h.reason}` : ""}</li>)}</ul></details>}
      </div>)}
      {setting.error && <p role="alert" className="pl-alert">{supportError(setting.error)}</p>}
      {data.data?.vat && <VatRate vat={data.data.vat} htOn={Boolean(data.data.settings.find(s => s.key === "hourly_prices_ht")?.enabled)} refresh={refresh} />}
    </section>
    {legacy && <details className="pl-card p-3"><summary className="cursor-pointer font-medium">Messagerie d’équipe complète (accès agents, journal des e-mails)</summary><div className="mt-3">{legacy}</div></details>}
  </div>;
}
