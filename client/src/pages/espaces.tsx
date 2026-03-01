import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowRight, Users, Maximize, Sparkles } from "lucide-react";
import type { Space } from "@shared/schema";

function SpaceCard({ space }: { space: Space }) {
  return (
    <Card className="group border-0 shadow-md" data-testid={`card-space-${space.id}`}>
      <div className="relative aspect-[4/3] overflow-hidden rounded-t-lg bg-gradient-to-br from-primary/10 to-accent/20">
        <div className="absolute inset-0 flex items-center justify-center">
          <Sparkles className="h-16 w-16 text-primary/20" />
        </div>
      </div>
      <CardContent className="p-6">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <Badge variant="secondary" data-testid={`badge-surface-${space.id}`}>
            <Maximize className="mr-1 h-3 w-3" />
            {space.surface} m²
          </Badge>
          <Badge variant="secondary" data-testid={`badge-capacity-${space.id}`}>
            <Users className="mr-1 h-3 w-3" />
            {space.capacity}
          </Badge>
        </div>
        <h3 className="font-serif text-xl font-bold text-foreground" data-testid={`text-space-name-${space.id}`}>
          {space.name}
        </h3>
        <p className="mt-2 text-sm text-muted-foreground line-clamp-2 leading-relaxed">
          {space.description}
        </p>
        <div className="mt-4 flex items-baseline gap-1">
          <span className="text-2xl font-bold text-primary">{space.hourlyPrice}€</span>
          <span className="text-sm text-muted-foreground">/heure</span>
        </div>
        <div className="mt-4 flex gap-2">
          <Link href={`/espaces/${space.slug}`}>
            <Button variant="outline" size="sm" data-testid={`button-space-detail-${space.id}`}>
              En savoir plus
            </Button>
          </Link>
          <Link href="/reservation">
            <Button size="sm" data-testid={`button-space-reserve-${space.id}`}>
              Réserver
              <ArrowRight className="ml-1 h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

export default function Espaces() {
  const { data: spaces, isLoading } = useQuery<Space[]>({
    queryKey: ["/api/spaces"],
  });

  return (
    <div>
      <section className="bg-gradient-to-br from-background via-accent/20 to-background py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <h1 className="font-serif text-3xl font-bold text-foreground sm:text-4xl lg:text-5xl" data-testid="text-spaces-title">
              Nos espaces professionnels
            </h1>
            <p className="mt-4 text-lg text-muted-foreground leading-relaxed">
              Des cabines et espaces pré-équipés, élégants et fonctionnels, conçus pour les professionnelles de la beauté et de l'esthétique.
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        {isLoading ? (
          <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <Card key={i} className="border-0 shadow-md">
                <Skeleton className="aspect-[4/3] rounded-t-lg" />
                <CardContent className="p-6">
                  <Skeleton className="h-4 w-20 mb-3" />
                  <Skeleton className="h-6 w-40 mb-2" />
                  <Skeleton className="h-4 w-full mb-1" />
                  <Skeleton className="h-4 w-2/3" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3" data-testid="grid-spaces">
            {spaces?.map((space) => (
              <SpaceCard key={space.id} space={space} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
