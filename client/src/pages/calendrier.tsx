import { OfferStrip } from "@/components/offer";
import { placeAlt, placeImage } from "@shared/images";
import { Banner } from "@/components/premium";
import { PageBreadcrumbs } from "@/lib/page-seo";
// Calendrier des formations : sessions publiées (source unique : agenda_sessions, mêmes disponibilités que l'inscription),
// filtres formation / mois (plusieurs) / disponibilité, mois côte à côte sur ordinateur, empilés sur mobile.
// Dates seules (aucun horaire affiché, décision du 13/12/2026) ; places calculées sur les inscriptions confirmées.
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, useSearch } from "wouter";
import { CalendarDays, Clock, MapPin, Users } from "lucide-react";
import { enrollmentHref, trainingGroupMax, type PublicSession } from "@shared/agenda";
import type { Training } from "@shared/schema";
import { ErrorText } from "@/components/agenda/forms";
import { useAudienceView } from "@/lib/audience";

const monthRe = /^20\d{2}-(0[1-9]|1[0-2])$/;
const monthName = (m: string) => new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-15T12:00:00Z`));
const dayText = (d: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", ...opts }).format(new Date(`${d}T12:00:00Z`));
const euros = (v: string) => `${Number(v).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} €`;
const availabilityFilters = { open: "Places disponibles", waitlist: "Complet", closed: "Inscriptions closes" } as const;

function period(s: PublicSession) {
  const first = s.firstDay ?? s.slots[0]?.start.slice(0, 10);
  const last = s.lastDay ?? first;
  if (!first) return "Dates à annoncer";
  if (first === last) return dayText(first, { weekday: "long", day: "numeric", month: "long" });
  const sameMonth = first.slice(0, 7) === last.slice(0, 7);
  return `Du ${dayText(first, { weekday: "long", day: "numeric", ...(sameMonth ? {} : { month: "long" }) })} au ${dayText(last, { weekday: "long", day: "numeric", month: "long" })}`;
}
/** Libellé de disponibilité : jamais de compteur artificiel ; capacité inconnue = « à confirmer ». */
function seatsText(s: PublicSession) {
  if (s.availability === "cancelled") return "Session annulée";
  if (s.availability === "closed") return "Inscriptions closes";
  if (s.availability === "waitlist") return "Complet";
  if (s.capacity == null) return "Disponibilité à confirmer";
  if (s.seats === 1) return "Dernière place disponible";
  return s.seats === s.capacity ? `${s.seats} places disponibles` : `${s.seats} places restantes`;
}

function SessionTile({ s }: { s: PublicSession }) {
  const open = s.availability === "open";
  return <li id={`session-${s.id}`} className="scroll-mt-28" data-testid={`calendar-session-${s.id}`}>
    <article className="flex h-full flex-col gap-3 rounded-2xl border border-mbl-line bg-white/80 p-5 shadow-[0_1px_0_rgba(90,70,50,0.04)]">
      <p className="flex items-center gap-2 text-sm font-medium text-mbl-brown"><CalendarDays className="h-4 w-4 shrink-0" aria-hidden />
        <time dateTime={s.firstDay} className="first-letter:uppercase">{period(s)}</time></p>
      <h3 className="font-serif text-xl leading-snug text-mbl-ink"><Link href={`/formations/${s.slug}`} className="hover:underline">{s.title}</Link></h3>
      <dl className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-mbl-body">
        {s.price && <div><dt className="sr-only">Tarif</dt><dd className="text-base font-semibold text-mbl-ink" data-testid="calendar-price">{s.priceFrom ? "À partir de " : ""}{euros(s.price)} <span className="text-xs font-normal text-mbl-body">TTC</span></dd></div>}
        {s.days ? <div className="flex items-center gap-1"><dt className="sr-only">Durée</dt><Clock className="h-3.5 w-3.5" aria-hidden /><dd>{s.days} jour{s.days > 1 ? "s" : ""}</dd></div> : null}
        <div className="flex items-center gap-1"><dt className="sr-only">Lieu</dt><MapPin className="h-3.5 w-3.5" aria-hidden /><dd>Vendeville</dd></div>
      </dl>
      <p className={`flex items-center gap-1.5 text-sm font-medium ${open ? "text-[#5f7345]" : "text-mbl-body"}`} data-testid="calendar-seats"><Users className="h-4 w-4" aria-hidden />{seatsText(s)}</p>
      <div className="mt-auto flex flex-wrap items-center gap-3 pt-1">
        {open ? <Link href={enrollmentHref(s.trainingId, s.id)} data-testid="calendar-enroll"
          className="inline-flex min-h-11 w-full items-center justify-center rounded-md bg-gradient-to-b from-[#b8945a] to-[#8f6d38] px-5 text-sm font-semibold text-white shadow-sm hover:from-[#a9864d] hover:to-[#7f602f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mbl-button sm:w-auto">
          Demander une inscription</Link>
          : <span aria-disabled="true" data-testid="calendar-enroll-disabled" className="inline-flex min-h-11 w-full cursor-not-allowed items-center justify-center rounded-md border border-mbl-beige px-5 text-sm text-[#a09080] sm:w-auto">Demander une inscription</span>}
        <Link href={`/formations/${s.slug}`} className="text-sm font-medium text-mbl-brown underline underline-offset-4">Voir la formation</Link>
      </div>
    </article>
  </li>;
}

export default function Calendrier() {
  const [, navigate] = useLocation();
  const query = new URLSearchParams(useSearch());
  const training = query.get("formation") ?? "";
  const available = query.get("disponibilite") ?? "";
  const requestedMonths = (query.get("mois") ?? "").split(",").filter(m => monthRe.test(m));
  const update = (key: string, value: string) => {
    if (value) query.set(key, value); else query.delete(key);
    query.delete("vue");
    const next = query.toString();
    navigate(`/calendrier${next ? `?${next}` : ""}`, { replace: true });
  };
  const trainingList = useQuery<Training[]>({ queryKey: ["/api/trainings"] });
  const listing = useQuery<PublicSession[]>({ queryKey: ["/api/agenda/calendar?upcoming=1"], staleTime: 0 });
  useAudienceView("view_calendar", listing.isSuccess ? "calendar" : undefined, { placement: "calendar" });
  const all = (listing.data ?? []).filter(s => s.availability !== "cancelled");
  const monthOf = (s: PublicSession) => (s.firstDay ?? s.slots[0].start).slice(0, 7);
  const availableMonths = Array.from(new Set(all.map(monthOf))).sort().slice(0, 12);
  // Sans sélection : les deux premiers mois qui ont des sessions publiées.
  const months = requestedMonths.length ? [...requestedMonths].sort() : availableMonths.slice(0, 2);
  const shown = all.filter(s => (!training || s.slug === training) && (!available || s.availability === available));
  const toggleMonth = (m: string) => {
    const next = months.includes(m) ? months.filter(x => x !== m) : [...months, m].sort();
    update("mois", next.join(","));
  };
  const chip = (active: boolean) => `min-h-10 rounded-md border px-4 text-sm capitalize transition ${active ? "border-mbl-button bg-mbl-button text-white" : "border-mbl-beige bg-white text-mbl-body hover:border-mbl-gold"}`;
  const selectClass = "block h-11 w-full rounded-md border border-mbl-beige bg-white px-3 text-sm text-mbl-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-mbl-gold";
  return <div className="bg-mbl-ivory">
    <Banner image={placeImage("signature")} alt={placeAlt("signature")} title="Calendrier des formations" above={<PageBreadcrumbs />}>
      <p className="mt-5 max-w-xl text-lg leading-relaxed text-mbl-body">Découvrez nos prochaines sessions de formation esthétique en petits groupes et choisissez les dates qui vous conviennent.</p>
    </Banner>
      <OfferStrip />
    <section className="mx-auto max-w-6xl space-y-5 px-5 pt-10 sm:px-8" aria-label="Filtres">
      <div className="grid gap-4 rounded-2xl border border-mbl-line bg-white/70 p-5 md:grid-cols-2">
        <div className="space-y-1.5"><label htmlFor="filter-calendar-training" className="text-sm font-medium text-mbl-body">Formation</label>
          <select id="filter-calendar-training" className={selectClass} value={training} onChange={e => update("formation", e.target.value)}>
            <option value="">Toutes les formations</option>{(trainingList.data ?? []).filter(t => t.isActive).map(t => <option key={t.slug} value={t.slug}>{t.title}</option>)}</select></div>
        <div className="space-y-1.5"><label htmlFor="filter-calendar-open" className="text-sm font-medium text-mbl-body">Disponibilité</label>
          <select id="filter-calendar-open" className={selectClass} value={available} onChange={e => update("disponibilite", e.target.value)}>
            <option value="">Toutes les sessions</option>{Object.entries(availabilityFilters).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <fieldset className="md:col-span-2"><legend className="mb-1.5 text-sm font-medium text-mbl-body">Mois (plusieurs choix possibles)</legend>
          <div className="flex flex-wrap gap-2" data-testid="calendar-months">{availableMonths.map(m => <button key={m} type="button" aria-pressed={months.includes(m)} className={chip(months.includes(m))} onClick={() => toggleMonth(m)}>{monthName(m)}</button>)}
            {!availableMonths.length && listing.isSuccess && <span className="text-sm text-mbl-body">Aucune session publiée pour le moment.</span>}</div></fieldset>
      </div>
      <div className="flex flex-col gap-1 rounded-2xl bg-mbl-brown px-6 py-5 text-mbl-ivory sm:flex-row sm:items-center sm:justify-between" data-testid="calendar-capacity">
        <p className="font-serif text-xl">{trainingGroupMax} places maximum par session</p>
        <p className="text-sm text-mbl-sand">Des formations en petits groupes pour favoriser un accompagnement personnalisé.</p>
      </div>
    </section>
    <section className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
      {listing.isPending && <p role="status">Chargement des sessions…</p>}
      <ErrorText error={listing.error || trainingList.error} />
      <div className={`grid gap-8 ${months.length > 1 ? "lg:grid-cols-2" : ""}`} data-testid="calendar-month-grid">
        {months.map(m => {
          const rows = shown.filter(s => monthOf(s) === m);
          return <section key={m} aria-labelledby={`month-${m}`} className="space-y-4" data-testid={`calendar-month-${m}`}>
            <h2 id={`month-${m}`} className="border-b border-mbl-line pb-2 font-serif text-2xl capitalize text-mbl-ink">{monthName(m)}
              <span className="ml-2 align-middle text-sm font-normal normal-case text-mbl-body">{rows.length} session{rows.length > 1 ? "s" : ""}</span></h2>
            {rows.length === 0 ? <p className="text-sm text-mbl-body">Aucune session ne correspond à ces filtres ce mois-ci.</p>
              : <ul className={`grid gap-4 ${months.length === 1 ? "md:grid-cols-2" : ""}`}>{rows.map(s => <SessionTile key={s.id} s={s} />)}</ul>}
          </section>;
        })}
      </div>
      {listing.isSuccess && !all.length && <div className="mt-6 space-y-3 rounded-2xl border border-mbl-line bg-white/70 p-6">
        <p>Les prochaines dates seront annoncées prochainement.</p>
        <Link href={enrollmentHref()} className="inline-flex min-h-11 items-center rounded-md border border-mbl-gold px-5 text-sm font-semibold text-mbl-button">Être informé des prochaines dates</Link>
      </div>}
      <p className="mt-10 max-w-3xl text-sm text-mbl-body">Une demande d’inscription ne réserve pas de place : l’équipe la confirme selon les places disponibles. Tarifs TTC par session, toutes journées comprises. Lieu : Maison Beaux Lieux, 21 bis rue de Faches, 59175 Vendeville.</p>
    </section>
  </div>;
}
