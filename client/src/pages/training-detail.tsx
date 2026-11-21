import { TrainingPrice } from "@/components/training-price";
import { useQuery } from "@tanstack/react-query";
import { useRoute, Link } from "wouter";
import { questionHref } from "@shared/support";
import { enrollmentHref } from "@shared/agenda";
import { UpcomingSessions } from "@/components/agenda/public-sessions";
import { ReviewExcerpt } from "@/components/reviews/public-reviews";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowRight, Clock, CheckCircle2, ArrowLeft } from "lucide-react";
import type { Training } from "@shared/schema";
import { PageBreadcrumbs, PageFaq } from "@/lib/page-seo";
import { OptimizedImage } from "@/components/optimized-image";

import { useAudienceView } from "@/lib/audience";

export default function TrainingDetail() {
  const [, params] = useRoute("/formations/:slug");
  const { data: training, isLoading } = useQuery<Training>({
    queryKey: ["/api/trainings", params?.slug],
    enabled: !!params?.slug,
  });

  useAudienceView("view_formation", training?.id, { trainingId: training?.id });
  useAudienceView("page_view", training?.id, { trainingId: training?.id });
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
              <div className="mt-10"><UpcomingSessions trainingId={training.id} slug={training.slug} /></div>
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
                      <Link href={questionHref({ training: training.slug, category: "financement" })} className="text-primary underline">Étudier mon financement</Link> : la prise en charge dépend de votre situation et de l’étude du dossier.
                    </p>
                  </div>

                  <Button asChild className="mt-8 h-auto w-full whitespace-normal py-3 text-center text-xs uppercase tracking-widest" size="lg" data-testid="button-reserve-training">
                    <Link href={enrollmentHref(training.id)}>
                      Demander mon inscription
                      <ArrowRight className="ml-2 h-3.5 w-3.5" />
                    </Link>
                  </Button>
                  <Link href={questionHref({ training: training.slug })} className="mt-4 block text-center text-sm font-medium underline">Poser une question</Link>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </section>
      <ReviewExcerpt kind="training" item={training.id} />
      <PageFaq />
    </div>
  );
}
