import { useQuery } from "@tanstack/react-query";
import { useRoute, Link } from "wouter";
import { rentalHref, shortSpaceName } from "@shared/agenda";
import { questionHref } from "@shared/support";
import { ReviewExcerpt } from "@/components/reviews/public-reviews";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowRight, Users, Maximize, CheckCircle2, ArrowLeft } from "lucide-react";
import type { Space } from "@shared/schema";
import { spaceImage } from "@shared/seo";
import { PageBreadcrumbs, PageFaq } from "@/lib/page-seo";
import { OptimizedImage } from "@/components/optimized-image";

const spaceImages: Record<string, string> = {
  "cabine-essentielle": "/images/section-cabin.png",
  "studio-beaute": "/images/section-studio.png",
  "salle-formation": "/images/section-formation.png",
};

import { useAudienceView } from "@/lib/audience";

export default function SpaceDetail() {
  const [, params] = useRoute("/espaces/:slug");
  const { data: space, isLoading } = useQuery<Space>({
    queryKey: ["/api/spaces", params?.slug],
    enabled: !!params?.slug,
  });

  useAudienceView("view_espace", space?.id, { spaceId: space?.id });
  useAudienceView("page_view", space?.id, { spaceId: space?.id });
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

  if (!space) {
    return (
      <div className="pt-32 pb-20 text-center">
        <h1 className="font-serif text-2xl font-bold text-[#2c2c2c]">Espace non trouvé</h1>
        <Link href="/espaces">
          <Button variant="outline" className="mt-6 uppercase tracking-widest text-xs">Retour aux espaces</Button>
        </Link>
      </div>
    );
  }

  const imgSrc = spaceImage(space);

  return (
    <div>
      <section className="relative h-[50vh] min-h-[350px] overflow-hidden">
        <div className="absolute inset-0">
          <OptimizedImage
            src={imgSrc}
            alt={`Illustration de ${shortSpaceName(space.name)} — espace beauté professionnel à louer à Vendeville`}
            className="h-full w-full object-cover"
            fetchPriority="high"
          />
          <div className="absolute inset-0 bg-black/40" />
        </div>
        <div className="relative flex h-full items-end pb-12">
          <div className="mx-auto max-w-5xl w-full px-6">
            <Link href="/espaces">
              <Button variant="ghost" size="sm" className="mb-4 text-white/80 hover:text-white hover:bg-white/10 uppercase tracking-widest text-[10px]" data-testid="button-back-spaces">
                <ArrowLeft className="mr-1 h-3 w-3" />
                Nos espaces
              </Button>
            </Link>
            <h1 className="font-serif text-3xl font-bold text-white sm:text-4xl lg:text-5xl" data-testid="text-space-detail-name">
              {shortSpaceName(space.name)}
            </h1>
            <div className="mt-4 flex flex-wrap gap-2">
              <Badge className="bg-white/20 text-white border-white/30 text-xs uppercase tracking-wider">
                <Maximize className="mr-1 h-3 w-3" />
                {space.surface} m²
              </Badge>
              <Badge className="bg-white/20 text-white border-white/30 text-xs uppercase tracking-wider">
                <Users className="mr-1 h-3 w-3" />
                {space.capacity}
              </Badge>
            </div>
          </div>
        </div>
      </section>

      <section className="py-20 bg-white">
        <div className="mx-auto max-w-5xl px-6">
          <PageBreadcrumbs />
          <p className="mb-8 text-sm text-[#666]">Location d’un espace professionnel beauté à Vendeville, près de Lille. Les équipements, usages et tarifs ci-dessous correspondent à cet espace.</p>
          <div className="grid gap-12 lg:grid-cols-5">
            <div className="lg:col-span-3">
              <p className="text-[#666] leading-[1.9] text-base" data-testid="text-space-detail-description">
                {space.description}
              </p>

              <div className="mt-12">
                <h2 className="font-serif text-sm font-medium uppercase tracking-[0.3em] text-primary">Équipements</h2>
                <div className="mx-auto mt-2 h-px w-12 bg-primary mb-6" style={{ marginLeft: 0 }} />
                <ul className="grid gap-3 sm:grid-cols-2">
                  {space.equipment.map((eq, i) => (
                    <li key={i} className="flex items-center gap-3 text-sm text-[#666]">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                      {eq}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-12">
                <h2 className="font-serif text-sm font-medium uppercase tracking-[0.3em] text-primary">Usages</h2>
                <div className="mt-2 h-px w-12 bg-primary mb-6" />
                <div className="flex flex-wrap gap-2">
                  {space.usageTypes.map((usage, i) => (
                    <Badge key={i} variant="outline" className="text-xs uppercase tracking-wider border-[#ddd] text-[#666]">{usage}</Badge>
                  ))}
                </div>
              </div>
            </div>

            <div className="lg:col-span-2">
              <Card className="sticky top-28 border border-[#eee] shadow-none">
                <CardContent className="p-8">
                  <h2 className="font-serif text-lg font-bold text-[#2c2c2c]">Tarifs</h2>
                  <div className="mt-6 space-y-2" data-testid="table-space-pricing">
                    <div className="flex items-center justify-between py-3 border-b border-[#eee]">
                      <span className="text-sm text-[#888]">½ journée</span>
                      <span className="text-base font-bold text-[#2c2c2c]">{Number(space.halfDayPrice).toLocaleString("fr-FR")} €</span>
                    </div>
                    <div className="flex items-center justify-between py-3 border-b border-[#eee]">
                      <span className="text-sm text-[#888]">Journée</span>
                      <span className="text-base font-bold text-[#2c2c2c]">{Number(space.dayPrice).toLocaleString("fr-FR")} €</span>
                    </div>
                    {space.price10h && (
                      <div className="flex items-center justify-between py-3 border-b border-[#eee]">
                        <span className="text-sm text-[#888]">Forfait 10 h</span>
                        <span className="text-base font-bold text-[#2c2c2c]">{Number(space.price10h).toLocaleString("fr-FR")} €</span>
                      </div>
                    )}
                    {space.price30h && (
                      <div className="flex items-center justify-between py-3 border-b border-[#eee]">
                        <span className="text-sm text-[#888]">Forfait 30 h</span>
                        <span className="text-base font-bold text-[#2c2c2c]">{Number(space.price30h).toLocaleString("fr-FR")} €</span>
                      </div>
                    )}
                    {space.price60h && (
                      <div className="flex items-center justify-between py-3 border-b border-[#eee]">
                        <span className="text-sm text-[#888]">Forfait 60 h</span>
                        <span className="text-base font-bold text-[#2c2c2c]">{Number(space.price60h).toLocaleString("fr-FR")} €</span>
                      </div>
                    )}
                    {space.price90h && (
                      <div className="flex items-center justify-between py-3 bg-[#f9f6f2] rounded-sm px-3 -mx-1">
                        <span className="text-sm font-medium text-primary">Forfait 90 h</span>
                        <span className="text-base font-bold text-primary">{Number(space.price90h).toLocaleString("fr-FR")} €</span>
                      </div>
                    )}
                  </div>
                  <Button asChild className="mt-8 h-auto w-full whitespace-normal py-3 text-center text-xs uppercase tracking-widest" size="lg" data-testid="button-reserve-space">
                    <Link href={rentalHref(space.id)}>
                      Demander ce créneau
                      <ArrowRight className="ml-2 h-3.5 w-3.5" />
                    </Link>
                  </Button>
                  <Link href={questionHref({ space: space.slug })} className="mt-4 block text-center text-sm font-medium underline">Poser une question</Link>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </section>
      <ReviewExcerpt kind="rental" item={space.id} />
      <PageFaq />
    </div>
  );
}
