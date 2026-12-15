import { useEffect, useMemo, useState } from "react";
import { priceLabels } from "@shared/tarif";
import { Link, useLocation, useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { endpoints, type Space } from "../api";
import { addDays, addMinutes, dayLong, dayNumber, dayShort, durationLabel, euro, formulaNames, hmToLabel, monthYear, saveDraft, todayParis, useSearch, uuid, weekday } from "../lib";
import { DatePicker, hourDurations } from "../pickers";
import { BackButton, Equipment, ErrorBox, FavoriteButton, icon, Notice, photo, Shell, Skeleton } from "../ui";
import { useCatalog } from "./home";
import { usePaymentConfig } from "./payment";
import { requestPaymentText } from "@shared/payment-text";

const dayNames = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
function openingText(space: Space) {
  const byHours = new Map<string, number[]>();
  for (const o of space.openings) byHours.set(`${o.start}–${o.end}`, [...(byHours.get(`${o.start}–${o.end}`) ?? []), o.day]);
  const parts = Array.from(byHours, ([hours, days]) => `${days.length === 6 && !days.includes(0) ? "du lundi au samedi" : days.map(d => dayNames[d]).join(", ")} de ${hours.replace(/:00/g, " h").replace("–", " à ")}`);
  if (space.appointmentDays.length) parts.push(`${space.appointmentDays.map(d => dayNames[d]).join(", ")} sur rendez-vous`);
  return parts.join(" ; ");
}

function BookingPanel({ space }: { space: Space }) {
  const { search, setSearch } = useSearch();
  const [, navigate] = useLocation();
  const today = todayParis();
  const formats = useMemo(() => ["half_day", "full_day", "hour"].flatMap(k => space.formats.filter(f => f.formula === k)), [space]);
  const date = search.date && search.date >= today ? search.date : today;
  const format = formats.find(f => f.formula === search.formula) ?? formats[0];
  const minutes = format?.formula === "hour" ? (search.minutes && search.minutes >= format.min && search.minutes <= format.max ? search.minutes : format.min) : format?.min;
  const [start, setStart] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const payments = usePaymentConfig();
  const monday = addDays(date, -((weekday(date) + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const slots = useQuery({
    queryKey: ["availability", date, format?.formula, minutes, space.id],
    queryFn: () => endpoints.availability({ date, formula: format!.formula, minutes: format!.formula === "hour" ? minutes : undefined, space: space.id }),
    enabled: Boolean(format), staleTime: 30_000,
  });
  const result = slots.data?.results[0];
  useEffect(() => { setStart(s => s && result?.starts.includes(s) ? s : null); }, [result]);
  if (!formats.length) return <Notice tone="neutral">Les formats de cet espace sont en cours de configuration : contactez l’équipe pour une demande.</Notice>;
  const pick = (d: string) => setSearch({ date: d });
  const submit = () => {
    if (!start || !format || !minutes) return;
    saveDraft({ spaceId: space.id, date, start, minutes, formula: format.formula, key: uuid() });
    navigate("/demande");
  };
  return <section aria-labelledby="creneau">
    <h2 id="creneau" style={{ fontSize: "1.1rem", fontWeight: 700, marginTop: 20 }}>Choisissez votre créneau</h2>
    <div className="weeknav">
      <button type="button" className="icon-btn" aria-label="Semaine précédente" disabled={monday <= today} onClick={() => pick(addDays(monday, -7) < today ? today : addDays(monday, -7))}><ChevronLeft {...icon} /></button>
      <button type="button" className="btn-text m" onClick={() => setPicker(true)} aria-haspopup="dialog"><CalendarDays size={18} aria-hidden /> {monthYear(date)}</button>
      <button type="button" className="icon-btn" aria-label="Semaine suivante" onClick={() => pick(addDays(monday, 7))}><ChevronRight {...icon} /></button>
    </div>
    <div className="week" role="group" aria-label={`Semaine du ${dayLong(monday)}`}>
      {week.map(d => <button key={d} type="button" className="day" aria-pressed={d === date} disabled={d < today} onClick={() => pick(d)} aria-label={dayLong(d)}>
        <span className="dn">{dayShort(d)}</span><span className="dd">{dayNumber(d)}</span></button>)}
    </div>
    <div className="options" role="radiogroup" aria-label="Format de location">
      {formats.map(f => <label key={f.formula} className="option">
        <input type="radio" name={`format-${space.id}`} checked={format?.formula === f.formula} onChange={() => setSearch({ formula: f.formula, minutes: f.formula === "hour" ? search.minutes ?? f.min : f.min })} />
        <span className="name">{formulaNames[f.formula]}{f.min === f.max ? ` (${durationLabel(f.min)})` : ""}</span>
        <span className="p">{f.price != null ? <>{priceLabels(f, Boolean(space.seats)).amount}{f.formula === "hour" ? ` ${priceLabels(f, Boolean(space.seats)).unit}` : ""}</> : <span className="small muted">Tarif à confirmer</span>}</span>
      </label>)}
    </div>
    {format?.formula === "hour" && <div style={{ marginTop: 14 }}>
      <p style={{ fontWeight: 600, margin: "0 0 8px" }} id="duree">Durée</p>
      <div className="chips" role="group" aria-labelledby="duree">{hourDurations(format).map(m =>
        <button key={m} type="button" className="chip" aria-pressed={minutes === m} onClick={() => setSearch({ formula: "hour", minutes: m })}>{durationLabel(m)}</button>)}</div>
      {format.price == null && <p className="help" style={{ marginTop: 8 }}>Aucun tarif horaire n’est publié : l’équipe confirme le montant, ou la réservation est réglée avec votre forfait d’heures.</p>}
    </div>}
    <div style={{ marginTop: 18 }} aria-live="polite">
      <p style={{ fontWeight: 600, margin: "0 0 8px" }} id="debut">Heure de début · {dayLong(date)}</p>
      {slots.isLoading ? <Skeleton height={96} /> : slots.error ? <ErrorBox error={slots.error} retry={() => slots.refetch()} />
        : result?.status === "open" ? <div className="chips" role="group" aria-labelledby="debut">{result.starts.map(s =>
          <button key={s} type="button" className="chip" aria-pressed={start === s} onClick={() => setStart(s)}>{hmToLabel(s)}</button>)}</div>
        : <Notice tone="neutral">{result?.status === "appointment" ? "Ce jour est sur rendez-vous. Contactez l’équipe pour convenir d’un horaire."
          : result?.status === "closed" ? "Fermé ce jour-là. Choisissez une autre date."
          : result?.status === "incomplete" ? "Disponibilités à confirmer par l’équipe pour cet espace."
          : "Aucun créneau libre ce jour-là pour cette durée. Essayez une autre date."}</Notice>}
    </div>
    <div className={`cta-bar${start ? " sticky" : ""}`}>
      {start && minutes && <p className="notice neutral" style={{ margin: "0 0 10px" }} aria-live="polite">
        Créneau choisi : {dayLong(date)}, de {hmToLabel(start)} à {hmToLabel(addMinutes(start, minutes))}{result?.price ? ` · ${euro(result.price)} TTC` : ""}{space.seats ? " (1 poste)" : ""}
      </p>}
      <button type="button" className="btn btn-primary btn-block" disabled={!start} onClick={submit}>{start ? "Demander ce créneau" : "Choisissez une heure de début"}</button>
      <p className="help" style={{ textAlign: "center", marginTop: 6 }}>{requestPaymentText(payments.data?.settlement?.rental).short}</p>
    </div>
    {picker && <DatePicker value={date} onPick={pick} onClose={() => setPicker(false)} appointmentDays={space.appointmentDays} />}
  </section>;
}

function Details({ space }: { space: Space }) {
  return <section className="stack" style={{ marginTop: 20 }}>
    <p style={{ whiteSpace: "pre-line" }}>{space.description}</p>
    {space.uses.length > 0 && <div><h2 style={{ fontSize: "1.05rem", fontWeight: 700 }}>Usages</h2><p className="muted" style={{ margin: "4px 0 0" }}>{space.uses.join(" · ")}</p></div>}
    {space.equipment.length > 0 && <div><h2 style={{ fontSize: "1.05rem", fontWeight: 700 }}>Équipements</h2>
      <ul style={{ margin: "6px 0 0", paddingLeft: 20 }}>{space.equipment.map(e => <li key={e}>{e}</li>)}</ul></div>}
    {space.openings.length > 0 && <div><h2 style={{ fontSize: "1.05rem", fontWeight: 700 }}>Horaires</h2><p className="muted" style={{ margin: "4px 0 0" }}>{openingText(space)}.</p></div>}
    <div><h2 style={{ fontSize: "1.05rem", fontWeight: 700 }}>Tarifs</h2>
      <div className="summary" style={{ marginTop: 8 }}><dl>
        {space.formats.map(f => { const l = priceLabels(f, Boolean(space.seats)); return <div className="line" key={f.formula} data-testid={`price-${f.formula}`}><dt>{formulaNames[f.formula]}{f.min === f.max ? ` (${durationLabel(f.min)})` : ""}</dt>
          <dd>{f.price != null ? <>{l.amount}{f.formula === "hour" ? ` ${l.unit}` : ""}{l.ttcHint && <span className="small muted" style={{ display: "block" }}>{l.ttcHint}</span>}</> : "À confirmer"}</dd></div>; })}
        {space.forfaits.map(f => <div className="line" key={f.hours}><dt>Pack {f.hours} h</dt><dd>{euro(f.price)} TTC</dd></div>)}
      </dl></div>
      {space.seats && <p className="help" style={{ marginTop: 8 }} data-testid="per-seat">Tarif horaire d’un <strong>poste individuel</strong>, et non de la privatisation de toute la salle.{space.seats.booking ? ` ${space.seats.count} postes : choisissez le nombre de postes lors de la demande.` : " La réservation de plusieurs postes simultanés n’est pas encore ouverte : l’équipe confirme les conditions."}</p>}
      <p className="help" style={{ marginTop: 8 }}>{space.formats.some(f => f.taxes === "HT") ? "Tarif horaire hors taxes (TVA en sus, montant TTC indiqué) ; demi-journées, journées et packs TTC" : "Montants TTC"}, sans supplément le week-end.{space.forfaits.length > 0 ? " Packs d’heures : achat en ligne dans l’onglet Forfaits (validité indiquée avant le paiement), heures utilisables dans cet espace." : ""}</p>
    </div>
    <Link href="/compte/assistance" className="btn btn-ghost btn-block">Une question ? Contacter l’équipe</Link>
  </section>;
}

export function SpaceScreen() {
  const { slug } = useParams<{ slug: string }>();
  const catalog = useCatalog();
  const [tab, setTab] = useState<"book" | "details">("book");
  const wide = useWide();
  const space = catalog.data?.find(s => s.slug === slug);
  if (catalog.isLoading) return <Shell><Skeleton height={300} /><div style={{ height: 16 }} /><Skeleton height={200} /></Shell>;
  if (catalog.error) return <Shell><ErrorBox error={catalog.error} retry={() => catalog.refetch()} /></Shell>;
  if (!space) return <Shell><div className="pagehead"><BackButton to="/espaces" /><h1 className="h1">Espace introuvable</h1></div>
    <Notice tone="neutral">Cet espace n’est plus proposé. <Link href="/espaces">Voir les espaces disponibles</Link></Notice></Shell>;
  const name = space.name.replace(/^Espace\s+/i, "");
  const head = <>
    <div className="hero">
      <img src={photo(space)} alt={space.imageAlt} />
      <div className="actions"><BackButton to="/espaces" onPhoto /><FavoriteButton space={space} className="icon-btn on-photo fav-detail" /></div>
    </div>
  </>;
  const intro = <>
    <h1 className="title-space">{name}</h1>
    <p className="muted" style={{ margin: "4px 0 0", fontSize: "1.05rem" }}>{space.surface} m² · {space.uses.slice(0, 2).join(", ") || "Soins et bien-être"}</p>
    <Equipment items={space.equipment} />
  </>;
  if (wide) return <Shell>
    <div className="space-grid">
      <div>{head}<div className="sheet">{intro}<Details space={space} /></div></div>
      <aside className="booking" aria-label="Réserver cet espace"><BookingPanel space={space} /></aside>
    </div>
  </Shell>;
  return <Shell flush>
    {head}
    <div className="sheet">
      {intro}
      <div className="tabs" role="tablist" aria-label="Fiche de l’espace">
        <button type="button" role="tab" id="tab-book" className="tab" aria-selected={tab === "book"} aria-controls="panel-book" onClick={() => setTab("book")}>Réserver</button>
        <button type="button" role="tab" id="tab-details" className="tab" aria-selected={tab === "details"} aria-controls="panel-details" onClick={() => setTab("details")}>Détails</button>
      </div>
      <div role="tabpanel" id="panel-book" aria-labelledby="tab-book" hidden={tab !== "book"}><BookingPanel space={space} /></div>
      <div role="tabpanel" id="panel-details" aria-labelledby="tab-details" hidden={tab !== "details"}><Details space={space} /></div>
    </div>
  </Shell>;
}

function useWide() {
  const query = "(min-width: 1024px)";
  const [wide, setWide] = useState(() => typeof matchMedia !== "undefined" && matchMedia(query).matches);
  useEffect(() => { const m = matchMedia(query); const on = () => setWide(m.matches); m.addEventListener("change", on); return () => m.removeEventListener("change", on); }, []);
  return wide;
}
