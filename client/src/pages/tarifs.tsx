import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowRight, CheckCircle2, Clock, Sparkles, GraduationCap } from "lucide-react";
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
      <section className="bg-gradient-to-br from-background via-accent/20 to-background py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <h1 className="font-serif text-3xl font-bold text-foreground sm:text-4xl lg:text-5xl" data-testid="text-tarifs-title">
              Nos tarifs
            </h1>
            <p className="mt-4 text-lg text-muted-foreground">
              Des prix transparents et adaptés à votre rythme d'activité.
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-4 flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-primary" />
          <h2 className="font-serif text-2xl font-bold text-foreground">Location d'espaces</h2>
        </div>
        <p className="mb-8 text-muted-foreground">
          Réservez à l'heure, la demi-journée ou la journée. Sans engagement.
        </p>

        {spacesLoading ? (
          <div className="grid gap-6 md:grid-cols-3">
            {[1, 2, 3].map(i => (
              <Skeleton key={i} className="h-64 rounded-lg" />
            ))}
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-3" data-testid="grid-tarifs-spaces">
            {spaces?.map((space) => (
              <Card key={space.id} className="relative border-0 shadow-md" data-testid={`card-tarif-space-${space.id}`}>
                <CardContent className="p-6">
                  <h3 className="font-serif text-xl font-bold text-foreground">{space.name}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{space.surface} m² — {space.capacity}</p>
                  <div className="mt-6 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Clock className="h-4 w-4 text-muted-foreground" />
                        <span className="text-sm text-muted-foreground">Heure</span>
                      </div>
                      <span className="font-bold text-foreground">{space.hourlyPrice}€</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Clock className="h-4 w-4 text-muted-foreground" />
                        <span className="text-sm text-muted-foreground">Demi-journée</span>
                      </div>
                      <span className="font-bold text-foreground">{space.halfDayPrice}€</span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-primary/5 p-2 -mx-2">
                      <div className="flex items-center gap-2">
                        <Clock className="h-4 w-4 text-primary" />
                        <span className="text-sm font-medium text-primary">Journée</span>
                      </div>
                      <span className="font-bold text-primary">{space.dayPrice}€</span>
                    </div>
                  </div>
                  <Link href="/reservation">
                    <Button className="mt-6 w-full" size="sm" data-testid={`button-tarif-reserve-${space.id}`}>
                      Réserver
                      <ArrowRight className="ml-1 h-3.5 w-3.5" />
                    </Button>
                  </Link>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <div className="mt-16 mb-4 flex items-center gap-2">
          <GraduationCap className="h-5 w-5 text-primary" />
          <h2 className="font-serif text-2xl font-bold text-foreground">Formations</h2>
        </div>
        <p className="mb-8 text-muted-foreground">
          Investissez dans vos compétences avec des formations professionnelles.
        </p>

        {trainingsLoading ? (
          <div className="grid gap-6 md:grid-cols-2">
            {[1, 2, 3, 4].map(i => (
              <Skeleton key={i} className="h-40 rounded-lg" />
            ))}
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2" data-testid="grid-tarifs-trainings">
            {trainings?.map((training) => (
              <Card key={training.id} className="border-0 shadow-md" data-testid={`card-tarif-training-${training.id}`}>
                <CardContent className="p-6 flex items-center justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <h3 className="font-serif text-lg font-bold text-foreground">{training.title}</h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {training.duration} — {training.audience}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-2xl font-bold text-primary">{training.price}€</span>
                    <div className="mt-2">
                      <Link href="/reservation">
                        <Button size="sm" data-testid={`button-tarif-training-reserve-${training.id}`}>
                          S'inscrire
                        </Button>
                      </Link>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
