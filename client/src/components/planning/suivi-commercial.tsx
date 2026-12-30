// Administration › Suivi commercial : prospects à relancer, chiffres de la période, heures offertes. Règles : docs/suivi-commercial.md.
import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatParis, fundingModes, fundingStates, parisLocal, rentalStates, trainingStates } from "@shared/agenda";
import { actionKinds, FOLLOW_UP_DAYS, outcomes, prospectStates, sources, type ActionKind, type Outcome, type ProspectState, type Source } from "@shared/commercial";
import { bookingStates } from "@shared/modeles";
import { categories } from "@shared/support";
import { supportApi, supportError } from "@/lib/support-api";
import { useUrlState, type Permissions } from "./api";

const T = "/api/team/commercial";
type Prospect = { id: string; reference: string; name: string; email: string | null; phone: string | null; category: string; subject: string; label: string | null; createdAt: string; dossier: string | null; funding: string | null;
  source: Source | null; app: boolean; nextOn: string | null; outcome: Outcome; reason: string | null; lastTeamAt: string | null; state: ProspectState; actions: { kind: ActionKind; note: string; at: string; by: string }[] };
type Totals = { granted: number; people: number; usedMinutes: number; remainingMinutes: number; expiredMinutes: number; waiting: number };
type Figures = { money: boolean; prospects: { total: number; byCategory: Record<string, number> }; requests: { created: number; confirmed: number; conversionRate: number | null };
  rentals: { confirmed: number; revenueCents: number | null }; trainings: { confirmed: number; revenueCents: number | null; seats: number; capacity: number; fillRate: number | null };
  payments: { collectedOnlineCents: number; collectedManualCents: number; refundedCents: number; remainingCents: number } | null; packs: { sold: number; hoursSold: number; hoursUsed: number };
  byTraining: { title: string; requests: number; converted: number; sessions: number; seats: number; capacity: number; cents: number | null }[]; funding: { funding: string; status: string; count: number }[];
  bySource: { source: string; count: number; converted: number }[]; models: Record<string, number>; hours: Totals };
type Grant = { id: string; name: string; reference: string; training: string; hours: number; scope: "poste" | "salle"; from: string; until: string; state: "cancelled" | "expired" | "used" | "upcoming" | "active"; usedMinutes: number; remainingMinutes: number; reason: string | null;
  uses: { id: string; reference: string; space: string; start: string; minutes: number; counted: boolean }[] };
type Hours = { direction: boolean; totals: Totals; grants: Grant[]; eligible: { id: string; name: string; reference: string; training: string; registeredOn: string; endsOn: string; until: string; funding: string | null; hours: number; excluded: boolean }[] };

const eur = (cents: number) => (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const pct = (part: number, of: number) => of ? `${Math.round(part / of * 100)} %` : "—";
const date = (v: string) => v.slice(0, 10).split("-").reverse().join("/");
const h = (m: number) => `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, "0")}` : ""}`;
const today = () => parisLocal(new Date()).slice(0, 10);
const plus = (days: number) => parisLocal(new Date(Date.now() + days * 86_400_000)).slice(0, 10);
const tones: Record<ProspectState, string | undefined> = { reply: "err", due: "warn", planned: undefined, recent: "ok" };
const dossierLabels: Record<string, string> = { ...trainingStates, ...rentalStates };
const fundingLabel = (k: string) => fundingModes[k as keyof typeof fundingModes] ?? k;

function useAct(done?: () => void) {
  const cache = useQueryClient();
  return useMutation({ mutationFn: ({ url, body }: { url: string; body?: unknown }) => supportApi<any>(`${T}${url}`, "POST", body ?? {}),
    onSuccess: () => { void cache.invalidateQueries({ predicate: q => String(q.queryKey[0]).startsWith(T) }); done?.(); } });
}
const Failure = ({ error }: { error: unknown }) => error ? <p className="pl-alert" role="alert">{supportError(error)}</p> : null;

function ProspectCard({ p }: { p: Prospect }) {
  const [open, setOpen] = useState(false), [kind, setKind] = useState<ActionKind>("call"), [note, setNote] = useState(""), [next, setNext] = useState(""), [lost, setLost] = useState<string | null>(null);
  const act = useAct(() => { setNote(""); setNext(""); setLost(null); });
  const send = (body: unknown) => act.mutate({ url: `/prospects/${p.id}`, body });
  return <li className="pl-card space-y-2 p-4" data-testid="prospect" data-state={p.state}>
    <div className="flex flex-wrap items-center gap-2"><strong>{p.name}</strong>
      {p.outcome === "open" ? <span className="pl-chip" data-tone={tones[p.state]}>{prospectStates[p.state]}{p.nextOn ? ` le ${date(p.nextOn)}` : ""}</span> : <span className="pl-chip" data-tone={p.outcome === "won" ? "ok" : undefined}>{outcomes[p.outcome]}</span>}
      {p.phone && <a className="text-sm underline" href={`tel:${p.phone.replace(/[^\d+]/g, "")}`}>{p.phone}</a>}{p.email && <a className="break-all text-sm underline" href={`mailto:${p.email}`}>{p.email}</a>}</div>
    <p className="text-sm">{categories[p.category as keyof typeof categories] ?? p.category} · {p.label ?? p.subject}{p.dossier ? ` · ${dossierLabels[p.dossier] ?? p.dossier}` : ""}{p.funding ? ` · ${fundingLabel(p.funding)}` : ""}</p>
    <p className="text-xs text-[color:var(--pl-muted)]">Reçue le {formatParis(p.createdAt)} · {p.lastTeamAt ? `dernier contact le ${formatParis(p.lastTeamAt)}` : "aucun contact pour l’instant"}{p.source ? ` · ${sources[p.source]}` : p.app ? " · Application" : ""}</p>
    {p.reason && <p className="text-sm">Motif : {p.reason}</p>}
    {p.actions.length > 0 && <ul className="space-y-0.5 border-l-2 border-[color:var(--pl-line)] pl-3 text-sm">{p.actions.slice(0, open ? 5 : 1).map((a, i) => <li key={i}>{actionKinds[a.kind]}, {formatParis(a.at)}, {a.by}{a.note ? ` : ${a.note}` : ""}</li>)}</ul>}
    <div className="flex flex-wrap gap-2"><a className="pl-btn" href={`/admin?section=demandes&filtre=all&fiche=t:${p.id}`}>Ouvrir la demande</a>
      {p.outcome === "open" ? <button type="button" className="pl-btn" aria-expanded={open} onClick={() => setOpen(!open)} data-testid="follow-up">{open ? "Fermer" : "Noter une relance"}</button>
        : <button type="button" className="pl-btn" disabled={act.isPending} onClick={() => send({ outcome: "open" })}>Reprendre le suivi</button>}</div>
    {open && p.outcome === "open" && <form className="space-y-3 border-t border-[color:var(--pl-line)] pt-3" onSubmit={e => { e.preventDefault(); send({ action: { kind, note }, ...(next && { nextOn: next }) }); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="pl-field"><span>Contact</span><select value={kind} onChange={e => setKind(e.target.value as ActionKind)}>{Object.entries(actionKinds).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="pl-field"><span>Prochaine relance (facultatif)</span><input type="date" min={today()} value={next} onChange={e => setNext(e.target.value)} /></label></div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Relance rapide">{[["Demain", 1], ["Dans 3 jours", 3], ["Dans 1 semaine", 7]].map(([label, days]) => <button key={label} type="button" className="pl-btn" aria-pressed={next === plus(Number(days))} onClick={() => setNext(plus(Number(days)))}>{label}</button>)}</div>
      <label className="pl-field"><span>{kind === "note" ? "Note *" : "Résumé (facultatif)"}</span><textarea rows={2} maxLength={700} required={kind === "note"} value={note} onChange={e => setNote(e.target.value)} /></label>
      <label className="pl-field"><span>Nous a connus par</span><select value={p.source ?? ""} disabled={act.isPending} onChange={e => send({ source: e.target.value || null })}><option value="">Non renseigné</option>{Object.entries(sources).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <Failure error={act.error} />
      {lost === null ? <div className="flex flex-wrap gap-2"><button type="submit" className="pl-btn pl-btn-primary" disabled={act.isPending}>Enregistrer</button>
        <button type="button" className="pl-btn" disabled={act.isPending} onClick={() => send({ outcome: "won" })}>Devenu client</button><button type="button" className="pl-btn" onClick={() => setLost("")}>Sans suite</button></div>
        : <div className="space-y-2"><label className="pl-field"><span>Pourquoi sans suite ? *</span><input value={lost} maxLength={300} onChange={e => setLost(e.target.value)} /></label>
          <div className="flex gap-2"><button type="button" className="pl-btn pl-btn-primary" disabled={act.isPending || lost.trim().length < 3} onClick={() => send({ outcome: "lost", reason: lost })}>Classer sans suite</button><button type="button" className="pl-btn" onClick={() => setLost(null)}>Retour</button></div></div>}
    </form>}
  </li>;
}

function Prospects() {
  const [view, setView] = useState<ProspectState | "all" | "closes">("all"), [category, setCategory] = useState("");
  const url = `${T}/prospects${view === "closes" ? "?vue=closes" : ""}`, query = useQuery<{ prospects: Prospect[]; truncated: boolean }>({ queryKey: [url], staleTime: 0 });
  const all = query.data?.prospects ?? [], list = all.filter(p => (view === "all" || view === "closes" || p.state === view) && (!category || p.category === category));
  return <div className="space-y-4">
    <div className="pl-toolbar"><div className="flex flex-wrap gap-2" role="group" aria-label="Filtrer les prospects">
      {([["all", "Tous"], ...Object.entries(prospectStates), ["closes", "Classés"]] as [typeof view, string][]).map(([k, label]) => <button key={k} type="button" className="pl-btn" aria-pressed={view === k} onClick={() => setView(k)}>
        {label}{view !== "closes" && k !== "closes" ? ` (${k === "all" ? all.length : all.filter(p => p.state === k).length})` : ""}</button>)}</div>
      <select aria-label="Catégorie" value={category} onChange={e => setCategory(e.target.value)}><option value="">Toutes les catégories</option>{Object.entries(categories).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
    <p className="text-sm text-[color:var(--pl-muted)]">Sans date choisie, une demande restée sans nouvelle passe « à relancer » après {FOLLOW_UP_DAYS} jours. Aucun message n’est envoyé automatiquement.</p>
    <Failure error={query.error} />{query.isPending && <p role="status">Chargement…</p>}
    {query.data && !list.length && <p className="pl-card p-4">Aucune demande dans cette liste.</p>}
    <ul className="space-y-3">{list.map(p => <ProspectCard key={p.id} p={p} />)}</ul>
    {query.data?.truncated && <p className="text-sm">Les 300 demandes les plus récentes sont affichées.</p>}
  </div>;
}

function Block({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return <section className="pl-card min-w-0 space-y-3 p-4"><h2 className="pl-h2">{title}</h2>{children}{note && <p className="text-xs text-[color:var(--pl-muted)]">{note}</p>}</section>;
}
function Table({ head, rows, empty }: { head: string[]; rows: ReactNode[][]; empty: string }) {
  if (!rows.length) return <p className="text-sm text-[color:var(--pl-muted)]">{empty}</p>;
  return <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={head[0]}><table className="w-full text-sm tabular-nums"><thead><tr>{head.map((c, i) => <th key={c} scope="col" className={`whitespace-nowrap py-1.5 pr-3 font-medium text-[color:var(--pl-muted)] ${i ? "text-right" : "text-left"}`}>{c}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-[color:var(--pl-line2)]">{r.map((c, j) => j ? <td key={j} className="whitespace-nowrap py-2 pr-3 text-right">{c}</td> : <th key={j} scope="row" className="min-w-40 py-2 pr-3 text-left font-normal">{c}</th>)}</tr>)}</tbody></table></div>;
}
const Fill = ({ seats, capacity }: { seats: number; capacity: number }) => !capacity ? <>—</> : <span className="inline-flex items-center gap-2"><span aria-hidden className="h-1.5 w-16 overflow-hidden rounded-full bg-[color:var(--pl-line)]"><span className="block h-full bg-[color:var(--pl-brand-mid)]" style={{ width: `${Math.min(100, seats / capacity * 100)}%` }} /></span>{seats}/{capacity}</span>;

function periods() {
  const t = today(), [y, m] = t.split("-").map(Number), last = (yy: number, mm: number) => new Date(Date.UTC(yy, mm, 0)).toISOString().slice(0, 10);
  const first = (yy: number, mm: number) => new Date(Date.UTC(yy, mm - 1, 1)).toISOString().slice(0, 10);
  return [["Ce mois", first(y, m), last(y, m)], ["Mois précédent", first(y, m - 1), last(y, m - 1)], ["Mois suivant", first(y, m + 1), last(y, m + 1)], ["Année en cours", `${y}-01-01`, `${y}-12-31`]] as const;
}
function Dashboard() {
  const presets = periods(), [from, setFrom] = useState<string>(presets[0][1]), [to, setTo] = useState<string>(presets[0][2]), valid = !!from && !!to && from <= to;
  const query = useQuery<Figures>({ queryKey: [`${T}/chiffres?from=${from}&to=${to}`], enabled: valid, staleTime: 0 }), d = query.data;
  const tile = (label: string, value: string, note?: string) => <div className="pl-card p-3"><p className="text-sm text-[color:var(--pl-muted)]">{label}</p><p className="text-2xl font-semibold">{value}</p>{note && <p className="text-xs text-[color:var(--pl-muted)]">{note}</p>}</div>;
  const list = (r: Record<string, number>, labels: Record<string, string>) => Object.entries(r).map(([k, v]) => `${labels[k] ?? k} ${v}`).join(" · ");
  return <div className="space-y-4" data-testid="commercial-indicators">
    <div className="pl-toolbar"><div className="flex flex-wrap gap-2" role="group" aria-label="Période">{presets.map(([label, a, b]) => <button key={label} type="button" className="pl-btn" aria-pressed={from === a && to === b} onClick={() => { setFrom(a); setTo(b); }}>{label}</button>)}</div>
      <label className="text-sm">Du <input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label><label className="text-sm">au <input type="date" value={to} onChange={e => setTo(e.target.value)} /></label></div>
    {!valid && <p role="status">Choisissez deux dates dans l’ordre.</p>}<Failure error={query.error} />{valid && query.isPending && <p role="status">Calcul…</p>}
    {d && <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {tile("Demandes reçues", String(d.prospects.total), list(d.prospects.byCategory, categories) || "Aucune")}
        {tile("Taux de conversion", d.requests.conversionRate == null ? "—" : pct(d.requests.confirmed, d.requests.created), `${d.requests.confirmed} confirmée${d.requests.confirmed > 1 ? "s" : ""} sur ${d.requests.created} inscriptions et locations demandées`)}
        {tile("Inscriptions confirmées", String(d.trainings.confirmed), `Sessions remplies à ${pct(d.trainings.seats, d.trainings.capacity)} (${d.trainings.seats} places sur ${d.trainings.capacity})`)}
        {tile("Réservations coworking", String(d.rentals.confirmed), `${d.packs.sold} pack${d.packs.sold > 1 ? "s" : ""} vendu${d.packs.sold > 1 ? "s" : ""} · ${d.packs.hoursUsed} h de packs utilisées`)}
        {tile("Heures offertes", `${d.hours.granted} h`, `${h(d.hours.usedMinutes)} utilisées · ${h(d.hours.remainingMinutes)} restantes, depuis le début de l’offre`)}
        {tile("Réservations de modèles", String((d.models.confirmed ?? 0) + (d.models.attended ?? 0)), list(d.models, bookingStates) || "Aucune")}
        {d.money && d.payments && <>{tile("Chiffre d’affaires confirmé", eur((d.trainings.revenueCents ?? 0) + (d.rentals.revenueCents ?? 0)), `Formations ${eur(d.trainings.revenueCents ?? 0)} · coworking ${eur(d.rentals.revenueCents ?? 0)}`)}
          {tile("Encaissé", eur(d.payments.collectedOnlineCents + d.payments.collectedManualCents), `Reste à régler ${eur(d.payments.remainingCents)}${d.payments.refundedCents ? ` · remboursé ${eur(d.payments.refundedCents)}` : ""}`)}</>}
      </div>
      <Block title="Par formation" note={`Demandes : reçues sur la période. Places${d.money ? " et chiffre d’affaires" : ""} : sessions qui commencent sur la période${d.money ? ", montants validés TTC" : ""}.`}>
        <Table empty="Aucune activité de formation sur la période." head={["Formation", "Demandes", "Confirmées", "Sessions", "Places prises", ...(d.money ? ["CA confirmé"] : [])]}
          rows={d.byTraining.map(t => [t.title, t.requests, t.converted, t.sessions, <Fill seats={t.seats} capacity={t.capacity} />, ...(d.money ? [eur(t.cents ?? 0)] : [])])} /></Block>
      <div className="grid gap-4 xl:grid-cols-2">
        <Block title="Provenance des prospects" note="Réponse facultative du demandeur, ou saisie par l’équipe. Aucun suivi publicitaire.">
          <Table empty="Aucune demande sur la période." head={["Provenance", "Demandes", "Confirmées", "Conversion"]} rows={d.bySource.map(s => [s.source === "unknown" ? "Non renseignée" : s.source === "app" ? "Application" : sources[s.source as Source] ?? s.source, s.count, s.converted, pct(s.converted, s.count)])} /></Block>
        <Block title="Demandes de financement" note="Financement souhaité par le demandeur : ce n’est pas un accord de prise en charge.">
          <Table empty="Aucune demande de financement sur la période." head={["Financement", "État", "Dossiers"]} rows={d.funding.map(f => [fundingLabel(f.funding), fundingStates[f.status as keyof typeof fundingStates] ?? f.status, f.count])} /></Block>
      </div>
    </>}
  </div>;
}

const grantStates = { active: ["Utilisables", "ok"], upcoming: ["Après la formation", undefined], used: ["Toutes utilisées", undefined], expired: ["Délai dépassé", "err"], cancelled: ["Retirées", "err"] } as const;
function GrantCard({ g, direction }: { g: Grant; direction: boolean }) {
  const [mode, setMode] = useState<"use" | "cancel" | null>(null), [reason, setReason] = useState(""), act = useAct(() => { setMode(null); setReason(""); });
  const rentals = useQuery<{ rentals: { id: string; reference: string; space: string; start: string; minutes: number; covered: boolean }[] }>({ queryKey: [`${T}/heures/${g.id}/locations`], enabled: mode === "use", staleTime: 0 });
  const [label, tone] = grantStates[g.state];
  return <li className="pl-card space-y-2 p-4" data-testid="grant">
    <div className="flex flex-wrap items-center gap-2"><strong>{g.name}</strong><span className="pl-chip" data-tone={tone}>{label}</span><span className="text-sm">{h(g.usedMinutes)} utilisées sur {g.hours} h</span></div>
    <p className="text-sm">{g.training} · du {date(g.from)} au {date(g.until)} · {g.scope === "poste" ? "un poste" : "salle entière"}{g.reason ? ` · ${g.reason}` : ""}</p>
    {g.uses.length > 0 && <ul className="space-y-1 text-sm">{g.uses.map(u => <li key={u.id} className="flex flex-wrap items-center gap-2">{formatParis(u.start)} · {u.space} · {h(u.minutes)}{!u.counted && " · annulée, heures rendues"}
      {direction && <button type="button" className="pl-btn" disabled={act.isPending} onClick={() => act.mutate({ url: `/locations/${u.id}/detacher` })}>Détacher</button>}</li>)}</ul>}
    {mode === null && g.state !== "cancelled" && <div className="flex flex-wrap gap-2">{g.state === "active" && <button type="button" className="pl-btn" onClick={() => setMode("use")}>Couvrir une réservation</button>}{direction && <button type="button" className="pl-btn" onClick={() => setMode("cancel")}>Retirer les heures</button>}</div>}
    {mode === "use" && <div className="space-y-2">{rentals.isPending && <p role="status">Recherche…</p>}<Failure error={rentals.error} />
      {rentals.data && (rentals.data.rentals.length ? <ul className="space-y-2 text-sm">{rentals.data.rentals.map(r => <li key={r.id} className="flex flex-wrap items-center gap-2">{formatParis(r.start)} · {r.space} · {h(r.minutes)}
        {!r.covered ? <span>: salle entière, non couverte</span> : r.minutes > g.remainingMinutes ? <span>: pas assez d’heures</span> : <button type="button" className="pl-btn pl-btn-primary" disabled={act.isPending} onClick={() => act.mutate({ url: `/heures/${g.id}/locations`, body: { rentalId: r.id } })}>Utiliser les heures offertes</button>}</li>)}</ul>
        : <p className="text-sm">Aucune réservation confirmée et non réglée de cette personne dans la période.</p>)}</div>}
    {mode === "cancel" && <label className="pl-field"><span>Motif *</span><input value={reason} maxLength={300} onChange={e => setReason(e.target.value)} /></label>}
    <Failure error={act.error} />
    {mode && <div className="flex gap-2">{mode === "cancel" && <button type="button" className="pl-btn pl-btn-danger" disabled={act.isPending || reason.trim().length < 4} onClick={() => act.mutate({ url: `/heures/${g.id}/retrait`, body: { reason } })}>Retirer</button>}<button type="button" className="pl-btn" onClick={() => setMode(null)}>Fermer</button></div>}
  </li>;
}
function OfferedHours() {
  const query = useQuery<Hours>({ queryKey: [`${T}/heures`], staleTime: 0 }), act = useAct(), d = query.data;
  if (!d) return query.isError ? <Failure error={query.error} /> : <p role="status">Chargement…</p>;
  const { totals } = d;
  return <div className="space-y-6">
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{[[`${totals.granted} h`, "Attribuées"], [h(totals.usedMinutes), "Utilisées"], [h(totals.remainingMinutes), "Restantes"], [h(totals.expiredMinutes), "Non utilisées à temps"]].map(([v, l]) => <div key={l} className="pl-card p-3"><p className="text-2xl font-semibold">{v}</p><p className="text-sm">{l}</p></div>)}</div>
    <section className="space-y-3"><h2 className="pl-h2">À attribuer ({totals.waiting})</h2>
      <p className="text-sm text-[color:var(--pl-muted)]">Inscriptions confirmées qui remplissent les conditions de l’offre. Vérifiez le financement avant d’attribuer.</p><Failure error={act.error} />
      {!d.eligible.length && <p className="pl-card p-4">Aucune inscription en attente.</p>}
      <ul className="space-y-3">{d.eligible.map(e => <li key={e.id} className="pl-card flex flex-wrap items-center justify-between gap-3 p-4" data-testid="eligible"><div><p><strong>{e.name}</strong> · {e.training}</p>
        <p className="text-sm">Inscription du {date(e.registeredOn)} · financement : {e.funding ? fundingLabel(e.funding) : "non renseigné"} · utilisables jusqu’au {date(e.until)}</p></div>
        {e.excluded ? <span className="pl-chip">CPF : non concerné</span> : d.direction && <button type="button" className="pl-btn pl-btn-primary" disabled={act.isPending} onClick={() => act.mutate({ url: "/heures", body: { dossierId: e.id } })}>Attribuer {e.hours} h</button>}</li>)}</ul></section>
    <section className="space-y-3"><h2 className="pl-h2">Heures attribuées</h2>{!d.grants.length && <p className="pl-card p-4">Aucune heure attribuée.</p>}<ul className="space-y-3">{d.grants.map(g => <GrantCard key={g.id} g={g} direction={d.direction} />)}</ul></section>
  </div>;
}

export function SuiviCommercial({ permissions }: { permissions: Permissions }) {
  const sub = useUrlState().get("sous"), lead = ["direction", "planning"].includes(permissions.role);
  const view = lead && (sub === "chiffres" || sub === "heures") ? sub : "prospects";
  return <div className="space-y-5"><h1 className="pl-h1">{{ prospects: "Prospects à suivre", chiffres: "Tableau de bord commercial", heures: "Heures offertes" }[view]}</h1>
    {view === "prospects" ? <Prospects /> : view === "chiffres" ? <Dashboard /> : <OfferedHours />}</div>;
}
