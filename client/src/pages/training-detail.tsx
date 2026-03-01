import { useQuery } from "@tanstack/react-query";
import { useRoute, Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowRight, Clock, Users, CheckCircle2, GraduationCap, ArrowLeft, CalendarDays } from "lucide-react";
import type { Training, TrainingSession } from "@shared/schema";
import { format } from "date-fns";
import { fr } from "date-fns/locale";

export default function TrainingDetail() {
  const [, params] = useRoute("/formations/:slug");
  const { data: training, isLoading } = useQuery<Training>({
    queryKey: ["/api/trainings", params?.slug],
    enabled: !!params?.slug,
  });

  const { data: sessions } = useQuery<TrainingSession[]>({
    queryKey: ["/api/trainings", params?.slug, "sessions"],
    enabled: !!training,
  });

  if (isLoading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
        <Skeleton className="h-8 w-32 mb-8" />
        <Skeleton className="h-10 w-64 mb-4" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (!training) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8 text-center">
        <h1 className="font-serif text-2xl font-bold">Formation non trouvée</h1>
        <Link href="/formations">
          <Button variant="outline" className="mt-4">Retour aux formations</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <Link href="/formations">
        <Button variant="ghost" size="sm" className="mb-6" data-testid="button-back-trainings">
          <ArrowLeft className="mr-1 h-4 w-4" />
          Nos formations
        </Button>
      </Link>

      <div className="grid gap-10 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <div className="relative aspect-[3/2] overflow-hidden rounded-lg bg-gradient-to-br from-primary/8 via-accent/15 to-primary/5">
            <div className="absolute inset-0 flex items-center justify-center">
              <GraduationCap className="h-24 w-24 text-primary/15" />
            </div>
          </div>

          <h1 className="mt-8 font-serif text-3xl font-bold text-foreground sm:text-4xl" data-testid="text-training-detail-title">
            {training.title}
          </h1>

          <div className="mt-4 flex flex-wrap gap-2">
            <Badge variant="secondary">
              <Clock className="mr-1 h-3 w-3" />
              {training.duration}
            </Badge>
            <Badge variant="outline">{training.audience}</Badge>
          </div>

          <p className="mt-6 text-muted-foreground leading-relaxed" data-testid="text-training-detail-description">
            {training.description}
          </p>

          {training.program && training.program.length > 0 && (
            <div className="mt-8">
              <h2 className="font-serif text-xl font-bold text-foreground">Programme</h2>
              <ul className="mt-4 space-y-2">
                {training.program.map((item, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-muted-foreground">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="lg:col-span-2">
          <Card className="sticky top-24 border-0 shadow-lg">
            <CardContent className="p-6">
              <div className="flex items-baseline justify-between">
                <h3 className="font-serif text-lg font-bold text-foreground">Tarif</h3>
                <span className="text-2xl font-bold text-primary">{training.price}€</span>
              </div>

              {sessions && sessions.length > 0 && (
                <div className="mt-6">
                  <h4 className="text-sm font-semibold text-foreground mb-3">Prochaines sessions</h4>
                  <div className="space-y-2">
                    {sessions.filter(s => s.status === "open").map((session) => (
                      <div key={session.id} className="flex items-center justify-between rounded-lg bg-muted/50 p-3">
                        <div className="flex items-center gap-2">
                          <CalendarDays className="h-4 w-4 text-primary" />
                          <span className="text-sm">
                            {format(new Date(session.startDate), "d MMM yyyy", { locale: fr })}
                          </span>
                        </div>
                        <Badge variant={session.remainingSeats > 0 ? "secondary" : "destructive"}>
                          {session.remainingSeats > 0 ? `${session.remainingSeats} places` : "Complet"}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <Link href="/reservation">
                <Button className="mt-6 w-full" size="lg" data-testid="button-reserve-training">
                  S'inscrire à cette formation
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
