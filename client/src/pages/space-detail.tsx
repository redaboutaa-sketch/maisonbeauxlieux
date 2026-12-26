import { usePaymentConfig } from "@/components/payment";
import { requestPaymentText } from "@shared/payment-text";
import { useQuery } from "@tanstack/react-query";
import { useRoute, Link } from "wouter";
import { rentalHref, shortSpaceName } from "@shared/agenda";
import { questionHref } from "@shared/support";
import { ReviewExcerpt } from "@/components/reviews/public-reviews";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowRight, Maximize, CheckCircle2, ArrowLeft } from "lucide-react";
import type { Space } from "@shared/schema";
import { spaceImage, spaceImageAlt } from "@shared/seo";
import { PageBreadcrumbs, PageFaq } from "@/lib/page-seo";
import { OptimizedImage } from "@/components/optimized-image";
import { euros, formatLabel, pricedFormats, useTarifs } from "@/lib/tarifs";
import { priceLabels, taxNotice } from "@shared/tarif";


import { useAudienceView } from "@/lib/audience";
import { PackShop } from "@/components/packs";
import { LandingLinks } from "@/components/landing-links";
import { ContactLinks } from "@/components/contact-links";
import { landingPages, landingSpaces } from "@shared/landing-pages";

export default function SpaceDetail() {
  const payments = usePaymentConfig();
  const [, params] = useRoute("/espaces/:slug");
  const { data: space, isLoading } = useQuery<Space>({
    queryKey: ["/api/spaces", params?.slug],
    enabled: !!params?.slug,
  });
  const tarifs = useTarifs();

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

  // Prix et durées servis par la grille commune ; à défaut (chargement), les prix du catalogue sans durée supposée.
  const published = space ? tarifs.data?.spaces.find(s => s.id === space.id) : undefined;
  // Régime (HT/TTC) et unité (par poste) servis par la grille : demi-journées, journées et packs restent TTC.
  type PriceRow = { label: string; amount: string; hint?: string | null };
  const priceRows: PriceRow[] = !space ? [] : published
    ? [...pricedFormats(published.formats).map(f => { const l = priceLabels(f, Boolean(published.seats)); return { label: formatLabel(f), amount: f.formula === "hour" ? `${l.amount} ${l.unit}` : l.amount!, hint: l.ttcHint }; }),
      ...published.packs.map(p => ({ label: `Pack ${p.hours} h`, amount: `${euros(p.price)} TTC` }))]
    : ([["Demi-journée", space.halfDayPrice], ["Journée", space.dayPrice], ["Pack 10 h", space.price10h], ["Pack 30 h", space.price30h], ["Pack 60 h", space.price60h], ["Pack 90 h", space.price90h]] as [string, string | null][])
      .filter((row): row is [string, string] => row[1] != null).map(([label, price]) => ({ label, amount: `${euros(price)} TTC` }));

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
            alt={spaceImageAlt(space, `Illustration de ${shortSpaceName(space.name)} — espace beauté professionnel à louer à Vendeville`)}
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
                    {priceRows.map(({ label, amount, hint }, i) => (
                      <div key={label} className={`flex items-center justify-between gap-3 py-3 ${i === priceRows.length - 1 ? "" : "border-b border-[#eee]"}`}>
                        <span className="text-sm text-[#888]">{label}</span>
                        <span className="text-right"><span className="block text-base font-bold text-[#2c2c2c]">{amount}</span>{hint && <span className="block text-xs text-[#888]">{hint}</span>}</span>
                      </div>
                    ))}
                  </div>
                  {published?.seats && <p className="mt-4 text-xs text-[#555]" data-testid="text-per-seat">Tarif horaire d’un <strong>poste individuel</strong>, et non de la privatisation de toute la salle.{published.seats.booking ? ` ${published.seats.count} postes : choisissez le nombre de postes lors de la demande.` : " La réservation de plusieurs postes simultanés n’est pas encore ouverte : l’équipe confirme les conditions."}</p>}
                  <p className="mt-4 text-xs text-[#888]">{taxNotice(tarifs.data?.tax)}, sans supplément le week-end. {requestPaymentText(payments.data?.settlement?.rental).short}</p>
                  <Button asChild className="mt-8 h-auto w-full whitespace-normal py-3 text-center text-xs uppercase tracking-widest" size="lg" data-testid="button-reserve-space">
                    <Link href={rentalHref(space.id)}>
                      Réserver mon espace
                      <ArrowRight className="ml-2 h-3.5 w-3.5" />
                    </Link>
                  </Button>
                  <Button asChild variant="outline" className="mt-3 h-auto w-full whitespace-normal border-mbl-gold py-3 text-center text-xs uppercase tracking-widest text-mbl-gold-dark" size="lg" data-testid="button-visit-space">
                    <Link href={questionHref({ space: space.slug, category: "visite" })}>Programmer une visite</Link>
                  </Button>
                  <Link href={questionHref({ space: space.slug })} className="mt-4 block text-center text-sm font-medium underline">Poser une question</Link>
                </CardContent>
              </Card>
            </div>
          </div>
          <div className="mt-14" id="packs"><PackShop spaceId={space.id} /></div>
        </div>
      </section>
      <div className="mx-auto max-w-5xl space-y-8 px-6 pb-14"><LandingLinks title="Cet espace convient aussi à votre recherche" paths={landingPages.filter(p => (p.usage || p.equipment) && landingSpaces(p, [space]).length).map(p => p.path)} /><ContactLinks app /></div>
      <ReviewExcerpt kind="rental" item={space.id} />
      <PageFaq />
    </div>
  );
}
