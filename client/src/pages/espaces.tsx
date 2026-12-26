import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { rentalHref, shortSpaceName } from "@shared/agenda";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowRight, Maximize } from "lucide-react";
import type { Space } from "@shared/schema";
import { spaceImage, spaceImageAlt } from "@shared/seo";
import { PageFaq } from "@/lib/page-seo";
import { OptimizedImage } from "@/components/optimized-image";
import { fromPrice, priceLabels } from "@shared/tarif";
import { euros, useTarifs } from "@/lib/tarifs";
import { LandingLinks } from "@/components/landing-links";
import { ContactLinks } from "@/components/contact-links";


function SpaceCard({ space }: { space: Space }) {
  const imgSrc = spaceImage(space);
  const name = shortSpaceName(space.name);
  // Prix « à partir de » : formule publiée la moins chère, avec son unité (grille servie par /api/tarifs).
  const tarifs = useTarifs();
  const published = tarifs.data?.spaces.find(s => s.id === space.id);
  const from = published ? fromPrice(published.formats) : null;
  // Libellés servis par la grille (régime HT/TTC, unité par poste) : aucune mention codée en dur.
  const label = from ? priceLabels({ formula: from.unit === "heure" ? "hour" : from.unit === "demi-journée" ? "half_day" : "full_day", price: from.price, taxes: from.taxes, priceTtc: from.priceTtc }, Boolean(published?.seats)) : null;

  return (
    <div className="group" data-testid={`card-space-${space.id}`}>
      <div className="relative aspect-[4/3] overflow-hidden">
        <OptimizedImage
          src={imgSrc}
          alt={spaceImageAlt(space, `Illustration de ${name} — location espace beauté professionnel à Vendeville`)}
          className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
          loading="lazy"
          sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
        />
        <div className="absolute inset-0 bg-black/20 transition-opacity duration-500 group-hover:bg-black/10" />
      </div>
      <div className="pt-6">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <Badge variant="secondary" className="text-xs uppercase tracking-wider" data-testid={`badge-surface-${space.id}`}>
            <Maximize className="mr-1 h-3 w-3" />
            {space.surface} m²
          </Badge>
        </div>
        <h2 className="font-serif text-xl font-bold text-[#2c2c2c]" data-testid={`text-space-name-${space.id}`}>
          {name}
        </h2>
        <p className="mt-2 text-sm text-[#888] line-clamp-2 leading-relaxed">
          {space.description}
        </p>
        {from && label && <div className="mt-4" data-testid={`text-space-from-${space.id}`}>
          <div className="flex flex-wrap items-baseline gap-1">
            <span className="text-sm text-[#888]">À partir de</span>
            <span className="text-2xl font-bold text-primary">{label.amount}</span>
            <span className="text-sm text-[#888]">{label.unit}</span>
          </div>
          {label.ttcHint && <p className="text-xs text-[#888]">{label.ttcHint}</p>}
          {published?.seats && from.unit === "heure" && <p className="text-xs text-[#888]" data-testid={`text-space-per-seat-${space.id}`}>Tarif d’un poste individuel, pas de la salle entière.</p>}
        </div>}
        <div className="mt-5 flex gap-3">
          <Link href={`/espaces/${space.slug}`}>
            <Button variant="outline" size="sm" className="uppercase tracking-widest text-[10px]" data-testid={`button-space-detail-${space.id}`}>
              En savoir plus
            </Button>
          </Link>
          <Link href={rentalHref(space.id)}>
            <Button size="sm" className="uppercase tracking-widest text-[10px]" data-testid={`button-space-reserve-${space.id}`}>
              Demander un créneau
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
          <OptimizedImage
            src="/images/hero-spaces.png"
            alt="Espaces professionnels beauté à louer — Maison Beaux Lieux Vendeville"
            className="h-full w-full object-cover"
            fetchPriority="high"
          />
          <div className="absolute inset-0 bg-black/40" />
        </div>
        <div className="relative flex h-full items-center justify-center text-center">
          <div className="max-w-3xl px-6">
            <h1 className="font-serif text-4xl font-bold tracking-wide text-white uppercase sm:text-5xl lg:text-6xl" data-testid="text-spaces-title">
              Cabines beauté près de Lille
            </h1>
            <p className="mt-6 text-lg text-white/80 leading-relaxed">
              À Vendeville, des cabines et espaces pré-équipés pour les professionnels de la beauté et du bien-être. Consultez les équipements et tarifs de chaque espace.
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
      <section className="bg-mbl-cream py-14"><div className="mx-auto max-w-7xl space-y-10 px-6 sm:px-8 lg:px-10"><LandingLinks title="Trouver un espace selon votre activité" /><ContactLinks app /></div></section>
      <PageFaq />
    </div>
  );
}
