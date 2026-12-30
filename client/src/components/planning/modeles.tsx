// Administration › Formations › Modèles : prestations, rendez-vous rattachés aux sessions de formation, modèles inscrits.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatParis, parisLocal, trainingGroupMax } from "@shared/agenda";
import type { modelesPrestations } from "@shared/modeles-db";
import { activeStates, ANSWERS_DAYS, bookingStates, holdingStates, MODELES_PATH, suggestedQuestions, type BookingState, type ModelQuestion, type ModelSettings } from "@shared/modeles";
import { trainingCategories, trainingCategory, type TrainingCategory } from "@shared/training-categories";
import type { Training } from "@shared/schema";
import { modelDay, modelTime } from "@/lib/modeles";
import { supportApi, supportError } from "@/lib/support-api";

const T = "/api/team/modeles";
type Service = Omit<typeof modelesPrestations.$inferSelect, "updatedAt">;
type Person = { id: string; status: BookingState; firstName: string; lastName: string; email: string; phone: string; price: string; answers: { yes: { id: string; label: string }[]; note: string } | null; needsCheck: boolean; source: "site" | "team"; cancelledBy: string | null; reason: string | null; offeredUntil: string | null; mailProblem: boolean };
type SlotRow = { id: string; serviceId: string; sessionId: string; title: string; price: string; startAt: string; endAt: string; capacity: number; lastMinutePrice: string | null; status: "open" | "cancelled"; session: string; serviceActive: boolean; problem: string | null; bookings: Person[] };
type Session = { id: string; trainingId: number; title: string; slug: string; slots: { start: string; end: string }[]; trainees: number };
type Data = { settings: ModelSettings; services: Service[]; sessions: Session[]; slots: SlotRow[]; direction: boolean };
const euro = (v: string) => Number(v).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const price = (v: string) => v.trim().replace(",", ".");
const tone = (s: BookingState) => s === "confirmed" || s === "attended" ? "ok" : s === "review" || s === "offered" ? "warn" : s === "absent" ? "err" : undefined;
const whyCancelled: Record<string, string> = { client: "par le modèle", team: "par l’équipe", slot: "rendez-vous annulé", delay: "délai dépassé" };

function useAct(done?: () => void) {
  const cache = useQueryClient();
  return useMutation({ mutationFn: ({ url, method = "POST", body }: { url: string; method?: string; body?: unknown }) => supportApi<any>(`${T}${url}`, method, body ?? {}),
    onSuccess: () => { ["/api/modeles", "/api/navigation", T].forEach(k => void cache.invalidateQueries({ queryKey: [k] })); done?.(); } });
}
const Failure = ({ act }: { act: { error: unknown } }) => act.error ? <p className="pl-alert" role="alert">{supportError(act.error)}</p> : null;

function Settings({ data }: { data: Data }) {
  const [v, setV] = useState(data.settings), act = useAct();
  const set = (patch: Partial<ModelSettings>) => { act.reset(); setV({ ...v, ...patch }); };
  return <form className="pl-card space-y-3 p-4" onSubmit={e => { e.preventDefault(); act.mutate({ url: "/reglages", method: "PUT", body: v }); }} data-testid="models-settings">
    <h2 className="pl-h2">Page « Devenir modèle »</h2>
    <p className="text-sm">{data.settings.published ? <>En ligne : <a className="underline" href={MODELES_PATH} target="_blank" rel="noopener">voir la page</a></> : "Invisible sur le site."}</p>
    <label className="pl-field"><span>Introduction (facultatif)</span><textarea rows={2} maxLength={600} value={v.intro} onChange={e => set({ intro: e.target.value })} /></label>
    <label className="pl-field"><span>Informations pratiques (règlement, retard, tenue…)</span><textarea rows={3} maxLength={800} value={v.practical} onChange={e => set({ practical: e.target.value })} /></label>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="pl-field"><span>Rappel par e-mail, heures avant le rendez-vous</span><input type="number" min={12} max={168} required value={v.reminderHours} onChange={e => set({ reminderHours: Number(e.target.value) })} /></label>
      <label className="pl-field"><span>Tarif de dernière minute affiché, heures avant</span><input type="number" min={1} max={336} required value={v.lastMinuteHours} onChange={e => set({ lastMinuteHours: Number(e.target.value) })} /></label></div>
    <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5" checked={v.published} onChange={e => set({ published: e.target.checked })} data-testid="models-published" />Afficher la page et ouvrir les réservations</label>
    <Failure act={act} />{act.isSuccess && <p role="status" className="text-sm">Réglages enregistrés.</p>}
    <button className="pl-btn pl-btn-primary" disabled={act.isPending} data-testid="models-settings-save">Enregistrer</button>
  </form>;
}

function ServiceForm({ initial, trainings, close }: { initial?: Service; trainings: Training[]; close: () => void }) {
  const [v, setV] = useState(() => initial ?? { title: "", technique: "regard" as TrainingCategory, trainingId: null as number | null, description: "", conditions: "", duration: 60, price: "", questions: [] as ModelQuestion[], active: false });
  const act = useAct(close), set = (patch: Partial<typeof v>) => { act.reset(); setV({ ...v, ...patch }); };
  const question = (label = "", check = true): ModelQuestion => ({ id: crypto.randomUUID().slice(0, 8), label, check });
  const setQ = (i: number, patch: Partial<ModelQuestion>) => set({ questions: v.questions.map((q, j) => j === i ? { ...q, ...patch } : q) });
  return <form className="pl-card space-y-3 p-4" data-testid="service-form" onSubmit={e => { e.preventDefault(); const { title, technique, trainingId, description, conditions, duration, questions, active } = v;
    act.mutate({ url: `/prestations${initial ? `/${initial.id}` : ""}`, method: initial ? "PUT" : "POST", body: { title, technique, trainingId, description, conditions, duration, questions, active, price: price(v.price) } }); }}>
    <h3 className="font-semibold">{initial ? "Modifier la prestation" : "Nouvelle prestation"}</h3>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="pl-field"><span>Nom *</span><input required minLength={3} maxLength={120} value={v.title} onChange={e => set({ title: e.target.value })} data-testid="service-title" /></label>
      <label className="pl-field"><span>Formation liée</span><select value={v.trainingId ?? ""} onChange={e => { const t = trainings.find(x => x.id === Number(e.target.value)); set({ trainingId: t?.id ?? null, technique: (t && trainingCategory(t.slug)) ?? v.technique }); }}><option value="">Toutes</option>{trainings.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
      <label className="pl-field"><span>Technique (filtre du site) *</span><select value={v.technique} onChange={e => set({ technique: e.target.value as TrainingCategory })} data-testid="service-technique">{Object.entries(trainingCategories).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <div className="grid grid-cols-2 gap-3"><label className="pl-field"><span>Durée (min) *</span><input type="number" required min={10} max={480} value={v.duration} onChange={e => set({ duration: Number(e.target.value) })} data-testid="service-duration" /></label>
        <label className="pl-field"><span>Tarif modèle TTC (€) *</span><input required inputMode="decimal" maxLength={8} value={v.price} onChange={e => set({ price: e.target.value })} data-testid="service-price" /></label></div></div>
    <label className="pl-field"><span>Description</span><textarea rows={2} maxLength={600} value={v.description} onChange={e => set({ description: e.target.value })} /></label>
    <label className="pl-field"><span>Conditions et préparation (affichées avant la réservation)</span><textarea rows={2} maxLength={600} value={v.conditions} onChange={e => set({ conditions: e.target.value })} /></label>
    <fieldset className="space-y-2"><legend className="mb-1 text-sm font-semibold">Questionnaire (réponses par oui ou non)</legend>
      <p className="text-sm text-[color:var(--pl-muted)]">Case cochée : un « oui » demande l’avis de la formatrice avant la confirmation.</p>
      {v.questions.map((q, i) => <div key={q.id} className="flex flex-wrap items-center gap-2"><label className="pl-field min-w-0 flex-1 basis-64"><span className="sr-only">Question {i + 1}</span><input required minLength={3} maxLength={200} value={q.label} onChange={e => setQ(i, { label: e.target.value })} /></label>
        <label className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={q.check} onChange={e => setQ(i, { check: e.target.checked })} />À vérifier</label><button type="button" className="pl-btn" aria-label={`Retirer la question ${i + 1}`} onClick={() => set({ questions: v.questions.filter((_, j) => j !== i) })}>Retirer</button></div>)}
      <div className="flex flex-wrap gap-2"><button type="button" className="pl-btn" onClick={() => set({ questions: [...v.questions, question()] })} disabled={v.questions.length >= 20}>Ajouter une question</button>
        {!v.questions.length && <button type="button" className="pl-btn" onClick={() => set({ questions: suggestedQuestions(v.technique).map(l => question(l)) })} data-testid="service-suggest">Proposer des questions</button>}</div>
      {v.questions.length > 0 && !initial && <p className="pl-note">Faites relire le questionnaire par la formatrice avant d’ouvrir la prestation.</p>}</fieldset>
    <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5" checked={v.active} onChange={e => set({ active: e.target.checked })} data-testid="service-active" />Prestation ouverte aux réservations</label>
    <Failure act={act} /><div className="flex gap-2"><button className="pl-btn pl-btn-primary" disabled={act.isPending} data-testid="service-save">Enregistrer</button><button type="button" className="pl-btn" onClick={close}>Fermer</button></div>
  </form>;
}

function SlotForm({ data, initial, close }: { data: Data; initial?: SlotRow; close: () => void }) {
  const services = data.services.filter(s => s.active || s.id === initial?.serviceId);
  const local = initial ? parisLocal(initial.startAt) : "";
  const [v, setV] = useState({ serviceId: initial?.serviceId ?? services[0]?.id ?? "", sessionId: initial?.sessionId ?? "", day: local.slice(0, 10), time: local.slice(11, 16), capacity: initial?.capacity ?? 1, late: initial?.lastMinutePrice ?? "" });
  const act = useAct(close), set = (patch: Partial<typeof v>) => { act.reset(); setV({ ...v, ...patch }); };
  const service = data.services.find(s => s.id === v.serviceId), sessions = data.sessions.filter(s => !service?.trainingId || s.trainingId === service.trainingId), session = sessions.find(s => s.id === v.sessionId);
  const upcoming = (session?.slots ?? []).filter(d => Date.parse(d.end) > Date.now()), booked = initial?.bookings.some(b => activeStates.includes(b.status));
  if (!services.length) return <p className="pl-note">Ouvrez d’abord une prestation.</p>;
  return <form className="pl-card space-y-3 p-4" data-testid="slot-form" onSubmit={e => { e.preventDefault(); act.mutate({ url: `/creneaux${initial ? `/${initial.id}` : ""}`, method: initial ? "PUT" : "POST", body: { serviceId: v.serviceId, sessionId: v.sessionId, start: `${v.day}T${v.time}`, capacity: v.capacity, lastMinutePrice: v.late.trim() ? price(v.late) : null } }); }}>
    <h3 className="font-semibold">{initial ? "Modifier le rendez-vous" : "Nouveau rendez-vous"}</h3>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="pl-field"><span>Prestation *</span><select required disabled={booked} value={v.serviceId} onChange={e => set({ serviceId: e.target.value, sessionId: "", day: "" })} data-testid="slot-service">{services.map(s => <option key={s.id} value={s.id}>{s.title} ({s.duration} min)</option>)}</select></label>
      <label className="pl-field"><span>Session de formation *</span><select required value={v.sessionId} onChange={e => { const s = data.sessions.find(x => x.id === e.target.value), d = s?.slots.find(x => Date.parse(x.end) > Date.now()); set({ sessionId: e.target.value, day: d ? parisLocal(d.start).slice(0, 10) : "", time: d ? parisLocal(d.start).slice(11, 16) : "" }); }} data-testid="slot-session">
        <option value="">Choisir</option>{sessions.map(s => <option key={s.id} value={s.id}>{s.title} · {formatParis(s.slots[0].start, "date")} · {s.trainees} stagiaire{s.trainees > 1 ? "s" : ""}</option>)}</select></label>
      <label className="pl-field"><span>Jour *</span><select required value={v.day} onChange={e => set({ day: e.target.value })} data-testid="slot-day"><option value="">Choisir</option>{upcoming.map(d => { const k = parisLocal(d.start).slice(0, 10); return <option key={d.start} value={k}>{modelDay(d.start)} ({modelTime(d.start)} – {modelTime(d.end)})</option>; })}</select></label>
      <label className="pl-field"><span>Heure de début *</span><input type="time" required step={300} value={v.time} onChange={e => set({ time: e.target.value })} data-testid="slot-time" /></label>
      <label className="pl-field"><span>Nombre de modèles * (un par stagiaire)</span><input type="number" required min={1} max={trainingGroupMax} value={v.capacity} onChange={e => set({ capacity: Number(e.target.value) })} data-testid="slot-capacity" /></label>
      <label className="pl-field"><span>Tarif de dernière minute TTC (€), facultatif</span><input inputMode="decimal" maxLength={8} value={v.late} placeholder={service ? `Moins de ${euro(service.price)}` : ""} onChange={e => set({ late: e.target.value })} data-testid="slot-late" /></label></div>
    {session && v.capacity > session.trainees && <p className="pl-note">Cette session compte {session.trainees} stagiaire{session.trainees > 1 ? "s" : ""} confirmé{session.trainees > 1 ? "s" : ""} : prévoyez un modèle par stagiaire.</p>}
    {booked && <p className="pl-note">Si la date ou l’heure change, les modèles inscrits reçoivent un e-mail.</p>}
    <Failure act={act} /><div className="flex gap-2"><button className="pl-btn pl-btn-primary" disabled={act.isPending} data-testid="slot-save">Enregistrer</button><button type="button" className="pl-btn" onClick={close}>Fermer</button></div>
  </form>;
}

function PersonRow({ p, slot, targets }: { p: Person; slot: SlotRow; targets: SlotRow[] }) {
  const [ask, setAsk] = useState<"refuse" | "cancel" | "erase" | "move" | null>(null), [message, setMessage] = useState(""), [target, setTarget] = useState("");
  const act = useAct(() => { setAsk(null); setMessage(""); }), past = Date.parse(slot.startAt) <= Date.now(), active = activeStates.includes(p.status);
  const go = (action: string) => act.mutate({ url: `/reservations/${p.id}/action`, body: { action, message } });
  const erased = !p.email.includes("@");
  return <li className="space-y-2 border-t border-[color:var(--pl-line)] py-3 text-sm" data-testid="model-booking-row">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><strong>{p.firstName} {p.lastName}</strong><span className="pl-chip" data-tone={tone(p.status)}>{bookingStates[p.status]}{p.status === "cancelled" && p.cancelledBy ? ` ${whyCancelled[p.cancelledBy]}` : ""}</span>
      {!erased && <><a className="break-all underline" href={`tel:${p.phone.replace(/[^\d+]/g, "")}`}>{p.phone}</a><a className="break-all underline" href={`mailto:${p.email}`}>{p.email}</a></>}<span>{euro(p.price)}</span>{p.source === "team" && <span className="pl-chip">Ajouté par l’équipe</span>}</div>
    {p.mailProblem && <p className="pl-alert">Un e-mail n’est pas parti : prévenez cette personne par téléphone.</p>}
    {p.offeredUntil && p.status === "offered" && <p>Réponse attendue avant le {formatParis(p.offeredUntil)}.</p>}
    {p.reason && <p>Message envoyé : {p.reason}</p>}
    {p.answers && (p.answers.yes.length > 0 || p.answers.note) ? <div className={p.status === "review" ? "pl-note" : ""}>{p.answers.yes.length > 0 && <><p className="font-medium">A répondu « oui » :</p><ul className="list-disc pl-5">{p.answers.yes.map(q => <li key={q.id}>{q.label}</li>)}</ul></>}{p.answers.note && <p className="whitespace-pre-line">Précision : {p.answers.note}</p>}</div>
      : p.answers ? <p className="text-[color:var(--pl-muted)]">Questionnaire : « non » à toutes les questions.</p> : active && !past ? <p className="pl-note">Questionnaire non rempli : posez les questions par téléphone.</p> : null}
    {!ask ? <div className="flex flex-wrap gap-2">
      {p.status === "review" && !past && <><button type="button" className="pl-btn pl-btn-primary" disabled={act.isPending} onClick={() => go("confirm")}>Confirmer</button><button type="button" className="pl-btn" onClick={() => setAsk("refuse")}>Refuser</button></>}
      {active && !past && <>{targets.length > 0 && <button type="button" className="pl-btn" onClick={() => setAsk("move")}>Déplacer</button>}{p.status !== "review" && <button type="button" className="pl-btn" onClick={() => setAsk("cancel")}>Annuler</button>}</>}
      {past && ["confirmed", "attended", "absent"].includes(p.status) && !erased && <><button type="button" className="pl-btn" aria-pressed={p.status === "attended"} onClick={() => go("attended")}>Venu·e</button><button type="button" className="pl-btn" aria-pressed={p.status === "absent"} onClick={() => go("absent")}>Absent·e</button></>}
      {(past || !active) && !erased && <button type="button" className="pl-btn" onClick={() => setAsk("erase")}>Effacer ses données</button>}</div>
      : <form className="space-y-2" onSubmit={e => { e.preventDefault(); ask === "move" ? act.mutate({ url: `/reservations/${p.id}/deplacement`, body: { slotId: target } }) : go(ask); }}>
        {ask === "move" ? <label className="pl-field"><span>Nouveau rendez-vous (un e-mail est envoyé)</span><select required value={target} onChange={e => setTarget(e.target.value)}><option value="">Choisir</option>{targets.map(t => <option key={t.id} value={t.id}>{formatParis(t.startAt)}</option>)}</select></label>
          : ask === "erase" ? <p>Effacer définitivement le nom, les coordonnées et les réponses de cette personne ?</p>
            : <label className="pl-field"><span>Message au modèle (facultatif, envoyé par e-mail ; ne citez pas ses réponses de santé)</span><input maxLength={300} value={message} onChange={e => setMessage(e.target.value)} /></label>}
        <div className="flex gap-2"><button className={`pl-btn ${ask === "move" ? "pl-btn-primary" : "pl-btn-danger"}`} disabled={act.isPending}>{{ move: "Déplacer", erase: "Effacer", refuse: "Refuser la demande", cancel: "Annuler le rendez-vous" }[ask]}</button><button type="button" className="pl-btn" onClick={() => { setAsk(null); act.reset(); }}>Retour</button></div></form>}
    <Failure act={act} />
  </li>;
}

function SlotCard({ slot, data }: { slot: SlotRow; data: Data }) {
  const [mode, setMode] = useState<"edit" | "cancel" | "add" | null>(null), [message, setMessage] = useState(""), [person, setPerson] = useState({ firstName: "", lastName: "", email: "", phone: "" });
  const act = useAct(() => setMode(null)), past = Date.parse(slot.startAt) <= Date.now(), open = slot.status === "open" && !past;
  const used = slot.bookings.filter(b => holdingStates.includes(b.status)).length, waiting = slot.bookings.filter(b => b.status === "waitlist").length, active = slot.bookings.filter(b => activeStates.includes(b.status)).length;
  const targets = data.slots.filter(s => s.id !== slot.id && s.serviceId === slot.serviceId && s.status === "open" && !s.problem && Date.parse(s.startAt) > Date.now() && s.bookings.filter(b => holdingStates.includes(b.status)).length < s.capacity);
  const order: BookingState[] = ["review", "confirmed", "offered", "waitlist", "attended", "absent", "cancelled"];
  return <li className="pl-card p-4" data-testid="admin-model-slot">
    <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold"><span className="inline-block first-letter:uppercase">{modelDay(slot.startAt)}</span>, {modelTime(slot.startAt)} – {modelTime(slot.endAt)}</p><p>{slot.title} · {euro(slot.price)}{slot.lastMinutePrice && ` · dernière minute ${euro(slot.lastMinutePrice)}`}</p><p className="text-sm text-[color:var(--pl-muted)]">Session : {slot.session}</p></div>
      <p className="flex flex-wrap gap-1">{slot.status === "cancelled" ? <span className="pl-chip" data-tone="err">Annulé</span> : <span className="pl-chip" data-tone={used >= slot.capacity ? "ok" : undefined}>{used} / {slot.capacity} modèle{slot.capacity > 1 ? "s" : ""}</span>}{waiting > 0 && <span className="pl-chip" data-tone="warn">{waiting} en attente</span>}</p></div>
    {slot.problem && <p className="pl-alert mt-2">{slot.problem} Ce rendez-vous n’est plus proposé sur le site.{active > 0 && " Annulez-le ou modifiez-le : les modèles seront prévenus par e-mail."}</p>}
    {!slot.serviceActive && open && <p className="pl-note mt-2">La prestation est fermée : ce rendez-vous n’est pas affiché sur le site.</p>}
    {slot.bookings.length > 0 && <ul className="mt-3">{[...slot.bookings].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status)).map(p => <PersonRow key={p.id} p={p} slot={slot} targets={targets} />)}</ul>}
    {open && !mode && <div className="mt-3 flex flex-wrap gap-2"><button type="button" className="pl-btn" onClick={() => setMode("add")}>Ajouter un modèle</button><button type="button" className="pl-btn" onClick={() => setMode("edit")}>Modifier</button><button type="button" className="pl-btn" onClick={() => setMode("cancel")}>Annuler le rendez-vous</button></div>}
    {mode === "edit" && <div className="mt-3"><SlotForm data={data} initial={slot} close={() => setMode(null)} /></div>}
    {mode === "cancel" && <form className="mt-3 space-y-2" onSubmit={e => { e.preventDefault(); act.mutate({ url: `/creneaux/${slot.id}/annulation`, body: { message } }); }}><p className="text-sm">{active ? `${active} personne${active > 1 ? "s seront prévenues" : " sera prévenue"} par e-mail.` : "Personne n’est inscrit."}</p>
      {active > 0 && <label className="pl-field"><span>Message (facultatif)</span><input maxLength={300} value={message} onChange={e => setMessage(e.target.value)} /></label>}
      <div className="flex gap-2"><button className="pl-btn pl-btn-danger" disabled={act.isPending}>Annuler le rendez-vous</button><button type="button" className="pl-btn" onClick={() => setMode(null)}>Retour</button></div></form>}
    {mode === "add" && <form className="mt-3 space-y-2" onSubmit={e => { e.preventDefault(); act.mutate({ url: `/creneaux/${slot.id}/reservations`, body: person }); }}><p className="text-sm">{used >= slot.capacity ? "Complet : la personne rejoindra la liste d’attente." : "La personne reçoit la confirmation par e-mail."} Posez-lui les questions du questionnaire avant.</p>
      <div className="grid gap-2 sm:grid-cols-2">{([["firstName", "Prénom", "text"], ["lastName", "Nom", "text"], ["email", "E-mail", "email"], ["phone", "Téléphone", "tel"]] as const).map(([k, l, type]) => <label key={k} className="pl-field"><span>{l} *</span><input required type={type} maxLength={k === "email" ? 254 : k === "phone" ? 35 : 80} value={person[k]} onChange={e => setPerson({ ...person, [k]: e.target.value })} /></label>)}</div>
      <div className="flex gap-2"><button className="pl-btn pl-btn-primary" disabled={act.isPending}>Ajouter</button><button type="button" className="pl-btn" onClick={() => setMode(null)}>Retour</button></div></form>}
    <Failure act={act} />
  </li>;
}

export function AdminModeles() {
  const query = useQuery<Data>({ queryKey: [T], queryFn: () => supportApi<Data>(T), staleTime: 0, refetchInterval: 60_000 });
  const { data: trainings = [] } = useQuery<Training[]>({ queryKey: ["/api/trainings"] });
  const [form, setForm] = useState<"slot" | "service" | string | null>(null), [session, setSession] = useState("");
  const d = query.data;
  if (query.isLoading) return <p role="status">Chargement…</p>;
  if (!d) return <p className="pl-alert" role="alert">{supportError(query.error)}</p>;
  const now = Date.now(), next = d.slots.filter(s => Date.parse(s.startAt) > now && (s.status === "open" || s.bookings.length > 0)), past = d.slots.filter(s => Date.parse(s.startAt) <= now && s.status === "open").reverse();
  const listed = next.filter(s => !session || s.sessionId === session), people = next.filter(s => s.status === "open");
  const count = (states: BookingState[]) => people.reduce((n, s) => n + s.bookings.filter(b => states.includes(b.status)).length, 0);
  const free = people.filter(s => !s.problem && s.serviceActive).reduce((n, s) => n + Math.max(0, s.capacity - s.bookings.filter(b => holdingStates.includes(b.status)).length), 0);
  const known = Array.from(new Map(next.map(s => [s.sessionId, s])).values());
  return <section className="space-y-5" aria-labelledby="modeles-titre" data-testid="admin-modeles">
    <h1 id="modeles-titre" className="pl-h1">Modèles</h1>
    <ul className="pl-kpis">{([["À vérifier", count(["review"])], ["Confirmés", count(["confirmed"])], ["Places libres", free], ["Liste d’attente", count(["waitlist", "offered"])]] as const).map(([l, n]) => <li key={l} className="pl-kpi"><strong>{n}</strong><span className="pl-kpi-label">{l}</span></li>)}</ul>
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="pl-h2">Rendez-vous à venir</h2><div className="flex flex-wrap gap-2">{known.length > 1 && <label className="pl-field"><span className="sr-only">Session</span><select value={session} onChange={e => setSession(e.target.value)}><option value="">Toutes les sessions</option>{known.map(s => <option key={s.sessionId} value={s.sessionId}>{s.session} · {formatParis(s.startAt, "date")}</option>)}</select></label>}
      <button type="button" className="pl-btn pl-btn-primary" onClick={() => setForm(form === "slot" ? null : "slot")} data-testid="slot-new">Nouveau rendez-vous</button></div></div>
    {form === "slot" && <SlotForm data={d} close={() => setForm(null)} />}
    {listed.length ? <ul className="space-y-3">{listed.map(s => <SlotCard key={s.id} slot={s} data={d} />)}</ul> : <p className="text-sm">Aucun rendez-vous à venir.</p>}
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="pl-h2">Prestations</h2><button type="button" className="pl-btn" onClick={() => setForm(form === "service" ? null : "service")} data-testid="service-new">Nouvelle prestation</button></div>
    {form === "service" && <ServiceForm trainings={trainings} close={() => setForm(null)} />}
    <ul className="space-y-2">{d.services.map(s => <li key={s.id}>{form === s.id ? <ServiceForm initial={s} trainings={trainings} close={() => setForm(null)} /> : <div className="pl-card flex flex-wrap items-center justify-between gap-2 p-3 text-sm"><p><strong>{s.title}</strong> · {trainingCategories[s.technique]} · {s.duration} min · {euro(s.price)} · {s.questions.length} question{s.questions.length > 1 ? "s" : ""} <span className="pl-chip" data-tone={s.active ? "ok" : undefined}>{s.active ? "Ouverte" : "Fermée"}</span></p><button type="button" className="pl-btn" onClick={() => setForm(s.id)}>Modifier<span className="sr-only"> {s.title}</span></button></div>}</li>)}</ul>
    {past.length > 0 && <details className="pl-card p-4"><summary className="cursor-pointer font-semibold">Rendez-vous passés (60 derniers jours) : {past.length}</summary><p className="mt-2 text-sm text-[color:var(--pl-muted)]">Les réponses au questionnaire sont effacées {ANSWERS_DAYS} jours après le rendez-vous.</p><ul className="mt-3 space-y-3">{past.map(s => <SlotCard key={s.id} slot={s} data={d} />)}</ul></details>}
    {d.direction && <Settings data={d} />}
  </section>;
}
