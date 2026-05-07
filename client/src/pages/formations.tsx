import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowRight, Clock, Info, CalendarDays } from "lucide-react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import type { Training, TrainingSession } from "@shared/schema";

function TrainingCard({ training }: { training: Training }) {
  return (
    <div
      className="flex flex-col border border-[#ece8e2] bg-white hover:border-[#d4c9bc] transition-colors duration-300"
      data-testid={`card-training-${training.id}`}
    >
      <div className="p-7 flex flex-col flex-1">
        <div className="flex items-start justify-between gap-4 mb-4">
          <h3
            className="font-serif text-lg font-bold text-[#2c2c2c] leading-snug"
            data-testid={`text-training-title-${training.id}`}
          >
            {training.title}
          </h3>
          {training.duration && training.duration !== "À définir" && (
            <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#999] border border-[#e8e3dc] px-2.5 py-1 mt-0.5">
              <Clock className="h-2.5 w-2.5" />
              {training.duration}
            </span>
          )}
        </div>

        <p className="text-xs text-primary font-medium uppercase tracking-[0.12em] mb-3">
          {training.audience}
        </p>

        <p className="text-sm text-[#888] leading-relaxed line-clamp-2 flex-1 mb-6">
          {training.description}
        </p>

        <div className="grid grid-cols-2 gap-3 mb-6">
          <div className="bg-[#f9f6f2] p-4 text-center">
            <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[#aaa] mb-1.5">
              Fonds propres
            </p>
            <p className="font-bold text-[#2c2c2c] text-xl leading-none" data-testid={`text-training-price-fp-${training.id}`}>
              {Number(training.price).toLocaleString("fr-FR")} €
            </p>
          </div>
          <div className="bg-primary/5 border border-primary/15 p-4 text-center">
            <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-primary/60 mb-1.5">
              CPF / OPCO / FAFCEA / AIF
            </p>
            <p className="font-bold text-primary text-xl leading-none" data-testid={`text-training-price-cpf-${training.id}`}>
              {training.cpfPrice
                ? `${Number(training.cpfPrice).toLocaleString("fr-FR")} €`
                : "—"}
            </p>
          </div>
        </div>

        <div className="flex gap-3">
          <Link href={`/formations/${training.slug}`}>
            <Button
              variant="outline"
              size="sm"
              className="uppercase tracking-widest text-[10px]"
              data-testid={`button-training-detail-${training.id}`}
            >
              Programme
            </Button>
          </Link>
          <Link href={`/reservation?type=formation&trainingId=${training.id}`}>
            <Button
              size="sm"
              className="uppercase tracking-widest text-[10px]"
              data-testid={`button-training-reserve-${training.id}`}
            >
              S'inscrire
              <ArrowRight className="ml-1 h-3 w-3" />
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function Formations() {
  const { data: trainings, isLoading } = useQuery<Training[]>({
    queryKey: ["/api/trainings"],
  });
  const { data: sessions } = useQuery<TrainingSession[]>({
    queryKey: ["/api/training-sessions"],
  });

  const upcomingSessions = sessions
    ? [...sessions]
        .filter(s => s.status === "open")
        .sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime())
    : [];

  function getTrainingTitle(id: number) {
    return trainings?.find(t => t.id === id)?.title ?? "—";
  }
  function getTrainingDuration(id: number) {
    return trainings?.find(t => t.id === id)?.duration ?? "—";
  }

  return (
    <div>
      <section className="relative h-[60vh] min-h-[400px] overflow-hidden">
        <div className="absolute inset-0">
          <img
            src="/images/hero-formations.png"
            alt="Formations professionnelles esthétique certifiées Qualiopi — Maison Beauxlieux Vendeville"
            className="h-full w-full object-cover"
            fetchpriority="high"
          />
          <div className="absolute inset-0 bg-black/45" />
        </div>
        <div className="relative flex h-full items-center justify-center text-center">
          <div className="max-w-3xl px-6">
            <h1
              className="font-serif text-4xl font-bold tracking-wide text-white uppercase sm:text-5xl lg:text-6xl"
              data-testid="text-formations-title"
            >
              Nos formations
            </h1>
            <p className="mt-6 text-lg text-white/80 leading-relaxed">
              Des formations professionnelles en esthétique, finançables par vos fonds propres ou via le CPF.
            </p>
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
                <span className="font-serif text-primary font-bold text-[9px] text-center leading-tight">CPF</span>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-primary">CPF / OPCO / FAFCEA / AIF</p>
                <p className="mt-1 text-xs text-[#888] leading-relaxed max-w-xs">
                  Financement via CPF, OPCO, FAFCEA ou AIF pour les formations éligibles.
                </p>
              </div>
            </div>
            <div className="hidden sm:block w-px h-10 bg-[#ddd]" />
            <div className="flex items-start gap-3">
              <Info className="h-4 w-4 text-[#bbb] mt-0.5 shrink-0" />
              <p className="text-xs text-[#aaa] leading-relaxed max-w-xs">
                Pour toute question sur le financement CPF, contactez-nous directement.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="py-20 bg-white">
        <div className="mx-auto max-w-7xl px-6 sm:px-8 lg:px-10">
          <div className="text-center mb-14">
            <p className="font-serif text-xs font-medium uppercase tracking-[0.3em] text-primary">
              {isLoading ? "" : `${trainings?.length ?? 13} formations disponibles`}
            </p>
            <div className="mx-auto mt-3 h-px w-16 bg-primary" />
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
              {trainings?.map((training) => (
                <TrainingCard key={training.id} training={training} />
              ))}
            </div>
          )}
        </div>
      </section>

      {upcomingSessions.length > 0 && (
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
              <Link href="/reservation">
                <Button className="uppercase tracking-widest text-xs px-8" data-testid="button-calendar-reserve">
                  S'inscrire à une session
                  <ArrowRight className="ml-2 h-3.5 w-3.5" />
                </Button>
              </Link>
            </div>
          </div>
        </section>
      )}

      <section className="relative h-[300px] overflow-hidden">
        <div className="absolute inset-0">
          <img
            src="/images/section-formation.png"
            alt="Financement formations beauté CPF OPCO — Maison Beauxlieux"
            className="h-full w-full object-cover"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-black/55" />
        </div>
        <div className="relative flex h-full items-center justify-center text-center px-6">
          <div className="max-w-2xl">
            <h2 className="font-serif text-2xl font-bold text-white sm:text-3xl">
              Une question sur le financement ?
            </h2>
            <p className="mt-4 text-white/75 text-sm leading-relaxed">
              Notre équipe vous accompagne pour identifier la solution la mieux adaptée à votre situation.
            </p>
            <Link href="/contact">
              <Button
                size="lg"
                className="mt-8 bg-white text-[#2c2c2c] no-default-hover-elevate hover:bg-white/90 uppercase tracking-widest text-xs"
                data-testid="button-formations-contact"
              >
                Nous contacter
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
