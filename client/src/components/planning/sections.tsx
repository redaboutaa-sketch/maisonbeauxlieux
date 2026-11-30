import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Schedule, Slot } from "@shared/agenda";
import { supportApi, supportError } from "@/lib/support-api";
import { PolicyEditor, BlockForm } from "@/components/agenda/admin-planning";
import { T, hhmm, longDay, roleLabels, roomShort, dayOf, newKey, type Overview, type Role } from "./api";

type Reservation = { threadId: string; reference: string; name: string; space: string | null; slot: Slot | null; status: string; proposal: Slot | null; price: string | null };

export function Reservations({ legacy, open }: { legacy?: ReactNode; open: (threadId: string) => void }) {
  const [filter, setFilter] = useState<"upcoming" | "past" | "cancelled">("upcoming");
  const rows = useQuery<Reservation[]>({ queryKey: [`${T}/reservations?filter=${filter}`], staleTime: 0 });
  return <div className="space-y-4">
    <h1 className="pl-h1">Réservations</h1>
    <div className="flex flex-wrap gap-1" role="group" aria-label="Filtre">
      {([["upcoming", "Confirmées à venir"], ["past", "Passées"], ["cancelled", "Annulées"]] as const).map(([k, v]) =>
        <button key={k} type="button" className="pl-btn" aria-pressed={filter === k} onClick={() => setFilter(k)}>{v}</button>)}
    </div>
    {rows.isError && <p role="alert" className="pl-alert">{supportError(rows.error)}</p>}
    <ul className="space-y-2">{rows.data?.map(r => <li key={r.threadId} className="pl-card p-3 text-sm">
      <button type="button" className="w-full text-left" onClick={() => open(r.threadId)} data-thread={r.threadId}>
        <strong>{r.slot ? `${longDay(dayOf(r.slot.start))}, ${hhmm(r.slot.start)}–${hhmm(r.slot.end)}` : "Sans créneau"}</strong> · {r.space} · {r.name} · {r.reference}
        {r.proposal && <span className="pl-chip ml-1" data-tone="warn">Déplacement proposé</span>}{r.price && <span className="ml-1">· {Number(r.price).toLocaleString("fr-FR", { style: "currency", currency: "EUR" })}</span>}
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

type TeamData = { members: { id: number; firstName: string; lastName: string; email: string; effective: Role | "direction" }[];
  settings: { key: string; label: string; enabled: boolean; reason: string | null; updatedAt: string | null }[]; decisions?: { key: string; label: string }[] };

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
  return <div className="space-y-4">
    <h1 className="pl-h1">Équipe et accès</h1>
    {data.isError && <p role="alert" className="pl-alert">{supportError(data.error)}</p>}
    <section className="pl-card space-y-2 p-4"><h2 className="pl-h2">Rôles</h2>
      <p className="text-sm">Direction = administrateurs existants. Un rôle n’est jamais déduit : il est accordé nommément à un compte existant, vérifié avec la personne.</p>
      <ul className="space-y-1 text-sm">{data.data?.members.map(m => <li key={`${m.id}-${m.effective}`} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2">
        <span className="break-all">{m.firstName} {m.lastName} · {m.email}</span><span className="pl-chip">{m.effective === "direction" ? "Direction" : roleLabels[m.effective as Role]}</span>
        {m.effective !== "direction" && m.effective !== "agent" && <button type="button" className="pl-btn" onClick={() => revoke.mutate(m.id)}>Retirer le rôle</button>}
      </li>)}</ul>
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
      </div>)}
      {setting.error && <p role="alert" className="pl-alert">{supportError(setting.error)}</p>}
    </section>
    {legacy && <details className="pl-card p-3"><summary className="cursor-pointer font-medium">Messagerie d’équipe complète (accès agents, journal des e-mails)</summary><div className="mt-3">{legacy}</div></details>}
  </div>;
}
