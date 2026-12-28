import { useCallback, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { formulas, RETRO_DAYS } from "@shared/agenda";
import { categories, categoryKeys } from "@shared/support";
import type { Training } from "@shared/schema";
import { trainingPriceOptions } from "@shared/training-pricing";
import { supportApi, supportError } from "@/lib/support-api";
import { T, newKey, roomShort, useUrlState, type Overview, type RequestRow } from "./api";
import { RequestItem } from "./home";
import { Sheet, type SheetTarget } from "./sheet";

const views = [["todo", "À traiter"], ["waiting", "En attente du client"], ["unassigned", "Non attribuées"], ["unread", "Messages non lus"], ["mine", "Mes demandes"],
  ["confirmed", "Confirmées"], ["closed", "Clôturées"], ["retro", "Anciennes à régulariser"], ["all", "Toutes"]] as const;
const whens = [["", "Toutes les périodes"], ["upcoming", "Créneaux à venir"], ["past", "Créneaux passés"]] as const;
// Par défaut : « À traiter » des plus récentes aux plus anciennes (date de création) ; autres files : dernière activité.
const sorts = [["", "Par défaut"], ["created", "Demandes les plus récentes"], ["oldest", "Demandes les plus anciennes"], ["slot", "Date de prestation"]] as const;
const types = [["", "Tous types"], ["rental", "Locations"], ["training", "Inscriptions"], ["interest", "Demandes de dates"], ["question", "Questions sans date"]] as const;
const periods = [["", "Toute période"], ["7", "7 derniers jours"], ["30", "30 derniers jours"], ["90", "90 derniers jours"], ["365", "12 derniers mois"]] as const;
type Search = { threads: RequestRow[]; legacyMessages: { id: number; name: string; subject: string | null; createdAt: string; excerpt: string; provenance: string }[];
  legacyBookings: { id: number; date: string | null; start: string | null; end: string | null; status: string; type: string; space: string | null; name: string; provenance: string }[] };

export function RequestsView({ rooms }: { rooms: { id: number; name: string }[] }) {
  const url = useUrlState();
  const view = url.get("filtre") || "todo";
  const type = url.get("type") || "";
  const q = url.get("q") || "";
  const period = url.get("periode") || "";
  const page = Number(url.get("page") || 0);
  const when = url.get("creneau") || "";
  const sort = url.get("tri") || "";
  const [draft, setDraft] = useState(q);
  const params = new URLSearchParams({ view, page: String(page), ...(type && { type }), ...(q && { q }), ...(period && { period }), ...(when && { when }), ...(sort && { sort }) });
  const list = useQuery<{ rows: RequestRow[]; more: boolean }>({ queryKey: [`${T}/requests?${params}`], staleTime: 0, refetchInterval: 30_000 });
  const legacy = useQuery<Search>({ queryKey: [`${T}/search?q=${encodeURIComponent(q)}`], enabled: q.length >= 2, staleTime: 0 });
  const overview = useQuery<Overview>({ queryKey: [`${T}/overview`], staleTime: 30_000 });
  const origin = useRef<HTMLElement | null>(null);
  const fiche = url.get("fiche");
  const target: SheetTarget | null = fiche?.startsWith("t:") ? { type: "thread", id: fiche.slice(2) } : null;
  const open = useCallback((id: string, el: HTMLElement) => { origin.current = el; url.set({ fiche: `t:${id}` }); }, [url]);
  const close = useCallback(() => {
    url.set({ fiche: null });
    const el = origin.current;
    window.setTimeout(() => { if (el && document.body.contains(el)) el.focus(); else if (fiche) document.querySelector<HTMLElement>(`[data-thread="${fiche.slice(2)}"]`)?.focus(); }, 30);
  }, [url, fiche]);
  const [creating, setCreating] = useState(false);
  const now = overview.data?.now ?? new Date().toISOString();
  return <div className="space-y-4">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="pl-h1">Demandes</h1><p className="text-sm text-[color:var(--pl-muted)]">Locations, inscriptions, demandes de dates et questions sans date, avec leur conversation.</p></div>
      {overview.data?.permissions.createRequest && <button type="button" className="pl-btn pl-btn-primary" aria-pressed={creating} onClick={() => setCreating(!creating)}>Nouvelle demande (téléphone, accueil)</button>}
    </div>
    {creating && <section className="pl-card p-4"><NewRequest rooms={rooms} retro={Boolean(overview.data?.permissions.retroactive || overview.data?.permissions.retroManage)} unlimited={Boolean(overview.data?.permissions.retroManage)} done={(_m, id) => { setCreating(false); url.set({ fiche: `t:${id}` }); }} /></section>}
    <div className="flex flex-wrap gap-1" role="group" aria-label="Files de travail">
      {views.filter(([k]) => k !== "unassigned" || overview.data?.permissions.allThreads !== false).map(([k, v]) =>
        <button key={k} type="button" className="pl-btn" aria-pressed={view === k} onClick={() => url.set({ filtre: k, page: null })} data-testid={`view-${k}`}>{v}{k === "retro" && overview.data?.kpis.retroPending ? ` (${overview.data.kpis.retroPending.count})` : ""}</button>)}
    </div>
    <form className="pl-toolbar" onSubmit={e => { e.preventDefault(); url.set({ q: draft.trim() || null, page: null }); }}>
      <label className="pl-field"><span>Type</span><select value={type} onChange={e => url.set({ type: e.target.value || null, page: null })}>{types.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label className="pl-field"><span>Créneau</span><select value={when} onChange={e => url.set({ creneau: e.target.value || null, page: null })} data-testid="filter-when">{whens.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label className="pl-field"><span>Trier par</span><select value={sort} onChange={e => url.set({ tri: e.target.value || null, page: null })}>{sorts.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label className="pl-field"><span>Demandes reçues</span><select value={period} onChange={e => url.set({ periode: e.target.value || null, page: null })}>{periods.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label className="pl-field"><span>Rechercher (nom, e-mail, référence)</span><input type="search" value={draft} maxLength={160} onChange={e => setDraft(e.target.value)} /></label>
      <button type="submit" className="pl-btn">Rechercher</button>
    </form>
    {list.isError && <p role="alert" className="pl-alert">{supportError(list.error)}</p>}
    {list.isPending && <p role="status">Chargement…</p>}
    {list.data && <ul className="pl-side grid gap-2 md:grid-cols-2" aria-label="Demandes">
      {list.data.rows.map(r => <li key={r.threadId} className="pl-card"><RequestItem row={r} now={now} open={open} />
        {r.lastMessage && <p className="px-2 pb-2 text-xs text-[color:var(--pl-muted)]">{r.lastMessage.author === "client" ? "Client" : "Équipe"} : {r.lastMessage.excerpt}</p>}</li>)}
    </ul>}
    {list.data?.rows.length === 0 && <p>Aucune demande dans cette file{q ? " pour cette recherche" : ""}.</p>}
    <div className="flex gap-2">
      <button type="button" className="pl-btn" disabled={page === 0} onClick={() => url.set({ page: page > 1 ? String(page - 1) : null })}>Précédent</button>
      <button type="button" className="pl-btn" disabled={!list.data?.more} onClick={() => url.set({ page: String(page + 1) })}>Suivant</button>
    </div>
    {q.length >= 2 && legacy.data && (legacy.data.legacyMessages.length > 0 || legacy.data.legacyBookings.length > 0) && <section className="pl-card space-y-2 p-3" aria-label="Historique en lecture seule">
      <h2 className="pl-h2">Ancien système · lecture seule</h2>
      <ul className="space-y-1 text-sm">
        {legacy.data.legacyMessages.map(m => <li key={`m${m.id}`} className="rounded border p-2"><span className="pl-chip">{m.provenance}</span> {m.name} · {m.subject ?? "Sans objet"} · {new Date(m.createdAt).toLocaleDateString("fr-FR")}<br /><span className="text-xs">{m.excerpt}</span></li>)}
        {legacy.data.legacyBookings.map(b => <li key={`b${b.id}`} className="rounded border p-2"><span className="pl-chip">{b.provenance}</span> n°{b.id} · {b.name} · {b.space ?? "—"} · {b.date ?? "sans date"} {b.start ?? ""}{b.end ? `–${b.end}` : ""} · {b.status}</li>)}
      </ul>
      <p className="text-xs text-[color:var(--pl-muted)]">Aucune fusion automatique avec les demandes actuelles ; utilisez « Nouvelle demande » pour reprendre un échange.</p>
    </section>}
    {target && overview.data && <Sheet target={target} onClose={close} permissions={overview.data.permissions} rooms={rooms} onDone={() => list.refetch()} />}
  </div>;
}

export function NewRequest({ rooms, done, retro = false, unlimited = false }: { rooms: { id: number; name: string }[]; done: (message: string, threadId: string) => void; retro?: boolean; unlimited?: boolean }) {
  const key = useRef(newKey());
  const trainings = useQuery<Training[]>({ queryKey: ["/api/trainings"] });
  const [form, setForm] = useState({ kind: "rental", channel: "phone", firstName: "", lastName: "", email: "", phone: "", note: "",
    spaceId: String(rooms[0]?.id ?? ""), start: "", end: "", formula: "hour", guests: "1", seats: "1", use: "", trainingId: "", variant: "", category: "autre", past: false, retroReason: "" });
  const past = retro && form.kind === "rental" && form.past;
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const training = trainings.data?.find(t => String(t.id) === form.trainingId);
  const save = useMutation({
    mutationFn: () => supportApi<{ reference: string; threadId: string }>(`${T}/requests`, "POST", {
      key: key.current, kind: form.kind, channel: form.channel, firstName: form.firstName, lastName: form.lastName, email: form.email, phone: form.phone || undefined, note: form.note,
      ...(form.kind === "rental" && { spaceId: Number(form.spaceId), slot: { start: form.start, end: form.end }, formula: form.formula, guests: Number(form.guests), ...(form.formula === "hour" && Number(form.seats) > 1 && { seats: Number(form.seats) }), use: form.use, ...(past && { retroReason: form.retroReason }) }),
      ...(form.kind === "interest" && { trainingId: Number(form.trainingId), variant: form.variant }),
      ...(form.kind === "question" && { category: form.category }),
    }),
    onSuccess: r => { key.current = newKey(); done(`Demande ${r.reference} enregistrée à l’état « Reçue ».`, r.threadId); },
  });
  const field = (id: string, label: string, el: JSX.Element) => <label htmlFor={id} className="pl-field"><span>{label}</span>{el}</label>;
  return <form className="space-y-3" onSubmit={e => { e.preventDefault(); if (!save.isPending) save.mutate(); }}>
    <h2 className="pl-h2">Nouvelle demande saisie par l’équipe</h2>
    <p className="text-sm text-[color:var(--pl-muted)]">La demande est créée à l’état « Reçue » : aucune salle n’est réservée avant confirmation. Votre saisie est conservée comme note interne.</p>
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {field("n-kind", "Type", <select id="n-kind" value={form.kind} onChange={e => set({ kind: e.target.value })}><option value="rental">Location d’espace</option><option value="interest">Formation (demande de dates)</option><option value="question">Question</option></select>)}
      {field("n-channel", "Reçue par", <select id="n-channel" value={form.channel} onChange={e => set({ channel: e.target.value })}><option value="phone">Téléphone</option><option value="onsite">Accueil sur place</option><option value="email">E-mail</option><option value="other">Autre</option></select>)}
      {field("n-first", "Prénom *", <input id="n-first" required minLength={2} value={form.firstName} onChange={e => set({ firstName: e.target.value })} />)}
      {field("n-last", "Nom *", <input id="n-last" required minLength={2} value={form.lastName} onChange={e => set({ lastName: e.target.value })} />)}
      {field("n-email", "E-mail *", <input id="n-email" type="email" required value={form.email} onChange={e => set({ email: e.target.value })} />)}
      {field("n-phone", "Téléphone", <input id="n-phone" type="tel" value={form.phone} onChange={e => set({ phone: e.target.value })} />)}
      {form.kind === "rental" && <>
        {field("n-space", "Espace", <select id="n-space" value={form.spaceId} onChange={e => set({ spaceId: e.target.value })}>{rooms.map(r => <option key={r.id} value={r.id}>{roomShort(r.name)}</option>)}</select>)}
        {field("n-start", "Début souhaité *", <input id="n-start" type="datetime-local" required value={form.start} onChange={e => set({ start: e.target.value })} />)}
        {field("n-end", "Fin *", <input id="n-end" type="datetime-local" required value={form.end} onChange={e => set({ end: e.target.value })} />)}
        {field("n-formula", "Formule", <select id="n-formula" value={form.formula} onChange={e => set({ formula: e.target.value })}>{Object.entries(formulas).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>)}
        {field("n-guests", "Personnes", <input id="n-guests" type="number" min={1} max={200} value={form.guests} onChange={e => set({ guests: e.target.value })} />)}
        {form.formula === "hour" && field("n-seats", "Postes (Élégance, Signature)", <input id="n-seats" type="number" min={1} max={20} value={form.seats} onChange={e => set({ seats: e.target.value })} />)}
        {field("n-use", "Usage *", <input id="n-use" required minLength={3} value={form.use} onChange={e => set({ use: e.target.value })} />)}
      </>}
      {retro && form.kind === "rental" && <label htmlFor="n-past" className="flex items-center gap-2 text-sm sm:col-span-2 lg:col-span-3">
        <input id="n-past" type="checkbox" checked={form.past} onChange={e => set({ past: e.target.checked })} data-testid="new-request-past" />
        Réservation déjà réalisée (saisie rétroactive{unlimited ? ", sans limite d’ancienneté" : `, ${RETRO_DAYS} derniers jours`})</label>}
      {past && <div className="sm:col-span-2 lg:col-span-3">
        {field("n-retro-reason", "Motif de la saisie rétroactive * (interne)", <input id="n-retro-reason" required minLength={4} maxLength={400} value={form.retroReason} onChange={e => set({ retroReason: e.target.value })} />)}
        <p className="mt-1 text-xs text-[color:var(--pl-muted)]">Suivi interne : aucun e-mail n’est envoyé au client pour cette réservation, ni à sa confirmation ni ensuite. Elle reste visible dans son espace Mon compte. Un forfait peut être débité à la confirmation.{unlimited ? " Ouvrez ensuite la fiche et choisissez « Régulariser » pour confirmer, déclarer le règlement ou le forfait." : ""}</p>
      </div>}
      {form.kind === "interest" && <>
        {field("n-training", "Formation *", <select id="n-training" required value={form.trainingId} onChange={e => set({ trainingId: e.target.value, variant: "" })}><option value="">Choisir</option>{(trainings.data ?? []).filter(t => t.isActive).map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select>)}
        {training && field("n-variant", "Variante *", <select id="n-variant" required value={form.variant} onChange={e => set({ variant: e.target.value })}><option value="">Choisir</option>{trainingPriceOptions(training).map(o => <option key={o.label} value={o.label}>{o.label}</option>)}</select>)}
      </>}
      {form.kind === "question" && field("n-category", "Catégorie", <select id="n-category" value={form.category} onChange={e => set({ category: e.target.value })}>{categoryKeys.map(k => <option key={k} value={k}>{categories[k]}</option>)}</select>)}
    </div>
    {field("n-note", "Ce que la personne demande *", <textarea id="n-note" rows={3} required minLength={4} value={form.note} onChange={e => set({ note: e.target.value })} maxLength={2000} />)}
    {save.isError && <p role="alert" className="pl-alert">{supportError(save.error)}</p>}
    <button type="submit" className="pl-btn pl-btn-primary" disabled={save.isPending}>Enregistrer la demande</button>
  </form>;
}
