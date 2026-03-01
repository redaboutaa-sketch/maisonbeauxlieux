import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowRight, Clock, Users, GraduationCap } from "lucide-react";
import type { Training } from "@shared/schema";

function TrainingCard({ training }: { training: Training }) {
  return (
    <Card className="group border-0 shadow-md" data-testid={`card-training-${training.id}`}>
      <div className="relative aspect-[3/2] overflow-hidden rounded-t-lg bg-gradient-to-br from-primary/8 via-accent/15 to-primary/5">
        <div className="absolute inset-0 flex items-center justify-center">
          <GraduationCap className="h-16 w-16 text-primary/15" />
        </div>
      </div>
      <CardContent className="p-6">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <Badge variant="secondary">
            <Clock className="mr-1 h-3 w-3" />
            {training.duration}
          </Badge>
        </div>
        <h3 className="font-serif text-xl font-bold text-foreground" data-testid={`text-training-title-${training.id}`}>
          {training.title}
        </h3>
        <p className="mt-1.5 text-xs font-medium uppercase tracking-wider text-primary">
          {training.audience}
        </p>
        <p className="mt-3 text-sm text-muted-foreground line-clamp-2 leading-relaxed">
          {training.description}
        </p>
        <div className="mt-4 flex items-baseline gap-1">
          <span className="text-2xl font-bold text-primary">{training.price}€</span>
        </div>
        <div className="mt-4 flex gap-2">
          <Link href={`/formations/${training.slug}`}>
            <Button variant="outline" size="sm" data-testid={`button-training-detail-${training.id}`}>
              En savoir plus
            </Button>
          </Link>
          <Link href="/reservation">
            <Button size="sm" data-testid={`button-training-reserve-${training.id}`}>
              S'inscrire
              <ArrowRight className="ml-1 h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

export default function Formations() {
  const { data: trainings, isLoading } = useQuery<Training[]>({
    queryKey: ["/api/trainings"],
  });

  return (
    <div>
      <section className="bg-gradient-to-br from-background via-primary/5 to-background py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <h1 className="font-serif text-3xl font-bold text-foreground sm:text-4xl lg:text-5xl" data-testid="text-formations-title">
              Nos formations professionnelles
            </h1>
            <p className="mt-4 text-lg text-muted-foreground leading-relaxed">
              Développez vos compétences grâce à des formations pratiques, encadrées par des professionnelles expérimentées.
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        {isLoading ? (
          <div className="grid gap-8 md:grid-cols-2">
            {[1, 2, 3, 4].map((i) => (
              <Card key={i} className="border-0 shadow-md">
                <Skeleton className="aspect-[3/2] rounded-t-lg" />
                <CardContent className="p-6">
                  <Skeleton className="h-4 w-24 mb-3" />
                  <Skeleton className="h-6 w-48 mb-2" />
                  <Skeleton className="h-4 w-full" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <div className="grid gap-8 md:grid-cols-2" data-testid="grid-trainings">
            {trainings?.map((training) => (
              <TrainingCard key={training.id} training={training} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
