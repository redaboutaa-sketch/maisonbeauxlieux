import { GoogleReviews } from "@/components/google-reviews";
import { OfferStrip } from "@/components/offer";
import { ParcoursStrip } from "@/components/parcours-strip";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { ONLINE_PAYMENTS_ENABLED, bookingHref, bookingLabel } from "@shared/payment-policy";
import { enrollmentHref, trainingGroupMax } from "@shared/agenda";
import { UpcomingSessions } from "@/components/agenda/public-sessions";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowRight, Clock, CalendarDays } from "lucide-react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import type { Training, TrainingSession } from "@shared/schema";
import type { PublicSession } from "@shared/agenda";
import { questionHref } from "@shared/support";
import { isTrainingCategory, trainingCategories, trainingCategory, type TrainingCategory } from "@shared/training-categories";
import { useLocation, useSearch } from "wouter";
import { placeAlt, trainingPhoto } from "@shared/images";
import { PageBreadcrumbs, PageFaq } from "@/lib/page-seo";
import { Banner, container, primaryButton, secondaryButton } from "@/components/premium";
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
  const photo = trainingPhoto(training);
  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-mbl-line bg-white" data-testid={`card-training-${training.id}`}>
      <OptimizedImage src={photo.src} alt={photo.alt} loading="lazy" sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw" className="aspect-[1.7/1] w-full object-cover" />
      <div className="flex flex-1 flex-col p-6">
      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[.16em] text-mbl-gold-dark">
        {category && <span>{trainingCategories[category]}</span>}
        {training.duration && training.duration !== "À définir" && <span className="inline-flex items-center gap-1 text-mbl-muted"><Clock className="h-3 w-3" aria-hidden />{training.duration}</span>}
      </div>
      <h2 className="mt-3 font-serif text-[1.7rem] leading-tight text-mbl-ink" data-testid={`text-training-title-${training.id}`}>{training.title}</h2>
      <p className="mt-2 text-sm text-mbl-muted"><span className="font-medium text-mbl-body">Public et prérequis :</span> {training.audience}</p>
      <p className="mt-3 line-clamp-3 flex-1 text-sm leading-relaxed text-mbl-body">{training.description}</p>
      <dl className="mt-5 grid gap-2 rounded-xl bg-mbl-ivory p-4 text-sm">
        <div className="flex items-baseline justify-between gap-3"><dt className="text-mbl-muted">Tarif</dt><dd className="font-semibold text-mbl-ink" data-testid={`text-training-price-fp-${training.id}`}><TrainingPrice training={training} /></dd></div>
        <div className="flex items-baseline justify-between gap-3"><dt className="text-mbl-muted">Prochaine session</dt><dd className="text-right font-medium text-mbl-ink" data-testid={`text-training-next-${training.id}`}>{next ? dayLabel(next) : "Dates à venir"}</dd></div>
        {status && <div className="flex items-baseline justify-between gap-3"><dt className="text-mbl-muted">Places</dt><dd className={`rounded px-2.5 py-0.5 text-xs font-semibold ${status.tone}`}>{status.label}</dd></div>}
      </dl>
      <div className="mt-5 grid gap-2 sm:grid-cols-2">
        <Link href={`/formations/${training.slug}`} className={`${secondaryButton} !px-3 !text-base`} data-testid={`button-training-detail-${training.id}`}>Voir le programme</Link>
        <Link href={enrollmentHref(training.id, next?.id)} className={`${primaryButton} !px-3 !text-base`} data-testid={`button-training-reserve-${training.id}`}>Demander mon inscription</Link>
      </div>
      <Link href={questionHref({ training: training.slug, category: "financement" })} className="mt-3 text-center text-xs font-medium text-mbl-gold-dark underline">Étudier mon financement</Link>
      </div>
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
  const chip = (on: boolean) => `inline-flex min-h-10 items-center rounded-md border px-4 text-sm font-medium transition-colors ${on ? "border-mbl-button bg-mbl-button text-white" : "border-mbl-line bg-white text-mbl-body hover:border-mbl-gold"}`;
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
      <Banner image="/images/lieu-signature.webp" alt={placeAlt("signature")} titleTestId="text-formations-title" title="Formations esthétiques près de Lille" above={<PageBreadcrumbs />}>
        <p className="mt-5 max-w-xl text-lg leading-relaxed text-mbl-body">À Vendeville, découvrez les programmes, publics, durées, tarifs et prochaines sessions de nos formations professionnelles en esthétique, en petits groupes de {trainingGroupMax} participants maximum.</p>
        <p className="mt-3 text-sm text-mbl-body">Vous changez de métier ? <Link href="/reconversion-esthetique-lille" className="font-semibold text-mbl-ink underline decoration-mbl-gold underline-offset-4">Les étapes d’une reconversion</Link></p>
        <div className="mt-7 flex flex-col gap-3 sm:flex-row"><Link href="/calendrier" className={primaryButton}>Calendrier des formations</Link><Link href={questionHref({ category: "financement" })} className={secondaryButton}>Étudier mon financement</Link></div>
        <GoogleReviews variant="compact" page="formations" className="mt-4" />
      </Banner>
      <OfferStrip />
      <ParcoursStrip />
      <section className="border-y border-mbl-line bg-mbl-cream py-6"><div className={`${container} grid gap-4 text-sm leading-relaxed text-mbl-body md:grid-cols-3 md:gap-8`}>
        <p><strong className="block text-mbl-ink">Fonds propres</strong>Les tarifs affichés valent pour un financement personnel ou par votre structure.</p>
        <p><strong className="block text-mbl-ink">Projet de financement</strong>Demandez un devis et une confirmation de l’éligibilité de la formation au dispositif envisagé.</p>
        <p><strong className="block text-mbl-ink">Rien d’automatique</strong>Contactez-nous avant votre inscription pour examiner votre situation.</p>
      </div></section>

      <section className="bg-mbl-ivory pb-20 pt-10">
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
                <div key={i} className="border border-mbl-line p-7 space-y-4">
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
        <section className="py-20 bg-mbl-cream" data-testid="section-calendar">
          <div className="mx-auto max-w-5xl px-6 sm:px-8">
            <div className="text-center mb-12">
              <div className="inline-flex items-center gap-3 mb-3">
                <CalendarDays className="h-5 w-5 text-primary" />
                <h2 className="font-serif text-[2rem] leading-tight text-mbl-ink">
                  Calendrier des sessions
                </h2>
              </div>
              <div className="mx-auto mt-3 h-px w-16 bg-primary" />
              <p className="mt-5 text-sm text-mbl-body max-w-xl mx-auto">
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
                    className="border border-mbl-line bg-white p-4 space-y-2"
                    data-testid={`row-session-${session.id}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="font-semibold text-sm text-mbl-ink uppercase tracking-wide leading-snug">
                        {getTrainingTitle(session.trainingId)}
                      </span>
                      <span className={`shrink-0 inline-block px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide ${seatClass}`}>
                        {seats > 0 ? `${seats} places` : "Complet"}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-mbl-body">
                      {getTrainingDuration(session.trainingId) && (
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {getTrainingDuration(session.trainingId)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-sm font-medium text-mbl-ink">
                      <CalendarDays className="h-3.5 w-3.5 text-primary shrink-0" />
                      <span>{format(new Date(session.startDate), "dd/MM/yyyy", { locale: fr })}</span>
                      <span className="text-mbl-body">→</span>
                      <span>{format(new Date(session.endDate), "dd/MM/yyyy", { locale: fr })}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden sm:block overflow-hidden border border-mbl-line bg-white">
              <table className="w-full" data-testid="table-calendar-desktop">
                <thead>
                  <tr className="bg-mbl-ink text-white">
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
                      className={`border-b border-mbl-line last:border-0 ${i % 2 === 0 ? "bg-white" : "bg-[#faf8f5]"}`}
                      data-testid={`row-session-${session.id}-desktop`}
                    >
                      <td className="py-4 px-5">
                        <span className="font-semibold text-sm text-mbl-ink uppercase tracking-wide">
                          {getTrainingTitle(session.trainingId)}
                        </span>
                      </td>
                      <td className="py-4 px-5 text-center text-sm text-mbl-body">
                        {getTrainingDuration(session.trainingId)}
                      </td>
                      <td className="py-4 px-5 text-center text-sm font-medium text-mbl-ink">
                        {format(new Date(session.startDate), "dd/MM/yyyy", { locale: fr })}
                      </td>
                      <td className="py-4 px-5 text-center text-sm font-medium text-mbl-ink">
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
                <Button className="font-serif text-base font-semibold px-8" data-testid="button-calendar-reserve">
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
