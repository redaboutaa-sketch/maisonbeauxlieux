import { TrainingPrice } from "@/components/training-price";
import { useQuery } from "@tanstack/react-query";
import { useRoute, Link } from "wouter";
import { ONLINE_PAYMENTS_ENABLED, bookingHref, bookingLabel } from "@shared/payment-policy";
import { questionHref } from "@shared/support";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowRight, Clock, CheckCircle2, ArrowLeft, CalendarDays } from "lucide-react";
import type { Training, TrainingSession } from "@shared/schema";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { PageBreadcrumbs, PageFaq } from "@/lib/page-seo";
import { OptimizedImage } from "@/components/optimized-image";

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
  const upcomingSessions = (sessions || []).filter(s => s.status === "open" && new Date(s.startDate).getTime() >= Date.now());

  if (isLoading) {
    return (
      <div className="pt-20">
        <Skeleton className="h-[50vh]" />
        <div className="mx-auto max-w-5xl px-6 py-16">
          <Skeleton className="h-10 w-64 mb-4" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    );
  }

  if (!training) {
    return (
      <div className="pt-32 pb-20 text-center">
        <h1 className="font-serif text-2xl font-bold text-[#2c2c2c]">Formation non trouvée</h1>
        <Link href="/formations">
          <Button variant="outline" className="mt-6 uppercase tracking-widest text-xs">Retour aux formations</Button>
        </Link>
      </div>
    );
  }

  return (
    <div>
      <section className="relative h-[50vh] min-h-[350px] overflow-hidden">
        <div className="absolute inset-0">
          <OptimizedImage
            src={training.imageUrl || "/images/hero-formations.png"}
            alt={`Illustration de la formation ${training.title} à Vendeville, près de Lille`}
            className="h-full w-full object-cover"
            fetchPriority="high"
          />
          <div className="absolute inset-0 bg-black/40" />
        </div>
        <div className="relative flex h-full items-end pb-12">
          <div className="mx-auto max-w-5xl w-full px-6">
            <Link href="/formations">
              <Button variant="ghost" size="sm" className="mb-4 text-white/80 hover:text-white hover:bg-white/10 uppercase tracking-widest text-[10px]" data-testid="button-back-trainings">
                <ArrowLeft className="mr-1 h-3 w-3" />
                Nos formations
              </Button>
            </Link>
            <h1 className="font-serif text-3xl font-bold text-white sm:text-4xl lg:text-5xl" data-testid="text-training-detail-title">
              {training.title}
            </h1>
            <div className="mt-4 flex flex-wrap gap-2">
              {training.duration && training.duration !== "À définir" && (
                <Badge className="bg-white/20 text-white border-white/30 text-xs uppercase tracking-wider">
                  <Clock className="mr-1 h-3 w-3" />
                  {training.duration}
                </Badge>
              )}
              <Badge className="bg-white/20 text-white border-white/30 text-xs uppercase tracking-wider">
                {training.audience}
              </Badge>
            </div>
          </div>
        </div>
      </section>

      <section className="py-20 bg-white">
        <div className="mx-auto max-w-5xl px-6">
          <PageBreadcrumbs />
          <p className="mb-8 text-sm text-[#666]">Formation esthétique à Vendeville, près de Lille. Consultez le programme et les informations publiées pour cette formation, puis contactez l’équipe pour confirmer les prérequis et les conditions d’inscription.</p>
          <div className="grid gap-12 lg:grid-cols-5">
            <div className="lg:col-span-3">
              <p className="text-[#666] leading-[1.9] text-base" data-testid="text-training-detail-description">
                {training.description}
              </p>

              {training.program && training.program.length > 0 && (
                <div className="mt-12">
                  <h2 className="font-serif text-sm font-medium uppercase tracking-[0.3em] text-primary">Compétences et programme</h2>
                  <div className="mt-2 h-px w-12 bg-primary mb-6" />
                  <ul className="space-y-3">
                    {training.program.map((item, i) => (
                      <li key={i} className="flex items-start gap-3 text-sm text-[#666]">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="lg:col-span-2">
              <Card className="sticky top-28 border border-[#eee] shadow-none">
                <CardContent className="p-8">
                  <h2 className="font-serif text-lg font-bold text-[#2c2c2c] mb-5">Tarifs</h2>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between border border-[#eee] rounded-sm p-3">
                      <div>
                        <p className="text-xs uppercase tracking-wider text-[#888] font-medium">Fonds propres</p>
                      </div>
                      <span className="text-xl font-bold text-[#2c2c2c] text-right"><TrainingPrice training={training} /></span>
                    </div>
                    <p className="text-xs text-[#888] leading-relaxed">
                      Pour un projet de financement, <Link href={questionHref({ training: training.slug, category: "financement" })} className="text-primary underline">demandez un devis et une confirmation d’éligibilité</Link> pour cette formation et votre situation.
                    </p>
                  </div>

                  {upcomingSessions.length > 0 && (
                    <div className="mt-8">
                      <h3 className="text-xs font-semibold uppercase tracking-[0.15em] text-[#888] mb-4">Prochaines sessions</h3>
                      <div className="space-y-3">
                        {upcomingSessions.map((session) => (
                          <div key={session.id} className="flex items-center justify-between border border-[#eee] rounded-sm p-3">
                            <div className="flex items-center gap-2">
                              <CalendarDays className="h-4 w-4 text-primary" />
                              <span className="text-sm text-[#666]">
                                {format(new Date(session.startDate), "d MMM yyyy", { locale: fr })}
                              </span>
                            </div>
                            <Badge variant={session.remainingSeats > 0 ? "secondary" : "destructive"} className="text-xs">
                              {session.remainingSeats > 0 ? `${session.remainingSeats} places` : "Complet"}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <Link href={ONLINE_PAYMENTS_ENABLED ? bookingHref(`/reservation?type=formation&trainingId=${training.id}`) : questionHref({ training: training.slug })}>
                    <Button className="mt-8 w-full uppercase tracking-widest text-xs" size="lg" data-testid="button-reserve-training">
                      {bookingLabel("S'inscrire à cette formation", "Se renseigner sur cette formation")}
                      <ArrowRight className="ml-2 h-3.5 w-3.5" />
                    </Button>
                  </Link>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </section>
      <PageFaq />
    </div>
  );
}
