import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CalendarPlus, ChevronLeft, ChevronRight, Ban } from "lucide-react";
import { supportError } from "@/lib/support-api";
import { T, addDays, age, conversationLabels, dayLabel, dayOf, hhmm, kindLabels, longDay, mondayOf, roomShort, useUrlState, type Board, type Entry, type Month, type Overview, type RequestRow } from "./api";
import { DayView, MobileList, MonthView, WeekGrid, ruleSummary } from "./grid";
import { Sheet, type SheetTarget } from "./sheet";
import { NewRequest } from "./requests";
import { BlockForm } from "@/components/agenda/admin-planning";
import { rentalStates, trainingStates } from "@shared/agenda";

const demande: Record<string, string> = { ...trainingStates, ...rentalStates };
const activities = [["", "Toutes activités"], ["rental", "Locations"], ["training", "Formations"], ["block", "Blocages et fermetures"], ["legacy", "Historique"], ["proposal", "Propositions"]] as const;
const states = [["", "Tous statuts"], ["conflict", "En conflit"], ["proposal", "Proposé (non bloquant)"], ["confirmed", "Confirmé"]] as const;

export function RequestItem({ row, now, open }: { row: RequestRow; now: string; open: (id: string, origin: HTMLElement) => void }) {
  return <button type="button" onClick={e => open(row.threadId, e.currentTarget)} data-thread={row.threadId}
    aria-label={`${kindLabels[row.kind]} ${row.reference}, ${row.name}, depuis ${age(row.createdAt, now)}${row.unread ? ", message client non lu" : ""}`}>
    <span className="flex flex-wrap items-center justify-between gap-1"><strong className="truncate">{kindLabels[row.kind]} · {row.name}</strong>
      <span className="text-xs text-[color:var(--pl-muted)]">{age(row.createdAt, now)}</span></span>
    <span className="block truncate text-xs">{row.label ?? row.subject}{row.slot ? ` · ${dayLabel(row.slot.start.slice(0, 10))} ${hhmm(row.slot.start)}` : row.kind !== "rental" ? " · sans date" : ""}</span>
    <span className="mt-0.5 flex flex-wrap gap-1">
      {row.demande && <span className="pl-chip">Demande : {demande[row.demande] ?? row.demande}</span>}
      <span className="pl-chip">Conversation : {conversationLabels[row.conversation]}</span>
      {!row.assigneeId && <span className="pl-chip" data-tone="warn">Non attribuée</span>}
      {row.unread && <span className="pl-chip" data-tone="err">Message non lu</span>}
    </span>
  </button>;
}

export function PlanningHome() {
  const url = useUrlState();
  const overview = useQuery<Overview>({ queryKey: [`${T}/overview`], staleTime: 0, refetchInterval: 60_000 });
  const today = overview.data?.today;
  const view = (url.get("vue") as "semaine" | "jour" | "mois") || "semaine";
  const date = url.get("date") || today || "";
  const space = url.get("espace") || "";
  const activity = url.get("activite") || "";
  const state = url.get("statut") || "";
  const history = url.get("historique") === "1";
  const from = view === "semaine" ? mondayOf(date || "2000-01-03") : date;
  const days = view === "jour" ? 1 : 7;
  const boardQuery = new URLSearchParams({ from, days: String(days), ...(space && { space }), ...(history && { history: "1" }) });
  const board = useQuery<Board>({ queryKey: [`${T}/board?${boardQuery}`], enabled: Boolean(date) && view !== "mois", staleTime: 0, refetchInterval: 60_000 });
  const month = useQuery<Month>({ queryKey: [`${T}/summary?${new URLSearchParams({ month: (date || "2000-01").slice(0, 7), ...(space && { space }) })}`], enabled: Boolean(date) && view === "mois", staleTime: 0 });
  const allRooms = useQuery<Board>({ queryKey: [`${T}/board?from=${today}&days=1`], enabled: Boolean(today) });
  const rooms = (allRooms.data?.rooms ?? board.data?.rooms ?? []).map(r => ({ id: r.id, name: r.name }));
  const [extra, setExtra] = useState<"request" | "block" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const origin = useRef<HTMLElement | null>(null);
  const originKey = useRef<string | null>(null);
  const remember = (el: HTMLElement) => {
    origin.current = el;
    originKey.current = el.getAttribute("data-entry") ? `[data-entry="${el.getAttribute("data-entry")}"]` : el.getAttribute("data-thread") ? `[data-thread="${el.getAttribute("data-thread")}"]` : null;
  };
  const fiche = url.get("fiche");
  const lastEntry = useRef<Entry | null>(null);
  const target: SheetTarget | null = (() => {
    if (!fiche) return null;
    if (fiche.startsWith("t:")) return { type: "thread", id: fiche.slice(2) };
    // Une occupation annulée depuis sa fiche quitte la grille : la fiche reste ouverte sur son dernier état connu.
    const entry = board.data?.entries.find(e => e.id === fiche.slice(2)) ?? overview.data?.next.find(e => e.id === fiche.slice(2))
      ?? (lastEntry.current?.id === fiche.slice(2) ? lastEntry.current : undefined);
    if (entry) lastEntry.current = entry;
    return entry ? { type: "entry", entry } : null;
  })();
  const openEntry = useCallback((entry: Entry, el: HTMLElement) => { remember(el); url.set({ fiche: entry.threadId ? `t:${entry.threadId}` : `e:${entry.id}` }); }, [url]);
  const openThread = useCallback((id: string, el: HTMLElement) => { remember(el); url.set({ fiche: `t:${id}` }); }, [url]);
  const close = useCallback(() => {
    url.set({ fiche: null });
    const el = origin.current;
    window.setTimeout(() => {
      // Retour du focus sur l'élément d'origine (ou son équivalent après rafraîchissement).
      if (el && document.body.contains(el)) el.focus();
      else if (originKey.current) document.querySelector<HTMLElement>(originKey.current)?.focus();
      else if (fiche) document.querySelector<HTMLElement>(`[data-thread="${fiche.slice(2)}"], [data-entry="${fiche.slice(2)}"]`)?.focus();
    }, 60);
  }, [url, fiche]);
  useEffect(() => { if (!url.get("date") && today) url.set({ date: today }, false); }, [today]); // eslint-disable-line react-hooks/exhaustive-deps

  const filtered: Board | undefined = board.data && {
    ...board.data,
    entries: board.data.entries.filter(e => (!activity || (activity === "block" ? ["block", "closure"].includes(e.kind) : activity === "legacy" ? ["legacy", "history"].includes(e.kind) : e.kind === activity))
      && (!state || (state === "conflict" ? e.conflict : state === "proposal" ? e.kind === "proposal" : e.kind === "rental" && e.status === "confirmed"))),
  };
  const step = view === "jour" ? 1 : view === "mois" ? 0 : 7;
  const shift = (dir: number) => {
    if (view === "mois") { const [y, m] = date.slice(0, 7).split("-").map(Number); const next = new Date(Date.UTC(y, m - 1 + dir, 1)).toISOString().slice(0, 10); url.set({ date: next }); }
    else url.set({ date: addDays(date, dir * step) });
  };
  const o = overview.data;
  const p = o?.permissions;
  const period = view === "mois" ? new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${date.slice(0, 7)}-15T12:00:00Z`))
    : view === "jour" ? longDay(date) : `Semaine du ${longDay(from)}`;
  const empty = filtered && filtered.entries.length === 0;
  const kpiButton = (label: string, value: string | number, detail: string, onClick: () => void, testid: string) =>
    <button type="button" className="pl-kpi" onClick={onClick} data-testid={testid} aria-label={`${value} · ${label} · ${detail}`} title={detail}>
      <strong>{value}</strong><span className="pl-kpi-label">{label}</span><span className="pl-kpi-detail">{detail}</span></button>;
  const arrivalDay = (e: Entry) => e.day ?? dayOf(e.start);
  const when = (e: Entry) => `${arrivalDay(e) === o?.today ? "Aujourd’hui" : dayLabel(arrivalDay(e))} ${e.fullDay ? "journée" : hhmm(e.start)}`;
  const nextArrival = o?.next[0];
  return <div className="space-y-4">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="pl-h1">Planning</h1><p className="text-sm text-[color:var(--pl-muted)]">{o ? `Aujourd’hui : ${longDay(o.today)}` : "Chargement…"}</p></div>
      <div className="flex flex-wrap gap-2">
        {p?.createRequest && <button type="button" className="pl-btn pl-btn-primary" aria-pressed={extra === "request"} onClick={() => setExtra(extra === "request" ? null : "request")}><CalendarPlus aria-hidden className="h-4 w-4" />Nouvelle demande</button>}
        {p?.rules && <button type="button" className="pl-btn" aria-pressed={extra === "block"} onClick={() => setExtra(extra === "block" ? null : "block")}><Ban aria-hidden className="h-4 w-4" />Bloquer un espace</button>}
      </div>
    </div>
    {overview.isError && <p role="alert" className="pl-alert">{supportError(overview.error)}</p>}
    {notice && <p role="status" className="pl-success">{notice}</p>}
    {extra === "request" && <section className="pl-card p-4"><NewRequest rooms={rooms} retro={Boolean(p?.retroactive || p?.retroManage)} unlimited={Boolean(p?.retroManage)} done={(m, id) => { setExtra(null); setNotice(m); url.set({ fiche: `t:${id}` }); }} /></section>}
    {extra === "block" && <section className="pl-card p-4"><BlockForm rooms={rooms as never} open /></section>}
    {o && <section className="pl-nextcard pl-card" aria-label="Prochaine arrivée" data-testid="next-arrival">
      {nextArrival ? <button type="button" onClick={ev => openEntry(nextArrival, ev.currentTarget)} data-entry={nextArrival.id}>
        <span className="text-xs uppercase tracking-wide text-[color:var(--pl-muted)]">Prochaine arrivée</span>
        <strong className="block">{when(nextArrival)} · {nextArrival.room}</strong>
        <span className="block text-sm">{nextArrival.label} · ouvrir la fiche</span></button>
        : <p className="text-sm">Aucune arrivée prévue dans les 31 prochains jours.</p>}
    </section>}
    {o && <section className="pl-kpis" aria-label="Indicateurs">
      {kpiButton("Arrivées aujourd’hui", o.kpis.arrivalsToday.count, o.kpis.arrivalsToday.count ? o.kpis.arrivalsToday.byRoom.map(r => `${r.name} ${r.count}`).join(" · ") : "Aucune arrivée prévue aujourd’hui",
        () => url.set({ vue: "jour", date: o.today }), "kpi-arrivals")}
      {kpiButton("Demandes à traiter", o.kpis.toProcess.count, o.kpis.toProcess.oldest ? `La plus ancienne : ${age(o.kpis.toProcess.oldest, o.now)}` : "Rien en attente de l’équipe",
        () => url.set({ section: "demandes", filtre: "todo", vue: null, fiche: null }), "kpi-todo")}
      {kpiButton("En attente du client", o.kpis.waitingClient.count, o.kpis.waitingClient.count ? `Depuis ${age(o.kpis.waitingClient.oldest!, o.now)} pour la plus ancienne` : "Aucune proposition en attente",
        () => url.set({ section: "demandes", filtre: "waiting", vue: null, fiche: null }), "kpi-waiting")}
      {(o.kpis.retroPending?.count ?? 0) > 0 && kpiButton("Anciennes demandes à régulariser", o.kpis.retroPending!.count, `Créneau passé, toujours en attente${o.kpis.retroPending!.oldest ? ` · la plus ancienne : ${age(o.kpis.retroPending!.oldest, o.now)}` : ""}`,
        () => url.set({ section: "demandes", filtre: "retro", vue: null, fiche: null }), "kpi-retro")}
      {kpiButton("Prochaine formation", o.kpis.nextTraining ? dayLabel(o.kpis.nextTraining.start.slice(0, 10)) : "—",
        o.kpis.nextTraining ? `${o.kpis.nextTraining.title} · ${o.kpis.nextTraining.seats}/${o.kpis.nextTraining.capacity} places${o.kpis.nextTraining.room ? ` · ${o.kpis.nextTraining.room}` : ""}` : "Aucune session publiée",
        () => o.kpis.nextTraining ? url.set({ vue: "jour", date: o.kpis.nextTraining.start.slice(0, 10) }) : url.set({ section: "formations" }), "kpi-training")}
    </section>}
    {p?.teamAccess && <a className="pl-btn w-fit" href="/admin?section=commercial&sous=chiffres" onClick={e => { e.preventDefault(); url.set({ section: "commercial", sous: "chiffres" }); }}>Tableau de bord commercial</a>}
    {o && o.missingRules.length > 0 && <details className="pl-note pl-rules-note" data-testid="missing-rules">
      <summary>Règles à renseigner pour {o.missingRules.length} espace{o.missingRules.length > 1 ? "s" : ""} · confirmation directe impossible</summary>
      <p className="mt-1">{o.missingRules.map(r => `${r.name} (${r.missing.join(", ")})`).join(" ; ")}.
        Sans elles, le site affiche « Disponibilité à confirmer » et aucune confirmation directe n’est possible. {p?.rules ? <a className="underline" href="/admin?section=espaces">Renseigner les règles</a> : "À renseigner par le responsable planning."}</p>
    </details>}
    <div className="pl-body">
      <section className="min-w-0 space-y-3" aria-label="Planning">
        <div className="pl-toolbar">
          <button type="button" className="pl-btn" onClick={() => today && url.set({ date: today })}>Aujourd’hui</button>
          <button type="button" className="pl-btn" onClick={() => shift(-1)} aria-label={view === "jour" ? "Jour précédent" : view === "mois" ? "Mois précédent" : "Semaine précédente"}><ChevronLeft aria-hidden className="h-4 w-4" /></button>
          <button type="button" className="pl-btn" onClick={() => shift(1)} aria-label={view === "jour" ? "Jour suivant" : view === "mois" ? "Mois suivant" : "Semaine suivante"}><ChevronRight aria-hidden className="h-4 w-4" /></button>
          <label className="sr-only" htmlFor="pl-date">Date</label>
          <input id="pl-date" type="date" value={date} onChange={e => e.target.value && url.set({ date: e.target.value })} />
          <span className="flex gap-1" role="group" aria-label="Vue">
            {(["jour", "semaine", "mois"] as const).map(v => <button key={v} type="button" className="pl-btn" aria-pressed={view === v} onClick={() => url.set({ vue: v })}>{v[0].toUpperCase() + v.slice(1)}</button>)}
          </span>
          <label className="sr-only" htmlFor="pl-space">Espace</label>
          <select id="pl-space" value={space} onChange={e => url.set({ espace: e.target.value || null })}><option value="">Tous les espaces</option>{rooms.map(r => <option key={r.id} value={r.id}>{roomShort(r.name)}</option>)}</select>
          {view !== "mois" && <>
            <label className="sr-only" htmlFor="pl-activity">Activité</label>
            <select id="pl-activity" value={activity} onChange={e => url.set({ activite: e.target.value || null })}>{activities.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <label className="sr-only" htmlFor="pl-state">Statut</label>
            <select id="pl-state" value={state} onChange={e => url.set({ statut: e.target.value || null })}>{states.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={history} onChange={e => url.set({ historique: e.target.checked ? "1" : null })} />Historique / forfaits</label>
          </>}
        </div>
        <h2 className="pl-h2" aria-live="polite">{period}</h2>
        {(board.isError || month.isError) && <p role="alert" className="pl-alert">{supportError(board.error || month.error)}</p>}
        {view !== "mois" && !filtered && <p role="status">Chargement du planning…</p>}
        {view === "semaine" && filtered && <WeekGrid data={filtered} open={openEntry} onDay={d => url.set({ vue: "jour", date: d })} highlight={url.get("focus")} />}
        {view === "jour" && filtered && <DayView data={filtered} day={date} open={openEntry} />}
        {view !== "mois" && filtered && <MobileList data={filtered} open={openEntry} from={from} />}
        {view === "mois" && month.data && <MonthView data={month.data} onDay={d => url.set({ vue: "jour", date: d })} />}
        {empty && view === "semaine" && <p className="text-sm">Aucune occupation cette semaine{activity || state ? " pour ces filtres" : ""}. {ruleSummary(filtered!)}</p>}
        {filtered && <p className="text-xs text-[color:var(--pl-muted)]">Légende : plein = réservé ; pointillés = proposition (ne bloque pas) ; liseré rouge = conflit réel ; hachures = fermé ; gris = historique ou horaires non renseignés. Chaque état porte aussi une icône et un libellé.</p>}
      </section>
      <aside className="pl-side" aria-label="À traiter, conflits et arrivées">
        <section className="pl-card"><h2 className="pl-h2">À traiter <span className="text-sm font-normal">({o?.kpis.toProcess.count ?? "…"})</span></h2>
          <ul className="mt-1 space-y-1">{o?.todo.slice(0, 8).map(r => <li key={r.threadId}><RequestItem row={r} now={o.now} open={openThread} /></li>)}</ul>
          {o && o.todo.length === 0 && <p className="text-sm">Aucune demande en attente de l’équipe.</p>}
          {o && o.todo.length > 8 && <button type="button" className="pl-more" onClick={() => url.set({ section: "demandes", filtre: "todo", fiche: null })}>Voir les {o.todo.length} demandes</button>}
        </section>
        <section className="pl-card"><h2 className="pl-h2">Conflits et alertes</h2>
          <ul className="mt-1 space-y-1">
            {o?.alerts.map(a => <li key={a.id}><button type="button" onClick={e => a.threadId && openThread(a.threadId, e.currentTarget)} data-thread={a.threadId ?? undefined}>
              <AlertTriangle aria-hidden className="mr-1 inline h-4 w-4 text-[color:var(--pl-err)]" />{a.message}</button></li>)}
            {o?.conflicts.map(c => <li key={c.a.id + c.b.id}><button type="button" onClick={e => { const id = c.a.threadId ?? c.b.threadId; if (id) openThread(id, e.currentTarget); else url.set({ vue: "jour", date: c.a.start.slice(0, 10) }); }}>
              <AlertTriangle aria-hidden className="mr-1 inline h-4 w-4 text-[color:var(--pl-err)]" />Conflit · {c.room} · {dayLabel(c.a.start.slice(0, 10))} : {c.a.label} ({hhmm(c.a.start)}–{hhmm(c.a.end)}) et {c.b.label} ({hhmm(c.b.start)}–{hhmm(c.b.end)})</button></li>)}
          </ul>
          {o && !o.alerts.length && !o.conflicts.length && <p className="text-sm">Aucun conflit ni alerte sur les 31 prochains jours.</p>}
        </section>
        <section className="pl-card"><h2 className="pl-h2">Prochaines arrivées</h2>
          <ul className="mt-1 space-y-1">{o?.next.map(e => <li key={e.id}><button type="button" onClick={ev => openEntry(e, ev.currentTarget)} data-entry={e.id}>
            <strong>{when(e)}</strong> · {e.room}<br /><span className="text-xs">{e.label}</span></button></li>)}</ul>
          {o && o.next.length === 0 && <p className="text-sm">Aucune arrivée prévue dans les 31 prochains jours.</p>}
        </section>
      </aside>
    </div>
    {target && p && <Sheet target={target} onClose={close} permissions={p} rooms={rooms} onDone={(m, id) => { setNotice(m); url.set({ focus: id }, false); }} />}
  </div>;
}
