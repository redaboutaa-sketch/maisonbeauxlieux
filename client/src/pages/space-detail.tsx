import { usePaymentConfig } from "@/components/payment";
import { requestPaymentText } from "@shared/payment-text";
import { useQuery } from "@tanstack/react-query";
import { useRoute, Link } from "wouter";
import { rentalHref, shortSpaceName } from "@shared/agenda";
import { questionHref } from "@shared/support";
import { ReviewExcerpt } from "@/components/reviews/public-reviews";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Space, Training } from "@shared/schema";
import { spaceImage, spaceImageAlt } from "@shared/seo";
import { PageBreadcrumbs, PageFaq } from "@/lib/page-seo";
import { Banner, CenteredTitle, container, GoldRule, primaryButton, secondaryButton } from "@/components/premium";
import { Simulator } from "@/components/simulator";
import { APP_URL } from "@shared/visibility";
import { euros, formatLabel, pricedFormats, useTarifs } from "@/lib/tarifs";
import { priceLabels, taxNotice } from "@shared/tarif";


import { useAudienceView } from "@/lib/audience";
import { PackShop } from "@/components/packs";
import { LandingLinks } from "@/components/landing-links";
import { ContactLinks } from "@/components/contact-links";
import { landingForTraining, landingPages, landingSpaces } from "@shared/landing-pages";

export default function SpaceDetail() {
  const payments = usePaymentConfig();
  const [, params] = useRoute("/espaces/:slug");
  const { data: space, isLoading } = useQuery<Space>({
    queryKey: ["/api/spaces", params?.slug],
    enabled: !!params?.slug,
  });
  const tarifs = useTarifs();
  const trainings = useQuery<Training[]>({ queryKey: ["/api/trainings"] });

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

  const name = shortSpaceName(space.name);
  const uses = landingPages.filter(p => (p.usage || p.equipment) && landingSpaces(p, [space]).length);
  const related = (trainings.data ?? []).filter(t => t.isActive && uses.some(p => p.path === landingForTraining(t.slug)));
  const heading = "font-serif text-[1.75rem] leading-tight text-mbl-ink";

  return (
    <div className="bg-mbl-ivory">
      <Banner image={spaceImage(space)} alt={spaceImageAlt(space, `${name}, espace beauté professionnel à louer à Vendeville`)} titleTestId="text-space-detail-name" title={name} above={<PageBreadcrumbs />}>
        <p className="mt-5 font-serif text-xl font-medium text-mbl-body">{space.surface} m² · {space.usageTypes.join(", ")}</p>
        <p className="mt-3 max-w-xl leading-relaxed text-mbl-body">Location d’un espace professionnel beauté à Vendeville, près de Lille.</p>
        <div className="mt-7 flex flex-col gap-3 sm:flex-row">
          <Link href={rentalHref(space.id)} className={primaryButton} data-testid="button-reserve-space-top">Demander un créneau</Link>
          <a href="#simulateur" className={secondaryButton}>Estimer mon coût</a>
        </div>
      </Banner>

      <section className="border-t border-mbl-line bg-white py-14 sm:py-16">
        <div className={`${container} grid gap-12 lg:grid-cols-[1.45fr_1fr] lg:gap-16`}>
          <div className="space-y-11">
            <p className="text-lg leading-relaxed text-mbl-body" data-testid="text-space-detail-description">{space.description}</p>
            <div>
              <h2 className={heading}>Équipements</h2><GoldRule className="mt-3" />
              <ul className="mt-5 grid gap-x-8 sm:grid-cols-2">{space.equipment.map(e => <li key={e} className="border-b border-mbl-line py-2.5 text-mbl-body">{e}</li>)}</ul>
            </div>
            <div>
              <h2 className={heading}>Activités prévues</h2><GoldRule className="mt-3" />
              <p className="mt-5 text-mbl-body">{space.usageTypes.join(", ")}.</p>
              <p className="mt-2 text-sm text-mbl-body">Votre pratique n’est pas citée ? <Link href={questionHref({ space: space.slug })} className="font-semibold text-mbl-ink underline decoration-mbl-gold underline-offset-4">Posez la question</Link> avant de réserver.</p>
            </div>
            <div>
              <h2 className={heading}>Conditions de réservation</h2><GoldRule className="mt-3" />
              <ul className="mt-5 space-y-2.5 text-mbl-body">
                {tarifs.data?.hours && <li><strong className="font-semibold text-mbl-ink">Horaires :</strong> {tarifs.data.hours}.</li>}
                <li><strong className="font-semibold text-mbl-ink">Disponibilités :</strong> elles s’affichent pour chaque jour dans <a href={APP_URL} className="font-semibold text-mbl-ink underline decoration-mbl-gold underline-offset-4">l’application</a>, et l’équipe confirme chaque créneau.</li>
                <li><strong className="font-semibold text-mbl-ink">Règlement :</strong> {requestPaymentText(payments.data?.settlement?.rental).short}</li>
                <li><strong className="font-semibold text-mbl-ink">Durée :</strong> l’installation et le nettoyage sont compris dans le créneau réservé.</li>
              </ul>
            </div>
          </div>
          <aside className="self-start rounded-xl border border-mbl-line bg-mbl-cream p-6 sm:p-8 lg:sticky lg:top-24">
            <h2 className={heading}>Tarifs</h2>
            <div className="mt-4 divide-y divide-mbl-beige" data-testid="table-space-pricing">
              {priceRows.map(({ label, amount, hint }) => <div key={label} className="flex items-center justify-between gap-3 py-3">
                <span className="text-sm text-mbl-body">{label}</span>
                <span className="text-right"><span className="block font-serif text-xl font-semibold text-mbl-ink">{amount}</span>{hint && <span className="block text-xs text-mbl-body">{hint}</span>}</span>
              </div>)}
            </div>
            {published?.seats && <p className="mt-4 text-sm text-mbl-body" data-testid="text-per-seat">Tarif horaire d’un <strong>poste individuel</strong>, et non de la privatisation de toute la salle.{published.seats.booking ? ` ${published.seats.count} postes : choisissez le nombre de postes lors de la demande.` : " La réservation de plusieurs postes simultanés n’est pas encore ouverte : l’équipe confirme les conditions."}</p>}
            <p className="mt-4 text-xs leading-relaxed text-mbl-body">{taxNotice(tarifs.data?.tax)}, sans supplément le week-end.</p>
            <Link href={rentalHref(space.id)} className={`${primaryButton} mt-6 w-full`} data-testid="button-reserve-space">Demander un créneau</Link>
            <Link href={questionHref({ space: space.slug, category: "visite" })} className={`${secondaryButton} mt-3 w-full`} data-testid="button-visit-space">Programmer une visite</Link>
          </aside>
        </div>
      </section>

      <section id="simulateur" className="scroll-mt-16 border-y border-mbl-line bg-mbl-sand/60 py-14 sm:py-16" aria-labelledby="simulator"><div className={container}>
        <CenteredTitle id="simulator">Estimez votre coût dans cet espace</CenteredTitle>
        <div className="mt-9"><Simulator spaceId={space.id} /></div>
      </div></section>
      <div className={`${container} scroll-mt-16 py-14`} id="packs"><PackShop spaceId={space.id} /></div>
      {related.length > 0 && <section className="border-t border-mbl-line bg-mbl-cream py-14" aria-labelledby="related"><div className={container}>
        <h2 id="related" className={heading}>Se former avant de s’installer ici</h2>
        <p className="mt-3 text-mbl-body">Ces formations préparent à des pratiques possibles dans cet espace.</p>
        <ul className="mt-5 flex flex-wrap gap-3">{related.map(t => <li key={t.id}><Link href={`/formations/${t.slug}`} className="inline-flex min-h-11 items-center rounded-md border border-mbl-beige bg-white px-4 text-sm font-semibold text-mbl-ink hover:border-mbl-gold">Formation {t.title}</Link></li>)}</ul>
      </div></section>}
      <div className={`${container} space-y-8 py-14`}><LandingLinks title="Cet espace convient aussi à votre recherche" paths={uses.map(p => p.path)} /><ContactLinks app /></div>
      <ReviewExcerpt kind="rental" item={space.id} />
      <PageFaq />
    </div>
  );
}
