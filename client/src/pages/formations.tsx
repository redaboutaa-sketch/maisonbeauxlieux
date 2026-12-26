import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { ONLINE_PAYMENTS_ENABLED, bookingHref, bookingLabel } from "@shared/payment-policy";
import { enrollmentHref } from "@shared/agenda";
import { UpcomingSessions } from "@/components/agenda/public-sessions";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowRight, Clock, Info, CalendarDays } from "lucide-react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import type { Training, TrainingSession } from "@shared/schema";
import type { PublicSession } from "@shared/agenda";
import { questionHref } from "@shared/support";
import { isTrainingCategory, trainingCategories, trainingCategory, type TrainingCategory } from "@shared/training-categories";
import { useLocation, useSearch } from "wouter";
import { PageFaq } from "@/lib/page-seo";
import { OptimizedImage } from "@/components/optimized-image";
import { TrainingPrice } from "@/components/training-price";

/** Statut public d'une session : calculé sur les inscriptions confirmées (places servies par l'agenda). */
function seatStatus(s: PublicSession) {
  if (s.availability === "closed") return { label: "Inscriptions clôturées", tone: "bg-stone-100 text-stone-700" };
  if (s.availability === "waitlist" || s.seats <= 0) return { label: "Complet", tone: "bg-red-50 text-red-700" };
  if (s.capacity && s.seats <= 2) return { label: `Dernières places (${s.seats})`, tone: "bg-amber-50 text-amber-800" };
  return { label: `${s.seats} place${s.seats > 1 ? "s" : ""} disponible${s.seats > 1 ? "s" : ""}`, tone: "bg-emerald-50 text-emerald-800" };
}
const dayLabel = (s: PublicSession) => {
  const first = s.firstDay ?? s.slots[0]?.start.slice(0, 10); const last = s.lastDay ?? s.slots[s.slots.length - 1]?.start.slice(0, 10);
  const f = (d: string) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
  return !first ? "" : first === last ? f(first) : `du ${f(first)} au ${f(last)}`;
};

function TrainingCard({ training, next }: { training: Training; next?: PublicSession }) {
  const category = trainingCategory(training.slug);
  const status = next ? seatStatus(next) : null;
  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-mbl-line bg-white/90 p-6 shadow-sm shadow-stone-900/5 transition-colors hover:border-mbl-gold/60" data-testid={`card-training-${training.id}`}>
      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[.16em] text-mbl-gold-dark">
        {category && <span>{trainingCategories[category]}</span>}
        {training.duration && training.duration !== "À définir" && <span className="inline-flex items-center gap-1 text-mbl-muted"><Clock className="h-3 w-3" aria-hidden />{training.duration}</span>}
      </div>
      <h2 className="mt-3 font-serif text-xl leading-snug text-mbl-ink" data-testid={`text-training-title-${training.id}`}>{training.title}</h2>
      <p className="mt-2 text-sm text-mbl-muted"><span className="font-medium text-mbl-body">Public et prérequis :</span> {training.audience}</p>
      <p className="mt-3 line-clamp-3 flex-1 text-sm leading-relaxed text-mbl-body">{training.description}</p>
      <dl className="mt-5 grid gap-2 rounded-xl bg-mbl-ivory p-4 text-sm">
        <div className="flex items-baseline justify-between gap-3"><dt className="text-mbl-muted">Tarif</dt><dd className="font-semibold text-mbl-ink" data-testid={`text-training-price-fp-${training.id}`}><TrainingPrice training={training} /></dd></div>
        <div className="flex items-baseline justify-between gap-3"><dt className="text-mbl-muted">Prochaine session</dt><dd className="text-right font-medium text-mbl-ink" data-testid={`text-training-next-${training.id}`}>{next ? dayLabel(next) : "Dates à venir"}</dd></div>
        {status && <div className="flex justify-end"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${status.tone}`}>{status.label}</span></div>}
      </dl>
      <div className="mt-5 grid gap-2 sm:grid-cols-2">
        <Link href={`/formations/${training.slug}`} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-mbl-gold px-4 text-sm font-semibold text-mbl-gold-dark hover:bg-mbl-cream" data-testid={`button-training-detail-${training.id}`}>Voir le programme</Link>
        <Link href={enrollmentHref(training.id, next?.id)} className="inline-flex min-h-11 items-center justify-center gap-1 rounded-lg bg-mbl-gold px-4 text-sm font-semibold text-white hover:bg-mbl-gold-dark" data-testid={`button-training-reserve-${training.id}`}>M’inscrire à la formation</Link>
      </div>
      <Link href={questionHref({ training: training.slug, category: "financement" })} className="mt-3 text-center text-xs font-medium text-mbl-gold-dark underline">Étudier mon financement</Link>
    </article>
  );
}

export default function Formations() {
  const { data: trainings, isLoading } = useQuery<Training[]>({
    queryKey: ["/api/trainings"],
  });
  const calendar = useQuery<PublicSession[]>({ queryKey: ["/api/agenda/calendar?upcoming=1"] });
  const search = new URLSearchParams(useSearch());
  const [, navigate] = useLocation();
  const requested = search.get("categorie");
  const category: TrainingCategory | "autres" | null = isTrainingCategory(requested) ? requested : requested === "autres" ? "autres" : null;
  const nextOf = (id: number) => (calendar.data ?? []).filter(s => s.trainingId === id && s.availability !== "cancelled")
    .sort((a, b) => (a.slots[0]?.start ?? "").localeCompare(b.slots[0]?.start ?? ""))[0];
  const active = (trainings ?? []).filter(t => t.isActive);
  const present = (Object.keys(trainingCategories) as TrainingCategory[]).filter(k => active.some(t => trainingCategory(t.slug) === k));
  const others = active.some(t => !trainingCategory(t.slug));
  const shown = active.filter(t => !category || (category === "autres" ? !trainingCategory(t.slug) : trainingCategory(t.slug) === category));
  const pick = (value: string | null) => navigate(value ? `/formations?categorie=${value}` : "/formations", { replace: true });
  const chip = (on: boolean) => `inline-flex min-h-10 items-center rounded-full border px-4 text-sm font-medium transition-colors ${on ? "border-mbl-gold bg-mbl-gold text-white" : "border-mbl-line bg-white text-mbl-body hover:border-mbl-gold"}`;
  const { data: sessions } = useQuery<TrainingSession[]>({
    queryKey: ["/api/training-sessions"],
    enabled: ONLINE_PAYMENTS_ENABLED,
  });

  const upcomingSessions = sessions
    ? [...sessions]
        .filter(s => s.status === "open" && new Date(s.startDate).getTime() >= Date.now() && trainings?.some(t => t.id === s.trainingId))
        .sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime())
    : [];

  function getTrainingTitle(id: number) {
    return trainings?.find(t => t.id === id)?.title ?? "—";
  }
  function getTrainingDuration(id: number) {
    const duration = trainings?.find(t => t.id === id)?.duration;
    return duration && duration !== "À définir" ? duration : "";
  }

  return (
    <div>
      <section className="bg-mbl-ivory px-5 pb-10 pt-28 sm:px-8 sm:pt-32">
        <div className="mx-auto max-w-7xl">
          <p className="text-[11px] font-semibold uppercase tracking-[.22em] text-mbl-gold-dark">Maison Beaux Lieux · Vendeville, près de Lille</p>
          <h1 className="mt-4 max-w-3xl font-serif text-4xl leading-tight text-mbl-ink sm:text-5xl" data-testid="text-formations-title">Formations esthétiques près de Lille</h1>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-mbl-body">À Vendeville, découvrez les programmes, publics, durées, tarifs et prochaines sessions de nos formations professionnelles en esthétique, en petits groupes de 6 personnes maximum.</p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link href="/calendrier" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-mbl-gold px-6 text-sm font-semibold text-white hover:bg-mbl-gold-dark"><CalendarDays className="h-4 w-4" aria-hidden /> Calendrier des formations</Link>
            <Link href={questionHref({ category: "financement" })} className="inline-flex min-h-12 items-center justify-center rounded-lg border border-mbl-gold px-6 text-sm font-semibold text-mbl-gold-dark hover:bg-mbl-cream">Étudier mon financement</Link>
          </div>
        </div>
      </section>
      <section className="py-12 bg-[#f9f6f2] border-b border-[#ece8e2]">
        <div className="mx-auto max-w-5xl px-6">
          <div className="flex flex-col sm:flex-row gap-6 sm:gap-12 items-start sm:items-center">
            <div className="flex items-start gap-4">
              <div className="shrink-0 flex h-10 w-10 items-center justify-center bg-white border border-[#ece8e2]">
                <span className="font-serif text-primary font-bold text-sm">FP</span>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-[#2c2c2c]">Fonds propres</p>
                <p className="mt-1 text-xs text-[#888] leading-relaxed max-w-xs">
                  Tarif pour un financement personnel ou par votre structure.
                </p>
              </div>
            </div>
            <div className="hidden sm:block w-px h-10 bg-[#ddd]" />
            <div className="flex items-start gap-4">
              <div className="shrink-0 flex h-10 w-10 items-center justify-center bg-primary/5 border border-primary/20">
                <span className="font-serif text-primary font-bold text-[9px] text-center leading-tight">DEVIS</span>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-primary">Projet de financement</p>
                <p className="mt-1 text-xs text-[#888] leading-relaxed max-w-xs">
                  Demandez un devis et une confirmation de l’éligibilité de la formation au dispositif envisagé.
                </p>
              </div>
            </div>
            <div className="hidden sm:block w-px h-10 bg-[#ddd]" />
            <div className="flex items-start gap-3">
              <Info className="h-4 w-4 text-[#bbb] mt-0.5 shrink-0" />
              <p className="text-xs text-[#aaa] leading-relaxed max-w-xs">
                Un financement n’est pas automatique. Contactez-nous avant votre inscription pour examiner votre situation.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-mbl-ivory pb-20 pt-4">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="mb-10" role="group" aria-label="Filtrer par catégorie" data-testid="training-filters">
            <p className="mb-3 text-sm text-mbl-muted">{isLoading ? "" : `${shown.length} formation${shown.length > 1 ? "s" : ""}${category ? ` · ${category === "autres" ? "Autres formations" : trainingCategories[category]}` : " disponibles"}`}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={chip(!category)} aria-pressed={!category} onClick={() => pick(null)}>Toutes</button>
              {present.map(k => <button key={k} type="button" className={chip(category === k)} aria-pressed={category === k} onClick={() => pick(k)} data-testid={`filter-${k}`}>{trainingCategories[k]}</button>)}
              {others && <button type="button" className={chip(category === "autres")} aria-pressed={category === "autres"} onClick={() => pick("autres")}>Autres formations</button>}
            </div>
          </div>

          {isLoading ? (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="border border-[#ece8e2] p-7 space-y-4">
                  <Skeleton className="h-6 w-3/4" />
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-12 w-full" />
                  <div className="grid grid-cols-2 gap-3">
                    <Skeleton className="h-16" />
                    <Skeleton className="h-16" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3" data-testid="grid-trainings">
              {shown.map((training) => (
                <TrainingCard key={training.id} training={training} next={nextOf(training.id)} />
              ))}
            </div>
          )}
        </div>
      </section>

      <div className="mx-auto max-w-5xl px-6 py-12"><UpcomingSessions /></div>
      {ONLINE_PAYMENTS_ENABLED && upcomingSessions.length > 0 && (
        <section className="py-20 bg-[#f9f6f2]" data-testid="section-calendar">
          <div className="mx-auto max-w-5xl px-6 sm:px-8">
            <div className="text-center mb-12">
              <div className="inline-flex items-center gap-3 mb-3">
                <CalendarDays className="h-5 w-5 text-primary" />
                <h2 className="font-serif text-sm font-medium uppercase tracking-[0.3em] text-primary">
                  Calendrier des sessions
                </h2>
              </div>
              <div className="mx-auto mt-3 h-px w-16 bg-primary" />
              <p className="mt-5 text-sm text-[#888] max-w-xl mx-auto">
                Retrouvez ci-dessous toutes les sessions de formation à venir. Inscrivez-vous dès maintenant pour réserver votre place.
              </p>
            </div>

            {/* Mobile cards */}
            <div className="sm:hidden space-y-3" data-testid="table-calendar">
              {upcomingSessions.map((session) => {
                const seats = session.remainingSeats;
                const seatClass = seats > 3
                  ? "bg-green-50 text-green-700 border border-green-200"
                  : seats > 0
                  ? "bg-amber-50 text-amber-700 border border-amber-200"
                  : "bg-red-50 text-red-700 border border-red-200";
                return (
                  <div
                    key={session.id}
                    className="border border-[#ece8e2] bg-white p-4 space-y-2"
                    data-testid={`row-session-${session.id}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="font-semibold text-sm text-[#2c2c2c] uppercase tracking-wide leading-snug">
                        {getTrainingTitle(session.trainingId)}
                      </span>
                      <span className={`shrink-0 inline-block px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide ${seatClass}`}>
                        {seats > 0 ? `${seats} places` : "Complet"}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-[#666]">
                      {getTrainingDuration(session.trainingId) && (
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {getTrainingDuration(session.trainingId)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-sm font-medium text-[#2c2c2c]">
                      <CalendarDays className="h-3.5 w-3.5 text-primary shrink-0" />
                      <span>{format(new Date(session.startDate), "dd/MM/yyyy", { locale: fr })}</span>
                      <span className="text-[#aaa]">→</span>
                      <span>{format(new Date(session.endDate), "dd/MM/yyyy", { locale: fr })}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden sm:block overflow-hidden border border-[#ece8e2] bg-white">
              <table className="w-full" data-testid="table-calendar-desktop">
                <thead>
                  <tr className="bg-[#2c2c2c] text-white">
                    <th className="py-4 px-5 text-left text-[10px] font-semibold uppercase tracking-[0.2em]">Intitulé formation</th>
                    <th className="py-4 px-5 text-center text-[10px] font-semibold uppercase tracking-[0.2em]">Durée</th>
                    <th className="py-4 px-5 text-center text-[10px] font-semibold uppercase tracking-[0.2em]">Date de début</th>
                    <th className="py-4 px-5 text-center text-[10px] font-semibold uppercase tracking-[0.2em]">Date de fin</th>
                    <th className="py-4 px-5 text-center text-[10px] font-semibold uppercase tracking-[0.2em]">Places</th>
                  </tr>
                </thead>
                <tbody>
                  {upcomingSessions.map((session, i) => (
                    <tr
                      key={session.id}
                      className={`border-b border-[#ece8e2] last:border-0 ${i % 2 === 0 ? "bg-white" : "bg-[#faf8f5]"}`}
                      data-testid={`row-session-${session.id}-desktop`}
                    >
                      <td className="py-4 px-5">
                        <span className="font-semibold text-sm text-[#2c2c2c] uppercase tracking-wide">
                          {getTrainingTitle(session.trainingId)}
                        </span>
                      </td>
                      <td className="py-4 px-5 text-center text-sm text-[#666]">
                        {getTrainingDuration(session.trainingId)}
                      </td>
                      <td className="py-4 px-5 text-center text-sm font-medium text-[#2c2c2c]">
                        {format(new Date(session.startDate), "dd/MM/yyyy", { locale: fr })}
                      </td>
                      <td className="py-4 px-5 text-center text-sm font-medium text-[#2c2c2c]">
                        {format(new Date(session.endDate), "dd/MM/yyyy", { locale: fr })}
                      </td>
                      <td className="py-4 px-5 text-center">
                        <span className={`inline-block px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide ${
                          session.remainingSeats > 3
                            ? "bg-green-50 text-green-700 border border-green-200"
                            : session.remainingSeats > 0
                            ? "bg-amber-50 text-amber-700 border border-amber-200"
                            : "bg-red-50 text-red-700 border border-red-200"
                        }`}>
                          {session.remainingSeats > 0 ? `${session.remainingSeats} places` : "Complet"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-8 text-center">
              <Link href={bookingHref()}>
                <Button className="uppercase tracking-widest text-xs px-8" data-testid="button-calendar-reserve">
                  {bookingLabel("S'inscrire à une session", "Se renseigner sur les sessions")}
                  <ArrowRight className="ml-2 h-3.5 w-3.5" />
                </Button>
              </Link>
            </div>
          </div>
        </section>
      )}

      <section className="bg-mbl-brown px-5 py-14 text-center text-mbl-ivory sm:px-8">
        <div className="mx-auto max-w-2xl">
          <h2 className="font-serif text-2xl sm:text-3xl">Une question sur le financement ?</h2>
          <p className="mt-4 text-sm leading-relaxed text-mbl-sand">Un financement n’est jamais automatique : notre équipe étudie votre situation et l’éligibilité de la formation au dispositif envisagé.</p>
          <Link href={questionHref({ category: "financement" })} className="mt-7 inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-mbl-ivory px-6 text-sm font-semibold text-mbl-ink hover:bg-white" data-testid="button-formations-contact">Étudier mon financement <ArrowRight className="h-4 w-4" aria-hidden /></Link>
        </div>
      </section>
      <section className="bg-mbl-cream px-5 py-14 sm:px-8"><div className="mx-auto max-w-3xl text-center"><h2 className="font-serif text-2xl text-mbl-ink sm:text-3xl">Formez-vous aujourd’hui. Lancez votre activité demain.</h2><p className="mt-4 text-mbl-body">Après votre formation, louez un espace équipé pour recevoir vos premières clientes, sans ouvrir votre propre local.</p><Link href="/coworking-beaute-lille" className="mt-6 inline-flex min-h-12 items-center rounded-lg border border-mbl-gold px-6 text-sm font-semibold text-mbl-gold-dark hover:bg-white">Découvrir le coworking beauté</Link></div></section>
      <PageFaq />
    </div>
  );
}
