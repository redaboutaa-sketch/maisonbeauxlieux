import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowRight, Clock } from "lucide-react";
import type { Training } from "@shared/schema";

function TrainingCard({ training }: { training: Training }) {
  return (
    <div className="group" data-testid={`card-training-${training.id}`}>
      <div className="relative aspect-[3/2] overflow-hidden">
        <img
          src="/images/section-formation.png"
          alt={training.title}
          className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-black/30 transition-opacity duration-500 group-hover:bg-black/15" />
        <div className="absolute bottom-4 left-4">
          <Badge className="bg-white/90 text-[#2c2c2c] text-xs uppercase tracking-wider">
            <Clock className="mr-1 h-3 w-3" />
            {training.duration}
          </Badge>
        </div>
      </div>
      <div className="pt-6">
        <h3 className="font-serif text-xl font-bold text-[#2c2c2c]" data-testid={`text-training-title-${training.id}`}>
          {training.title}
        </h3>
        <p className="mt-1.5 text-xs font-medium uppercase tracking-[0.15em] text-primary">
          {training.audience}
        </p>
        <p className="mt-3 text-sm text-[#888] line-clamp-2 leading-relaxed">
          {training.description}
        </p>
        <div className="mt-4 flex items-baseline gap-1">
          <span className="text-2xl font-bold text-primary">{training.price}€</span>
        </div>
        <div className="mt-5 flex gap-3">
          <Link href={`/formations/${training.slug}`}>
            <Button variant="outline" size="sm" className="uppercase tracking-widest text-[10px]" data-testid={`button-training-detail-${training.id}`}>
              En savoir plus
            </Button>
          </Link>
          <Link href="/reservation">
            <Button size="sm" className="uppercase tracking-widest text-[10px]" data-testid={`button-training-reserve-${training.id}`}>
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

  return (
    <div>
      <section className="relative h-[60vh] min-h-[400px] overflow-hidden">
        <div className="absolute inset-0">
          <img
            src="/images/hero-formations.png"
            alt="Formations"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-black/40" />
        </div>
        <div className="relative flex h-full items-center justify-center text-center">
          <div className="max-w-3xl px-6">
            <h1 className="font-serif text-4xl font-bold tracking-wide text-white uppercase sm:text-5xl lg:text-6xl" data-testid="text-formations-title">
              Nos formations professionnelles
            </h1>
            <p className="mt-6 text-lg text-white/80 leading-relaxed">
              Développez vos compétences grâce à des formations pratiques, encadrées par des professionnelles expérimentées.
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-6 py-20 sm:px-8 lg:px-10">
        {isLoading ? (
          <div className="grid gap-10 md:grid-cols-2">
            {[1, 2, 3, 4].map((i) => (
              <div key={i}>
                <Skeleton className="aspect-[3/2]" />
                <div className="pt-6 space-y-3">
                  <Skeleton className="h-6 w-48" />
                  <Skeleton className="h-4 w-full" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid gap-10 md:grid-cols-2" data-testid="grid-trainings">
            {trainings?.map((training) => (
              <TrainingCard key={training.id} training={training} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
