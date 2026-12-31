import { GoogleReviews } from "@/components/google-reviews";
import { OfferStrip } from "@/components/offer";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { rentalHref, shortSpaceName } from "@shared/agenda";
import { Skeleton } from "@/components/ui/skeleton";
import type { Space } from "@shared/schema";
import { spaceImage, spaceImageAlt } from "@shared/seo";
import { placeAlt } from "@shared/images";
import { PageBreadcrumbs, PageFaq } from "@/lib/page-seo";
import { Banner, CenteredTitle, container, primaryButton, secondaryButton } from "@/components/premium";
import { Simulator } from "@/components/simulator";
import { OptimizedImage } from "@/components/optimized-image";
import { fromPrice, priceLabels, taxNotice } from "@shared/tarif";
import { euros, useTarifs } from "@/lib/tarifs";
import { LandingLinks } from "@/components/landing-links";
import { ContactLinks } from "@/components/contact-links";


function SpaceCard({ space }: { space: Space }) {
  const imgSrc = spaceImage(space);
  const name = shortSpaceName(space.name);
  // Prix « à partir de » : formule publiée la moins chère, avec son unité (grille servie par /api/tarifs).
  const tarifs = useTarifs();
  const published = tarifs.data?.spaces.find(s => s.id === space.id);
  const from = published ? fromPrice(published.formats) : null;
  // Libellés servis par la grille (régime HT/TTC, unité par poste) : aucune mention codée en dur.
  const label = from ? priceLabels({ formula: from.unit === "heure" ? "hour" : from.unit === "demi-journée" ? "half_day" : "full_day", price: from.price, taxes: from.taxes, priceTtc: from.priceTtc }, Boolean(published?.seats)) : null;

  return (
    <article className="flex min-w-0 flex-col" data-testid={`card-space-${space.id}`}>
      <Link href={`/espaces/${space.slug}`} className="group block overflow-hidden rounded-xl bg-mbl-sand" tabIndex={-1} aria-hidden>
        <OptimizedImage src={imgSrc} alt={spaceImageAlt(space, `${name}, espace beauté à louer à Vendeville`)} className="aspect-[4/3] w-full scale-[1.05] object-cover" loading="lazy" sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw" />
      </Link>
      <div className="flex flex-1 flex-col pt-5">
        <div className="flex items-baseline justify-between gap-3"><h2 className="font-serif text-[1.75rem] leading-tight text-mbl-ink" data-testid={`text-space-name-${space.id}`}><Link href={`/espaces/${space.slug}`} className="hover:text-mbl-gold-dark">{name}</Link></h2><span className="text-sm text-mbl-body">{space.surface} m²</span></div>
        <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-mbl-body">{space.description}</p>
        <p className="mt-3 text-sm text-mbl-body"><span className="font-semibold text-mbl-ink">Activités :</span> {space.usageTypes.join(", ")}</p>
        {label && <div className="mt-3 border-t border-mbl-line pt-3 text-mbl-ink" data-testid={`text-space-price-${space.id}`}>
          <p>{from!.unit === "heure" ? "" : "À partir de "}<strong className="text-lg">{label.amount}</strong> {label.unit}{label.ttcHint && <span className="text-sm text-mbl-body"> · {label.ttcHint}</span>}</p>
          {published?.seats && from!.unit === "heure" && <p className="text-xs text-mbl-body" data-testid={`text-space-per-seat-${space.id}`}>Prix d’un poste. Demi-journée, journée et packs : salle entière.</p>}
        </div>}
        <div className="mt-auto flex flex-wrap gap-3 pt-5">
          <Link href={rentalHref(space.id)} className={`${primaryButton} !px-5`} data-testid={`button-space-reserve-${space.id}`}>Demander un créneau</Link>
          <Link href={`/espaces/${space.slug}`} className={`${secondaryButton} !px-5`} aria-label={`Découvrir l’${name}`} data-testid={`button-space-detail-${space.id}`}>Découvrir</Link>
        </div>
      </div>
    </article>
  );
}

/** Comparateur : surface, usages, équipements et prix publiés, sans aucune valeur recopiée. */
function SpaceComparison({ spaces }: { spaces: Space[] }) {
  const tarifs = useTarifs();
  const price = (s: Space, formula: string) => {
    const published = tarifs.data?.spaces.find(x => x.id === s.id);
    const f = published?.formats.find(x => x.formula === formula && x.price != null);
    return f ? `${euros(f.price!)} ${f.taxes ?? "TTC"}${formula === "hour" && published?.seats ? " / poste" : ""}${formula !== "hour" && published?.seats ? ", salle entière" : ""}` : "—";
  };
  const rows: [string, (s: Space) => React.ReactNode][] = [
    ["Surface", s => `${s.surface} m²`], ["Activités", s => s.usageTypes.join(", ")], ["Équipements", s => <ul className="space-y-1">{s.equipment.map(e => <li key={e}>{e}</li>)}</ul>],
    ["À l’heure", s => price(s, "hour")], ["Demi-journée", s => price(s, "half_day")], ["Journée", s => price(s, "full_day")],
    ["", s => <Link href={rentalHref(s.id)} className="inline-flex min-h-11 items-center font-semibold text-mbl-ink underline decoration-mbl-gold underline-offset-4" aria-label={`Demander un créneau, ${shortSpaceName(s.name)}`}>Demander un créneau</Link>],
  ];
  return <section id="comparer" className="scroll-mt-20 border-y border-mbl-line bg-mbl-cream py-14 sm:py-16" aria-labelledby="compare">
    <div className={container}>
      <CenteredTitle id="compare" lead={`${taxNotice(tarifs.data?.tax)}.`}>Comparer les espaces</CenteredTitle>
      <div className="mt-9 overflow-x-auto rounded-xl border border-mbl-line bg-white" tabIndex={0} role="region" aria-label="Tableau comparatif des espaces">
        <table className="w-full min-w-[64rem] table-fixed text-left text-sm" data-testid="table-compare">
          <thead><tr className="border-b border-mbl-line bg-mbl-sand"><th scope="col" className="sticky left-0 w-32 bg-mbl-sand p-4"><span className="sr-only">Critère</span></th>{spaces.map(s => <th key={s.id} scope="col" className="p-4 font-serif text-xl font-semibold text-mbl-ink"><Link href={`/espaces/${s.slug}`} className="hover:underline">{shortSpaceName(s.name)}</Link></th>)}</tr></thead>
          <tbody className="divide-y divide-mbl-line">{rows.map(([label, cell]) => <tr key={label}><th scope="row" className="sticky left-0 bg-white p-4 align-top font-semibold text-mbl-ink">{label || <span className="sr-only">Demande</span>}</th>{spaces.map(s => <td key={s.id} className="p-4 align-top text-mbl-body">{cell(s)}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </div>
  </section>;
}

export default function Espaces() {
  const { data: spaces, isLoading } = useQuery<Space[]>({
    queryKey: ["/api/spaces"],
  });

  return (
    <div>
      <Banner image="/images/lieu-equilibre.webp" alt={placeAlt("equilibre")} titleTestId="text-spaces-title" title="Cabines beauté près de Lille" above={<PageBreadcrumbs />}>
        <p className="mt-5 max-w-xl text-lg leading-relaxed text-mbl-body">À Vendeville, des cabines et espaces pré-équipés pour les professionnels de la beauté et du bien-être. Consultez les équipements et tarifs de chaque espace.</p>
        <div className="mt-7 flex flex-col gap-3 sm:flex-row"><Link href={rentalHref()} className={primaryButton}>Demander un créneau</Link><a href="#comparer" className={secondaryButton}>Comparer les espaces</a></div>
        <GoogleReviews variant="compact" page="espaces" className="mt-4" />
      </Banner>
      <OfferStrip />

      <section className="mx-auto max-w-7xl px-6 py-20 sm:px-8 lg:px-10">
        {isLoading ? (
          <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i}>
                <Skeleton className="aspect-[4/3]" />
                <div className="pt-6 space-y-3">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-6 w-40" />
                  <Skeleton className="h-4 w-full" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-3" data-testid="grid-spaces">
            {[...(spaces ?? [])].sort((a, b) => Number(a.halfDayPrice) - Number(b.halfDayPrice)).map((space) => (
              <SpaceCard key={space.id} space={space} />
            ))}
          </div>
        )}
      </section>
      {!!spaces?.length && <SpaceComparison spaces={[...spaces].sort((a, b) => Number(a.halfDayPrice) - Number(b.halfDayPrice))} />}
      <section className="py-14 sm:py-16" aria-labelledby="simulator"><div className={container}>
        <CenteredTitle id="simulator" lead="Comparez l’heure, la demi-journée, la journée et les packs pour votre rythme, au tarif en vigueur.">Estimez le coût de votre location</CenteredTitle>
        <div className="mt-9"><Simulator /></div>
      </div></section>
      <section className="bg-mbl-cream py-14"><div className="mx-auto max-w-7xl space-y-10 px-6 sm:px-8 lg:px-10"><LandingLinks title="Trouver un espace selon votre activité" /><ContactLinks app /></div></section>
      <PageFaq />
    </div>
  );
}
