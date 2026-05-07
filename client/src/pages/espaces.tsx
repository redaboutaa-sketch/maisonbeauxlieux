import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowRight, Users, Maximize } from "lucide-react";
import type { Space } from "@shared/schema";

const spaceImages: Record<string, string> = {
  "espace-essentiel": "/images/section-cabin.png",
  "studio-beaute": "/images/section-studio.png",
  "salle-formation": "/images/section-formation.png",
};

function SpaceCard({ space }: { space: Space }) {
  const imgSrc = spaceImages[space.slug] || "/images/section-cabin.png";

  return (
    <div className="group" data-testid={`card-space-${space.id}`}>
      <div className="relative aspect-[4/3] overflow-hidden">
        <img
          src={imgSrc}
          alt={`${space.name} — location espace beauté professionnel Vendeville`}
          className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
          loading="lazy"
        />
        <div className="absolute inset-0 bg-black/20 transition-opacity duration-500 group-hover:bg-black/10" />
      </div>
      <div className="pt-6">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <Badge variant="secondary" className="text-xs uppercase tracking-wider" data-testid={`badge-surface-${space.id}`}>
            <Maximize className="mr-1 h-3 w-3" />
            {space.surface} m²
          </Badge>
          <Badge variant="secondary" className="text-xs uppercase tracking-wider" data-testid={`badge-capacity-${space.id}`}>
            <Users className="mr-1 h-3 w-3" />
            {space.capacity}
          </Badge>
        </div>
        <h3 className="font-serif text-xl font-bold text-[#2c2c2c]" data-testid={`text-space-name-${space.id}`}>
          {space.name}
        </h3>
        <p className="mt-2 text-sm text-[#888] line-clamp-2 leading-relaxed">
          {space.description}
        </p>
        <div className="mt-4 flex items-baseline gap-1">
          <span className="text-sm text-[#888]">À partir de</span>
          <span className="text-2xl font-bold text-primary">{Number(space.halfDayPrice).toLocaleString("fr-FR")} €</span>
          <span className="text-sm text-[#888]">la demi-journée</span>
        </div>
        <div className="mt-5 flex gap-3">
          <Link href={`/espaces/${space.slug}`}>
            <Button variant="outline" size="sm" className="uppercase tracking-widest text-[10px]" data-testid={`button-space-detail-${space.id}`}>
              En savoir plus
            </Button>
          </Link>
          <Link href={`/reservation?type=espace&spaceId=${space.id}`}>
            <Button size="sm" className="uppercase tracking-widest text-[10px]" data-testid={`button-space-reserve-${space.id}`}>
              Réserver
              <ArrowRight className="ml-1 h-3 w-3" />
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function Espaces() {
  const { data: spaces, isLoading } = useQuery<Space[]>({
    queryKey: ["/api/spaces"],
  });

  return (
    <div>
      <section className="relative h-[60vh] min-h-[400px] overflow-hidden">
        <div className="absolute inset-0">
          <img
            src="/images/hero-spaces.png"
            alt="Espaces professionnels beauté à louer — Maison Beauxlieux Vendeville"
            className="h-full w-full object-cover"
            fetchpriority="high"
          />
          <div className="absolute inset-0 bg-black/40" />
        </div>
        <div className="relative flex h-full items-center justify-center text-center">
          <div className="max-w-3xl px-6">
            <h1 className="font-serif text-4xl font-bold tracking-wide text-white uppercase sm:text-5xl lg:text-6xl" data-testid="text-spaces-title">
              Nos espaces professionnels
            </h1>
            <p className="mt-6 text-lg text-white/80 leading-relaxed">
              Des cabines et espaces pré-équipés, élégants et fonctionnels, conçus pour les professionnelles de la beauté.
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-6 py-20 sm:px-8 lg:px-10">
        {isLoading ? (
          <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i}>
                <Skeleton className="aspect-[4/3]" />
                <div className="pt-6 space-y-3">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-6 w-40" />
                  <Skeleton className="h-4 w-full" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-3" data-testid="grid-spaces">
            {[...(spaces ?? [])].sort((a, b) => Number(a.halfDayPrice) - Number(b.halfDayPrice)).map((space) => (
              <SpaceCard key={space.id} space={space} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
