import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowRight, Clock } from "lucide-react";
import type { Space, Training } from "@shared/schema";

export default function Tarifs() {
  const { data: spaces, isLoading: spacesLoading } = useQuery<Space[]>({
    queryKey: ["/api/spaces"],
  });
  const { data: trainings, isLoading: trainingsLoading } = useQuery<Training[]>({
    queryKey: ["/api/trainings"],
  });

  return (
    <div>
      <section className="relative h-[60vh] min-h-[400px] overflow-hidden">
        <div className="absolute inset-0">
          <img
            src="/images/section-studio.png"
            alt="Tarifs"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-black/40" />
        </div>
        <div className="relative flex h-full items-center justify-center text-center">
          <div className="max-w-3xl px-6">
            <h1 className="font-serif text-4xl font-bold tracking-wide text-white uppercase sm:text-5xl lg:text-6xl" data-testid="text-tarifs-title">
              Nos tarifs
            </h1>
            <p className="mt-6 text-lg text-white/80">
              Des prix transparents et adaptés à votre rythme d'activité.
            </p>
          </div>
        </div>
      </section>

      <section className="py-24 bg-white">
        <div className="mx-auto max-w-6xl px-6">
          <div className="text-center mb-16">
            <h2 className="font-serif text-sm font-medium uppercase tracking-[0.3em] text-primary">
              Location d'espaces
            </h2>
            <div className="mx-auto mt-3 h-px w-16 bg-primary" />
            <p className="mt-6 text-[#888]">
              Réservez à l'heure, la demi-journée ou la journée. Sans engagement.
            </p>
          </div>

          {spacesLoading ? (
            <div className="grid gap-8 md:grid-cols-3">
              {[1, 2, 3].map(i => (
                <Skeleton key={i} className="h-72" />
              ))}
            </div>
          ) : (
            <div className="grid gap-8 md:grid-cols-3" data-testid="grid-tarifs-spaces">
              {spaces?.map((space) => (
                <div key={space.id} className="border border-[#eee] p-8 text-center" data-testid={`card-tarif-space-${space.id}`}>
                  <h3 className="font-serif text-xl font-bold text-[#2c2c2c]">{space.name}</h3>
                  <p className="mt-2 text-xs text-[#888] uppercase tracking-wider">{space.surface} m² — {space.capacity}</p>
                  <div className="mt-8 space-y-4">
                    <div className="flex items-center justify-between border-b border-[#eee] pb-4">
                      <div className="flex items-center gap-2">
                        <Clock className="h-3.5 w-3.5 text-[#aaa]" />
                        <span className="text-sm text-[#666]">Heure</span>
                      </div>
                      <span className="font-bold text-[#2c2c2c]">{space.hourlyPrice}€</span>
                    </div>
                    <div className="flex items-center justify-between border-b border-[#eee] pb-4">
                      <div className="flex items-center gap-2">
                        <Clock className="h-3.5 w-3.5 text-[#aaa]" />
                        <span className="text-sm text-[#666]">Demi-journée</span>
                      </div>
                      <span className="font-bold text-[#2c2c2c]">{space.halfDayPrice}€</span>
                    </div>
                    <div className="flex items-center justify-between bg-[#f9f6f2] rounded-sm p-3 -mx-1">
                      <div className="flex items-center gap-2">
                        <Clock className="h-3.5 w-3.5 text-primary" />
                        <span className="text-sm font-medium text-primary">Journée</span>
                      </div>
                      <span className="font-bold text-primary">{space.dayPrice}€</span>
                    </div>
                  </div>
                  <Link href="/reservation">
                    <Button className="mt-8 w-full uppercase tracking-widest text-[10px]" data-testid={`button-tarif-reserve-${space.id}`}>
                      Réserver
                      <ArrowRight className="ml-1 h-3 w-3" />
                    </Button>
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="relative h-[250px] overflow-hidden">
        <div className="absolute inset-0">
          <img
            src="/images/section-cabin.png"
            alt="Formations"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-black/50" />
        </div>
      </section>

      <section className="py-24 bg-[#f9f6f2]">
        <div className="mx-auto max-w-6xl px-6">
          <div className="text-center mb-16">
            <h2 className="font-serif text-sm font-medium uppercase tracking-[0.3em] text-primary">
              Formations
            </h2>
            <div className="mx-auto mt-3 h-px w-16 bg-primary" />
            <p className="mt-6 text-[#888]">
              Investissez dans vos compétences avec des formations professionnelles.
            </p>
          </div>

          {trainingsLoading ? (
            <div className="grid gap-8 md:grid-cols-2">
              {[1, 2, 3, 4].map(i => (
                <Skeleton key={i} className="h-32" />
              ))}
            </div>
          ) : (
            <div className="grid gap-6 md:grid-cols-2" data-testid="grid-tarifs-trainings">
              {trainings?.map((training) => (
                <div key={training.id} className="border border-[#e0dbd5] bg-white p-6 flex items-center justify-between gap-4" data-testid={`card-tarif-training-${training.id}`}>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-serif text-lg font-bold text-[#2c2c2c]">{training.title}</h3>
                    <p className="mt-1 text-xs text-[#888] uppercase tracking-wider">
                      {training.duration} — {training.audience}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-2xl font-bold text-primary">{training.price}€</span>
                    <div className="mt-3">
                      <Link href="/reservation">
                        <Button size="sm" className="uppercase tracking-widest text-[10px]" data-testid={`button-tarif-training-reserve-${training.id}`}>
                          S'inscrire
                        </Button>
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
