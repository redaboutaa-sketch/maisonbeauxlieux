import { AlertTriangle, Ban, CalendarClock, Clock, GraduationCap, HelpCircle, KeyRound, Lock, type LucideIcon } from "lucide-react";
import { addDays, dayLabel, dayOf, entryLabels, hhmm, longDay, roomShort, type Board, type Entry, type Month } from "./api";

const icons: Record<Entry["kind"], LucideIcon> = { rental: KeyRound, training: GraduationCap, block: Ban, closure: Lock, legacy: Clock, history: Clock, proposal: CalendarClock };
export type Open = (entry: Entry, origin: HTMLElement) => void;

function entryText(e: Entry) {
  const time = e.fullDay ? "Journée entière" : `${hhmm(e.start)}–${hhmm(e.end)}`;
  const extra = e.kind === "training" ? ` · ${e.seats ?? 0}/${e.capacity ?? "?"} places${e.dayCount && e.dayCount > 1 ? ` · jour ${e.dayIndex}/${e.dayCount}` : ""}`
    : e.kind === "rental" && e.capacity != null ? ` · ${e.seats ?? e.capacity}/${e.capacity} poste${e.capacity > 1 ? "s" : ""}`
    : e.kind === "proposal" ? `${e.concurrent && e.concurrent > 1 ? ` · ${e.concurrent} demandes sur ce créneau` : ""}${e.blocked ? " · créneau déjà occupé" : ""}` : "";
  return { time, extra };
}

export function EntryCard({ entry, open, highlight }: { entry: Entry; open: Open; highlight?: boolean }) {
  const Icon = icons[entry.kind];
  const { time, extra } = entryText(entry);
  const name = `${entryLabels[entry.kind]}, ${time}, ${entry.label}${extra}${entry.conflict ? ", conflit" : ""}`;
  return <button type="button" className="pl-entry" data-kind={entry.kind} data-conflict={entry.conflict ? "true" : undefined} data-highlight={highlight ? "true" : undefined}
    aria-label={name} data-entry={entry.id} onClick={e => open(entry, e.currentTarget)}>
    {entry.conflict && <span className="pl-badge-conflict"><AlertTriangle aria-hidden className="h-3 w-3 shrink-0" />Conflit</span>}
    <span className="pl-entry-time"><span className="pl-time">{time}</span></span>
    <span className="pl-entry-label"><Icon aria-hidden className="mr-1 inline h-3 w-3 align-[-0.1em]" />{entry.label}{extra}</span>
    {entry.kind === "proposal" && <span className="block italic">Proposé · ne bloque pas</span>}
    {entry.kind === "history" && entry.legacyStatus && <span className="block italic">{entry.legacyStatus} · n’occupe rien</span>}
  </button>;
}

function RuleState({ state, ranges }: { state: string; ranges: { start: string; end: string }[] }) {
  // Horaires d'ouverture configurés, indépendants des réservations ; « Libre » est réservé aux plages réellement calculées (panneau Déplacer).
  if (state === "open") return <span className="pl-state" data-testid="opening"><Clock aria-hidden className="h-3 w-3 shrink-0" /><span>Ouverture : {ranges.map(r => `${r.start}–${r.end}`).join(", ")}</span></span>;
  if (state === "appointment") return <span className="pl-state" data-testid="appointment"><CalendarClock aria-hidden className="h-3 w-3 shrink-0" /><span>Sur rendez-vous</span></span>;
  if (state === "closed") return <span className="pl-state"><Lock aria-hidden className="h-3 w-3" />Fermé</span>;
  return <span className="pl-state"><HelpCircle aria-hidden className="h-3 w-3" />Horaires non renseignés · non réservable en ligne</span>;
}

const overlapsDay = (e: Entry, day: string) => dayOf(e.start) <= day && dayOf(new Date(Date.parse(e.end) - 1).toISOString()) >= day;

export function WeekGrid({ data, open, onDay, highlight }: { data: Board; open: Open; onDay: (day: string) => void; highlight?: string | null }) {
  return <div className="pl-gridwrap"><div className="pl-grid" style={{ ["--pl-days" as string]: data.days.length }} role="grid" aria-label="Planning des espaces par jour">
    <div className="pl-head" role="columnheader">Espaces</div>
    {data.days.map(d => <div key={d.date} className="pl-head" role="columnheader" data-today={d.date === data.today ? "true" : undefined}>
      <button type="button" onClick={() => onDay(d.date)} className="underline-offset-2 hover:underline">{dayLabel(d.date)}</button>
      {d.dst && <span className="block text-[0.7rem] font-normal">{d.dst}</span>}
    </div>)}
    {data.rooms.map(room => <div key={room.id} className="contents" role="row">
      <div className="pl-roomcell" role="rowheader" title={room.name}>{roomShort(room.name)}
        {room.gaps.length > 0 && <span className="block text-[0.7rem] font-normal text-[color:var(--pl-muted)]" title={`À renseigner : ${room.gaps.join(", ")}`}>{room.rules?.hasOpenings ? "Règles à compléter" : "Règles à renseigner"}</span>}</div>
      {data.days.map((d, i) => {
        const cell = data.entries.filter(e => e.spaceId === room.id && overlapsDay(e, d.date));
        const state = room.days[i];
        return <div key={d.date} className="pl-cell" data-state={state.state} role="gridcell">
          <RuleState state={state.state} ranges={state.ranges} />
          {cell.slice(0, 3).map(e => <EntryCard key={e.id + d.date} entry={e} open={open} highlight={highlight === e.threadId} />)}
          {cell.length > 3 && <button type="button" className="pl-more" onClick={() => onDay(d.date)}>+ {cell.length - 3} autre{cell.length - 3 > 1 ? "s" : ""} · voir la journée</button>}
        </div>;
      })}
    </div>)}
  </div></div>;
}

const minutes = (iso: string) => { const [h, m] = hhmm(iso).split(":").map(Number); return h * 60 + m; };

export function DayView({ data, day, open }: { data: Board; day: string; open: Open }) {
  const startHour = 7, endHour = 22, px = 48 / 60;
  const items = data.entries.filter(e => overlapsDay(e, day));
  return <div>
    {data.days[0]?.dst && <p className="mb-2 text-sm font-semibold">{data.days[0].dst}</p>}
    <div className="pl-dayrules">{data.rooms.map(room => <span key={room.id}><strong title={room.name}>{roomShort(room.name)}</strong> · <RuleState state={room.days[0]?.state ?? "unknown"} ranges={room.days[0]?.ranges ?? []} />{clientWindows(room)}</span>)}</div>
    <div className="pl-dayview" style={{ ["--pl-rooms" as string]: data.rooms.length }}>
      <div><div className="pl-dayhead" aria-hidden />{Array.from({ length: endHour - startHour }, (_, i) => <div key={i} className="pl-hour">{String(startHour + i).padStart(2, "0")}:00</div>)}</div>
      {data.rooms.map(room => <div key={room.id} className="pl-daycol" aria-label={`${roomShort(room.name)}, ${longDay(day)}`} role="group">
        <div className="pl-head sticky top-0" style={{ position: "absolute", top: 0, left: 0, right: 0, zIndex: 1 }} title={room.name}>{roomShort(room.name)}</div>
        <div className="pl-dayhead" aria-hidden />{Array.from({ length: endHour - startHour }, (_, i) => <div key={i} className="pl-hour" aria-hidden />)}
        {items.filter(e => e.spaceId === room.id).map(e => {
          const from = dayOf(e.start) < day || e.fullDay ? startHour * 60 : Math.max(minutes(e.start), startHour * 60);
          const to = dayOf(e.end) > day || e.fullDay ? endHour * 60 : Math.min(minutes(e.end) || 24 * 60, endHour * 60);
          return <div key={e.id} style={{ position: "absolute", top: `calc(1.9rem + ${(from - startHour * 60) * px}px)`, height: `${Math.max(28, (to - from) * px)}px`, left: 0, right: 0 }}>
            <EntryCard entry={e} open={open} />
          </div>;
        })}
      </div>)}
    </div>
    {items.length === 0 && <p className="mt-2 text-sm">Aucune occupation ce jour. {ruleSummary(data)}</p>}
  </div>;
}

export function ruleSummary(data: Board) {
  const complete = data.rooms.filter(r => r.gaps.length === 0).length;
  const partial = data.rooms.filter(r => r.gaps.length > 0 && r.rules?.hasOpenings).length;
  const none = data.rooms.filter(r => !r.rules?.hasOpenings).length;
  const s = (n: number) => (n > 1 ? "s" : "");
  return `${complete} espace${s(complete)} aux règles complètes, ${partial} aux règles à compléter, ${none} sans horaires renseignés.`;
}

export function MonthView({ data, onDay }: { data: Month; onDay: (day: string) => void }) {
  const names = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];
  return <div>
    <div className="pl-month mb-1" aria-hidden>{names.map(n => <span key={n} className="text-center text-xs font-semibold">{n}</span>)}</div>
    <div className="pl-month" role="grid" aria-label="Synthèse du mois">
      {data.days.map(d => {
        const c = d.counts;
        const total = c.rental + c.training + c.block + c.closure + c.legacy;
        const label = `${longDay(d.date)} : ${total} occupation${total > 1 ? "s" : ""}${c.proposal ? `, ${c.proposal} proposition(s)` : ""}${d.conflicts ? `, ${d.conflicts} en conflit` : ""}${d.rooms.every(r => r.state === "appointment") ? ", sur rendez-vous" : ""}`;
        return <button key={d.date} type="button" data-out={!d.inMonth ? "true" : undefined} data-today={d.date === data.today ? "true" : undefined} aria-label={label} onClick={() => onDay(d.date)}>
          <span className="font-semibold">{Number(d.date.slice(8))}</span>
          <span className="mt-1 block">
            {c.rental > 0 && <span className="pl-dot"><KeyRound aria-hidden className="h-3 w-3" />{c.rental}</span>}
            {c.training > 0 && <span className="pl-dot"><GraduationCap aria-hidden className="h-3 w-3" />{c.training}</span>}
            {c.block + c.closure > 0 && <span className="pl-dot"><Ban aria-hidden className="h-3 w-3" />{c.block + c.closure}</span>}
            {c.legacy > 0 && <span className="pl-dot"><Clock aria-hidden className="h-3 w-3" />{c.legacy}</span>}
            {c.proposal > 0 && <span className="pl-dot"><CalendarClock aria-hidden className="h-3 w-3" />{c.proposal}</span>}
            {d.conflicts > 0 && <span className="pl-dot text-[color:var(--pl-err)]"><AlertTriangle aria-hidden className="h-3 w-3" />{d.conflicts}</span>}
          </span>
          {total === 0 && !c.proposal && d.inMonth && <span className="pl-month-empty block text-[0.7rem] text-[color:var(--pl-muted)]">{d.rooms.every(r => r.state === "unknown") ? "Horaires non renseignés" : d.rooms.every(r => r.state === "appointment") ? "Sur rendez-vous" : "Aucune occupation"}</span>}
          {total + c.proposal > 0 && d.inMonth && d.rooms.every(r => r.state === "appointment") && <span className="pl-month-empty block text-[0.7rem] text-[color:var(--pl-muted)]">Sur rendez-vous</span>}
        </button>;
      })}
    </div>
    <p className="mt-2 text-xs text-[color:var(--pl-muted)]">Pictogrammes : clé = location, toque = formation, interdit = blocage/fermeture, horloge = historique, calendrier = proposition, triangle = conflit. Cliquez un jour pour le détail.</p>
  </div>;
}

// Marges comprises : 09:00–20:00 avec 15/15 min ⇒ créneaux client 09:15–19:45.
const shift = (hm: string, delta: number) => { const t = Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5)) + delta; return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; };
function clientWindows(room: Board["rooms"][number]) {
  const day = room.days[0];
  // Horaires = temps client (marges seulement entre deux occupations) : la plage affichée est déjà celle du client.
  if (day?.state !== "open" || !day.ranges.length || room.rules?.edgeMargins === false || room.rules?.before == null || room.rules?.after == null || (!room.rules.before && !room.rules.after)) return null;
  return <span className="text-xs text-[color:var(--pl-muted)]" data-testid="client-window"> (créneaux client {day.ranges.map(r => `${shift(r.start, room.rules!.before!)}–${shift(r.end, -room.rules!.after!)}`).join(", ")})</span>;
}

export function MobileList({ data, open, from }: { data: Board; open: Open; from: string }) {
  const name = (day: string) => day === data.today ? "Aujourd’hui" : day === addDays(data.today, 1) ? "Demain" : longDay(day);
  const itemsOf = (day: string) => data.entries.filter(e => overlapsDay(e, day));
  const section = (day: string) => {
    const items = itemsOf(day);
    return <section key={day} aria-label={name(day)} data-day={day}>
      {data.days.length > 1 && <h3 className="pl-h2 mb-1">{name(day)}</h3>}
      {items.length === 0 ? <p className="text-sm text-[color:var(--pl-muted)]">Aucune occupation.</p>
        : <ul className="space-y-1">{items.map(e => <li key={e.id + day}>
          <span className="text-xs text-[color:var(--pl-muted)]">{roomShort(data.rooms.find(r => r.id === e.spaceId)?.name ?? "")}</span>
          <EntryCard entry={e} open={open} />
        </li>)}</ul>}
    </section>;
  };
  // Semaine en cours : la liste commence à aujourd'hui (ou à la prochaine activité si la journée est vide) ;
  // les jours précédents restent consultables, repliés en tête de liste.
  const days = data.days.map(d => d.date);
  const upcoming = days.filter(d => d >= data.today);
  const nextBusy = upcoming.find(d => itemsOf(d).length > 0);
  const start = data.days.length > 1 && upcoming.length && upcoming.length < days.length ? data.today : null;
  if (!start) return <div className="pl-list space-y-3">{days.map(section)}{from && null}</div>;
  const before = days.filter(d => d < start);
  const jump = () => document.querySelector(`.pl-list [data-day="${nextBusy}"]`)?.scrollIntoView({ block: "start" });
  return <div className="pl-list space-y-3">
    <details className="pl-past" data-testid="mobile-past">
      <summary>Jours passés de la semaine ({before.length})</summary>
      <div className="mt-2 space-y-3">{before.map(section)}</div>
    </details>
    {!itemsOf(start).length && nextBusy && <p className="text-sm" data-testid="mobile-next">Aujourd’hui : aucune occupation. <button type="button" className="pl-link" onClick={jump}>Prochaine activité : {name(nextBusy)}</button></p>}
    {days.filter(d => d >= start).map(section)}
  </div>;
}
