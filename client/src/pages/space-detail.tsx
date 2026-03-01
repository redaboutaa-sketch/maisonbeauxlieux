import { useQuery } from "@tanstack/react-query";
import { useRoute, Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowRight, Users, Maximize, CheckCircle2, Sparkles, ArrowLeft } from "lucide-react";
import type { Space } from "@shared/schema";

export default function SpaceDetail() {
  const [, params] = useRoute("/espaces/:slug");
  const { data: space, isLoading } = useQuery<Space>({
    queryKey: ["/api/spaces", params?.slug],
    enabled: !!params?.slug,
  });

  if (isLoading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
        <Skeleton className="h-8 w-32 mb-8" />
        <Skeleton className="aspect-video rounded-lg mb-8" />
        <Skeleton className="h-10 w-64 mb-4" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (!space) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8 text-center">
        <h1 className="font-serif text-2xl font-bold">Espace non trouvé</h1>
        <Link href="/espaces">
          <Button variant="outline" className="mt-4">Retour aux espaces</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <Link href="/espaces">
        <Button variant="ghost" size="sm" className="mb-6" data-testid="button-back-spaces">
          <ArrowLeft className="mr-1 h-4 w-4" />
          Nos espaces
        </Button>
      </Link>

      <div className="grid gap-10 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-gradient-to-br from-primary/10 to-accent/20">
            <div className="absolute inset-0 flex items-center justify-center">
              <Sparkles className="h-24 w-24 text-primary/15" />
            </div>
          </div>

          <h1 className="mt-8 font-serif text-3xl font-bold text-foreground sm:text-4xl" data-testid="text-space-detail-name">
            {space.name}
          </h1>

          <div className="mt-4 flex flex-wrap gap-2">
            <Badge variant="secondary">
              <Maximize className="mr-1 h-3 w-3" />
              {space.surface} m²
            </Badge>
            <Badge variant="secondary">
              <Users className="mr-1 h-3 w-3" />
              {space.capacity}
            </Badge>
          </div>

          <p className="mt-6 text-muted-foreground leading-relaxed" data-testid="text-space-detail-description">
            {space.description}
          </p>

          <div className="mt-8">
            <h2 className="font-serif text-xl font-bold text-foreground">Équipements</h2>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2">
              {space.equipment.map((eq, i) => (
                <li key={i} className="flex items-center gap-2 text-sm text-muted-foreground">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                  {eq}
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-8">
            <h2 className="font-serif text-xl font-bold text-foreground">Usages</h2>
            <div className="mt-4 flex flex-wrap gap-2">
              {space.usageTypes.map((usage, i) => (
                <Badge key={i} variant="outline">{usage}</Badge>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-2">
          <Card className="sticky top-24 border-0 shadow-lg">
            <CardContent className="p-6">
              <h3 className="font-serif text-lg font-bold text-foreground">Tarifs</h3>
              <div className="mt-4 space-y-3">
                <div className="flex items-baseline justify-between rounded-lg bg-muted/50 p-3">
                  <span className="text-sm text-muted-foreground">Heure</span>
                  <span className="text-lg font-bold text-foreground">{space.hourlyPrice}€</span>
                </div>
                <div className="flex items-baseline justify-between rounded-lg bg-muted/50 p-3">
                  <span className="text-sm text-muted-foreground">Demi-journée</span>
                  <span className="text-lg font-bold text-foreground">{space.halfDayPrice}€</span>
                </div>
                <div className="flex items-baseline justify-between rounded-lg bg-primary/5 p-3">
                  <span className="text-sm font-medium text-primary">Journée</span>
                  <span className="text-lg font-bold text-primary">{space.dayPrice}€</span>
                </div>
              </div>
              <Link href="/reservation">
                <Button className="mt-6 w-full" size="lg" data-testid="button-reserve-space">
                  Réserver cet espace
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
