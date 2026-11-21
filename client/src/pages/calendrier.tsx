import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, useSearch } from "wouter";
import { Button } from "@/components/ui/button";
import { enrollmentHref, monthKey, parisLocal, yyyyMm, type PublicSession } from "@shared/agenda";
import type { Training } from "@shared/schema";
import { Choice, ErrorText, Field, RequestShell } from "@/components/agenda/forms";
import { availabilityLabels, SessionCard } from "@/components/agenda/public-sessions";

import { useAudienceView } from "@/lib/audience";

export default function Calendrier() {
  const [, navigate] = useLocation();
  const query = new URLSearchParams(useSearch());
  const requested = query.get("mois");
  const month = monthKey.safeParse(requested).success ? requested! : yyyyMm();
  const training = query.get("formation") ?? "";
  const available = query.get("disponibilite") ?? "";
  const monthly = query.get("vue") === "mois";
  const update = (key: string, value: string) => {
    if (value) query.set(key, value); else query.delete(key);
    const next = query.toString();
    navigate(`/calendrier${next ? `?${next}` : ""}`);
  };
  const trainingList = useQuery<Training[]>({ queryKey: ["/api/trainings"] });
  const selected = trainingList.data?.find(t => t.slug === training);
  const api = new URLSearchParams({ month, ...(training ? { training } : {}), ...(available ? { availability: available } : {}) });
  const listing = useQuery<PublicSession[]>({ queryKey: [`/api/agenda/calendar?${api}`], staleTime: 0 });
  useAudienceView("view_calendar", listing.isSuccess ? "calendar" : undefined, { placement: "calendar" });
  const [year, monthNumber] = month.split("-").map(Number);
  const start = new Date(Date.UTC(year, monthNumber - 1, 1));
  const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const offset = (start.getUTCDay() + 6) % 7;
  const monthLabel = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(start);
  const rows = listing.data || [];
  const anchorFor = (s: PublicSession) => `session-${s.id}`;
  return <RequestShell heading="Calendrier des formations" paragraph="Consultez les sessions publiées. Une demande ne réserve pas une place tant que l’équipe n’a pas confirmé l’inscription.">
    <div className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-3">
      <Choice id="filter-calendar-training" label="Formation" value={training} change={v => update("formation", v)}
        items={(trainingList.data || []).map(t => [t.slug, t.title])} placeholder="Toutes" />
      <Field id="filter-calendar-month" label="Mois" type="month" value={month} change={v => { if (monthKey.safeParse(v).success) update("mois", v); }} />
      <Choice id="filter-calendar-open" label="Disponibilité" value={available} change={v => update("disponibilite", v)} items={Object.entries(availabilityLabels)} placeholder="Toutes" />
    </div>
    <div className="hidden flex-wrap gap-2 sm:flex">
      <Button size="sm" aria-pressed={!monthly} variant={monthly ? "outline" : "default"} onClick={() => update("vue", "")}>Vue liste</Button>
      <Button size="sm" aria-pressed={monthly} variant={monthly ? "default" : "outline"} onClick={() => update("vue", "mois")}>Vue mensuelle</Button>
    </div>
    <h2 className="font-serif text-xl font-bold capitalize">{monthLabel}</h2>
    {listing.isPending && <p role="status">Chargement…</p>}
    <ErrorText error={listing.error || trainingList.error} />
    {listing.data?.length === 0 && <section className="space-y-3 rounded-lg border p-5">
      <p>Les prochaines dates seront annoncées prochainement.</p>
      <Button size="sm" asChild><Link href={enrollmentHref(selected?.id)}>Être informé des prochaines dates</Link></Button>
    </section>}
    {monthly && <div className="hidden sm:block">
      <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold" aria-hidden>{["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map(d => <span key={d}>{d}</span>)}</div>
      <ol className="mt-2 grid grid-cols-7 gap-1" aria-label={`Sessions de ${monthLabel}`}>
        {Array.from({ length: offset }, (_, i) => <li key={`pad-${i}`} aria-hidden />)}
        {Array.from({ length: days }, (_, i) => {
          const day = i + 1;
          const iso = `${month}-${String(day).padStart(2, "0")}`;
          return <li key={iso} className="min-h-20 min-w-0 space-y-1 rounded border bg-card p-1 text-xs">
            <time dateTime={iso} className="font-semibold">{day}</time>
            {rows.filter(session => session.slots.some(slot => parisLocal(slot.start).slice(0, 10) <= iso && parisLocal(new Date(Date.parse(slot.end) - 1)).slice(0, 10) >= iso))
              .map(session => <a href={`#${anchorFor(session)}`} key={session.id} className="block break-words rounded bg-muted px-1 py-0.5 underline">{session.title}{session.availability === "cancelled" ? " (annulée)" : ""}</a>)}
          </li>;
        })}
      </ol>
    </div>}
    {rows.length > 0 && <ul className="space-y-3">{rows.map(session => <li key={session.id} id={anchorFor(session)} className="scroll-mt-28"><ul><SessionCard session={session} /></ul></li>)}</ul>}
  </RequestShell>;
}
