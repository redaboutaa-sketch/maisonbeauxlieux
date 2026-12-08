import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Space } from "./api";
import { addDays, dayLong, durationLabel, formulaNames, monthYear, todayParis, weekday, type Search } from "./lib";
import { icon, Modal } from "./ui";

const weekdays = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"];
export function Calendar({ value, onChange, closedDays = [] }: { value: string | null; onChange: (d: string) => void; closedDays?: number[] }) {
  const today = todayParis();
  const [month, setMonth] = useState((value ?? today).slice(0, 7));
  const first = `${month}-01`;
  const offset = (weekday(first) + 6) % 7;
  const days = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  const shift = (n: number) => { const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + n, 1)); setMonth(d.toISOString().slice(0, 7)); };
  const max = addDays(today, 365);
  return <div>
    <div className="weeknav">
      <button type="button" className="icon-btn" aria-label="Mois précédent" disabled={month <= today.slice(0, 7)} onClick={() => shift(-1)}><ChevronLeft {...icon} /></button>
      <span className="m" aria-live="polite">{monthYear(first)}</span>
      <button type="button" className="icon-btn" aria-label="Mois suivant" disabled={month >= max.slice(0, 7)} onClick={() => shift(1)}><ChevronRight {...icon} /></button>
    </div>
    <div className="cal" role="grid" aria-label={monthYear(first)}>
      {weekdays.map(w => <div key={w} className="wd" aria-hidden>{w}</div>)}
      {Array.from({ length: offset }, (_, i) => <div key={`b${i}`} />)}
      {Array.from({ length: days }, (_, i) => {
        const d = `${month}-${String(i + 1).padStart(2, "0")}`;
        const closed = closedDays.includes(weekday(d));
        return <button key={d} type="button" className={d === today ? "today" : undefined} aria-pressed={d === value} disabled={d < today || d > max}
          aria-label={`${dayLong(d)}${closed ? ", sur rendez-vous" : ""}`} onClick={() => onChange(d)}>{i + 1}</button>;
      })}
    </div>
  </div>;
}

const weekdayNames = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
/** Jours « sur rendez-vous » : issus des règles publiées (aucune mention si aucun jour ne l'est). */
export function DatePicker({ value, onPick, onClose, appointmentDays = [] }: { value: string | null; onPick: (d: string) => void; onClose: () => void; appointmentDays?: number[] }) {
  const days = Array.from(new Set(appointmentDays)).sort().map(d => weekdayNames[d]);
  return <Modal title="Quelle date ?" onClose={onClose}>
    <Calendar value={value} onChange={d => { onPick(d); onClose(); }} closedDays={appointmentDays} />
    {days.length > 0 && <p className="help" style={{ marginTop: 12 }}>{days.length === 1 ? `Le ${days[0]} est` : `Les ${days.join(", ")} sont`} sur rendez-vous : la demande est possible, l’équipe vous recontacte.</p>}
  </Modal>;
}

export function SpacePicker({ spaces, value, onPick, onClose }: { spaces: Space[]; value: number | null; onPick: (id: number | null) => void; onClose: () => void }) {
  return <Modal title="Quel espace ?" onClose={onClose}>
    <div role="radiogroup" aria-label="Espace" className="options" style={{ marginTop: 0 }}>
      {[{ id: null as number | null, name: "Tous les espaces", meta: "Afficher tous les espaces disponibles" }, ...spaces.map(s => ({ id: s.id as number | null, name: s.name, meta: `${s.surface} m² · ${s.uses.slice(0, 2).join(", ")}` }))].map(o =>
        <label key={String(o.id)} className="option">
          <input type="radio" name="space" checked={value === o.id} onChange={() => { onPick(o.id); onClose(); }} />
          <span className="name">{o.name}<br /><span className="small muted" style={{ fontWeight: 400 }}>{o.meta}</span></span>
        </label>)}
    </div>
  </Modal>;
}

/** Formats réellement publiés (règles des espaces) ; « à l'heure » : durée choisie dans les bornes et le pas configurés. */
export function formatChoices(spaces: Space[]) {
  const map = new Map<string, { formula: Search["formula"]; min: number; max: number; step: number | null }>();
  for (const s of spaces) for (const f of s.formats) if (!map.has(f.formula)) map.set(f.formula, { formula: f.formula, min: f.min, max: f.max, step: f.step });
  return ["half_day", "full_day", "hour"].flatMap(k => map.has(k) ? [map.get(k)!] : []);
}
export function hourDurations(f: { min: number; max: number; step: number | null }) {
  const out: number[] = [];
  for (let m = f.min; m <= f.max && out.length < 24; m += f.step ?? 30) out.push(m);
  return out;
}
export function DurationPicker({ spaces, value, onPick, onClose }: { spaces: Space[]; value: Pick<Search, "formula" | "minutes">; onPick: (v: Pick<Search, "formula" | "minutes">) => void; onClose: () => void }) {
  const choices = formatChoices(spaces);
  const hour = choices.find(c => c.formula === "hour");
  return <Modal title="Quelle durée ?" onClose={onClose}>
    <div role="radiogroup" aria-label="Format" className="options" style={{ marginTop: 0 }}>
      {choices.filter(c => c.formula !== "hour").map(c =>
        <label key={c.formula} className="option"><input type="radio" name="formula" checked={value.formula === c.formula} onChange={() => { onPick({ formula: c.formula, minutes: c.min }); onClose(); }} />
          <span className="name">{formulaNames[c.formula!]} ({durationLabel(c.min)})</span></label>)}
    </div>
    {hour && <div style={{ marginTop: 18 }}>
      <p className="label" style={{ fontWeight: 600, margin: "0 0 8px" }}>À l’heure</p>
      <div className="chips">{hourDurations(hour).map(m =>
        <button key={m} type="button" className="chip" aria-pressed={value.formula === "hour" && value.minutes === m} onClick={() => { onPick({ formula: "hour", minutes: m }); onClose(); }}>{durationLabel(m)}</button>)}</div>
      <p className="help" style={{ marginTop: 10 }}>À l’heure, le tarif est confirmé par l’équipe (aucune offre horaire publiée) ou réglé avec un forfait d’heures.</p>
    </div>}
  </Modal>;
}

export const searchSummary = {
  date: (s: Search) => s.date ? dayLong(s.date) : null,
  duration: (s: Search) => s.formula ? `${formulaNames[s.formula]}${s.minutes ? ` · ${durationLabel(s.minutes)}` : ""}` : null,
};
