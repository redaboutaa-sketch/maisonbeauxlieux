import { GoogleReviews } from "@/components/google-reviews";
import { OfferStrip } from "@/components/offer";
import { placeAlt } from "@shared/images";
import { Banner, CenteredTitle, container } from "@/components/premium";
import { Simulator } from "@/components/simulator";
import { PageBreadcrumbs, PageFaq } from "@/lib/page-seo";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { rentalHref, shortSpaceName } from "@shared/agenda";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowRight, CheckCircle2, Clock, Info } from "lucide-react";
import type { Training } from "@shared/schema";
import { useSiteContent } from "@/lib/site-content";
import { TrainingPrice } from "@/components/training-price";
import { euros, formatLabel, useTarifs } from "@/lib/tarifs";
import { PackShop } from "@/components/packs";
import { priceLabels, priceScope, taxNotice, type TarifFormat } from "@shared/tarif";

/** Cellule mobile : « 20 € HT / heure / poste · soit 24 € TTC » (régime et unité servis par la grille). */
function cellText(f: TarifFormat, perSeat: boolean) {
  const l = priceLabels(f, perSeat);
  return `${l.amount}${f.formula === "hour" ? ` ${l.unit}` : ""}${l.ttcHint ? ` · ${l.ttcHint}` : ""}${perSeat && f.formula !== "hour" ? " · salle entière" : ""}`;
}

/** Affichage mobile des grilles : une carte par espace, montants lisibles sans défilement horizontal. */
function PriceCards({ rows, testId }: { testId: string; rows: { key: string; name: string; sub?: string; cells: { label: string; value: string }[] }[] }) {
  return <ul className="space-y-3 sm:hidden" data-testid={testId}>
    {rows.map(row => <li key={row.key} className="rounded-sm border border-mbl-line p-4">
      <p className="font-medium text-mbl-ink">{row.name}{row.sub && <span className="ml-2 text-[11px] text-mbl-body">{row.sub}</span>}</p>
      <dl className={`mt-3 grid gap-2 ${row.cells.length > 3 ? "grid-cols-2" : "grid-cols-3"}`}>
        {row.cells.map(cell => <div key={cell.label} className="rounded-sm bg-mbl-ivory px-2 py-2 text-center">
          <dt className="text-[11px] leading-tight text-mbl-body">{cell.label}</dt>
          <dd className="mt-1 font-bold text-mbl-ink">{cell.value}</dd>
        </div>)}
      </dl>
    </li>)}
  </ul>;
}

export default function Tarifs() {
  const { c } = useSiteContent();

  const formationTarifs = [
    { label: c("tarifs", "f0_label", "½ journée"), price: c("tarifs", "f0_price", "90"), unit: c("tarifs", "f0_unit", "") },
    { label: c("tarifs", "f1_label", "Journée"),   price: c("tarifs", "f1_price", "180"), unit: c("tarifs", "f1_unit", "/ jour") },
    { label: c("tarifs", "f2_label", "2 jours"),   price: c("tarifs", "f2_price", "170"), unit: c("tarifs", "f2_unit", "/ jour") },
    { label: c("tarifs", "f3_label", "5 jours"),   price: c("tarifs", "f3_price", "130"), unit: c("tarifs", "f3_unit", "/ jour") },
    { label: c("tarifs", "f4_label", "7 jours"),   price: c("tarifs", "f4_price", "120"), unit: c("tarifs", "f4_unit", "/ jour") },
  ];

  const included = [
    c("tarifs", "included_0", "Connexion WiFi haut débit"),
    c("tarifs", "included_1", "Accès à la kitchenette partagée"),
    c("tarifs", "included_2", "Environnement propre et entretenu"),
  ];

  const options = [
    { label: c("tarifs", "opt0_label", "Location de serviettes (lot de 3)"), price: c("tarifs", "opt0_price", "3€ / jour") },
    { label: c("tarifs", "opt1_label", "Location de casier sécurisé"),        price: c("tarifs", "opt1_price", "2€ / jour") },
  ];

  const { data: trainings, isLoading: trainingsLoading } = useQuery<Training[]>({
    queryKey: ["/api/trainings"],
  });
  const tarifs = useTarifs();
  const sortedSpaces = [...(tarifs.data?.spaces ?? [])].sort((a, b) => {
    const min = (s: typeof a) => Math.min(...s.formats.filter(f => f.price != null).map(f => Number(f.price)), Infinity);
    return min(a) - min(b) || a.id - b.id;
  });
  // Colonnes « Location à la carte » : formules publiées ; durée dans l'en-tête quand elle est identique pour tous les espaces.
  const rentalColumns = (["hour", "half_day", "full_day"] as const).flatMap(formula => {
    const all = sortedSpaces.flatMap(s => s.formats.filter(f => f.formula === formula && f.price != null));
    if (!all.length) return [];
    const labels = new Set(all.map(formatLabel));
    const mixed = labels.size > 1;
    return [{ formula, mixed, label: mixed ? (formula === "hour" ? "À l’heure" : formula === "half_day" ? "Demi-journée" : "Journée") : Array.from(labels)[0].replace(" · ", " — ") }];
  });
  const packHours = Array.from(new Set(sortedSpaces.flatMap(s => s.packs.map(p => p.hours)))).sort((a, b) => a - b);
  const conditions = [
    // Régime réel servi par le serveur : la mention éditoriale ne peut pas contredire des tarifs horaires HT.
    tarifs.data?.tax?.hourlyHt ? `${taxNotice(tarifs.data.tax)}, aucun supplément le week-end` : c("tarifs", "cond_0", "Montants TTC, aucun supplément le week-end"),
    c("tarifs", "cond_1", "Sans engagement mensuel ni frais d’inscription"),
    c("tarifs", "cond_2", "Eau, électricité et Wi-Fi inclus"),
    c("tarifs", "cond_3", "Demande en ligne (site ou application), confirmée par l’équipe : aucun paiement à l’envoi, règlement après confirmation"),
  ];

  return (
    <div>
      <Banner image="/images/lieu-elegance.webp" alt={placeAlt("elegance")} titleTestId="text-tarifs-title" title="Nos tarifs" above={<PageBreadcrumbs />}>
        <p className="mt-5 max-w-xl text-lg leading-relaxed text-mbl-body">Des prix clairs, sans surprise, adaptés à votre rythme d’activité.</p>
        <nav aria-label="Dans cette page" className="mt-6 flex flex-wrap gap-x-6 gap-y-1 text-sm font-semibold text-mbl-ink">{[["#location", "Location d’espaces"], ["#acheter-un-pack", "Packs d’heures"], ["#simulateur", "Simulateur"], ["#formations", "Formations"]].map(([href, label]) => <a key={href} href={href} className="inline-flex min-h-11 items-center underline decoration-mbl-gold decoration-2 underline-offset-8">{label}</a>)}</nav>
        <GoogleReviews variant="compact" page="tarifs" className="mt-4" />
      </Banner>
      <OfferStrip />

      <section id="location" className="scroll-mt-16 py-16 bg-white">
        <div className="mx-auto max-w-6xl px-6">
          <div className="mb-10">
            <h2 className="font-serif text-[2rem] leading-tight text-mbl-ink sm:text-[2.4rem]">Location à la carte</h2>
            <p className="mt-3 text-sm text-mbl-body max-w-2xl">{tarifs.data?.tax?.hourlyHt ? taxNotice(tarifs.data.tax) : "Tous les montants sont TTC"}, sans supplément le week-end.{sortedSpaces.some(sp => sp.seats) ? ` ${sortedSpaces.filter(sp => sp.seats).map(sp => shortSpaceName(sp.name)).join(" et ")} : à l’heure, le prix est celui d’un poste ; la demi-journée, la journée et les packs réservent la salle entière.` : ""} Les formules demi-journée et journée correspondent à des heures consécutives sur un créneau choisi dans les horaires d’ouverture.{tarifs.data?.hours ? <> Horaires : {tarifs.data.hours}.</> : null}</p>
          </div>

          {tarifs.isLoading ? (
            <div className="space-y-3">{[1,2,3,4,5].map(i => <Skeleton key={i} className="h-14" />)}</div>
          ) : !tarifs.data ? (
            <p className="text-sm text-mbl-body" role="status">Les tarifs sont momentanément indisponibles. <Link href="/contact" className="text-primary underline">Contactez l’équipe.</Link></p>
          ) : (
            <>
              {/* Mobile : une carte par espace ; écrans plus larges : tableau (défilement local, jamais sur toute la page). */}
              <PriceCards testId="cards-location-tarifs" rows={sortedSpaces.map(space => ({ key: space.slug, name: shortSpaceName(space.name), sub: `${space.surface} m²`,
                cells: rentalColumns.map(col => { const f = space.formats.find(x => x.formula === col.formula && x.price != null); return { label: f ? formatLabel(f) : col.label, value: f ? cellText(f, Boolean(space.seats)) : "—" }; }) }))} />
              <div className="hidden overflow-x-auto sm:block" data-testid="table-location-tarifs">
                <table className="w-full min-w-[520px] text-sm">
                  <caption className="sr-only">Location à la carte, {tarifs.data?.tax?.hourlyHt ? "tarifs horaires HT, autres formules TTC" : "montants TTC"}</caption>
                  <thead>
                    <tr className="border-b border-mbl-line">
                      <th scope="col" className="text-left py-3 pr-4 text-[10px] uppercase tracking-[0.2em] text-mbl-body font-semibold w-44">Espace</th>
                      {rentalColumns.map(col => <th key={col.formula} scope="col" className="text-right py-3 px-3 text-[10px] uppercase tracking-[0.2em] text-mbl-body font-semibold">{col.label}</th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-mbl-line">
                    {sortedSpaces.map((space, i) => (
                      <tr key={space.id} className={i % 2 === 0 ? "" : "bg-mbl-ivory"} data-testid={`row-location-${space.slug}`}>
                        <th scope="row" className="py-4 pr-4 text-left font-normal">
                          <Link href={`/espaces/${space.slug}`}>
                            <span className="font-medium text-mbl-ink hover:text-primary transition-colors cursor-pointer leading-tight">{shortSpaceName(space.name)}</span>
                          </Link>
                          <span className="block text-[11px] text-mbl-body">{space.surface} m²</span>
                        </th>
                        {rentalColumns.map(col => {
                          const f = space.formats.find(x => x.formula === col.formula && x.price != null);
                          return <td key={col.formula} className="py-4 px-3 text-right font-bold text-mbl-ink" data-testid={`price-${space.slug}-${col.formula}`}>
                            {f ? <>{euros(f.price!)} <span className="text-[11px] font-normal text-mbl-body">{f.taxes ?? "TTC"}{f.formula === "hour" && space.seats ? " / poste" : ""}</span>{f.formula !== "hour" && space.seats && <span className="block text-[11px] font-normal text-mbl-body">salle entière</span>}{priceLabels(f).ttcHint && <span className="block text-[11px] font-normal text-mbl-body">{priceLabels(f).ttcHint}</span>}</> : "—"}{f && col.mixed ? <span className="block text-[11px] font-normal text-mbl-body">{formatLabel(f)}</span> : null}
                          </td>;
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <h2 className="mt-14 font-serif text-2xl font-bold text-mbl-ink" data-testid="title-packs">Packs d’heures prépayés</h2>
              <p className="mt-2 mb-6 text-sm text-mbl-body max-w-2xl">Montants TTC. Les heures d’un pack s’utilisent dans l’espace choisi ; la durée de validité appliquée est indiquée sur chaque pack ci-dessous.</p>
              <PriceCards testId="cards-packs-tarifs" rows={sortedSpaces.map(space => ({ key: space.slug, name: shortSpaceName(space.name), sub: priceScope(space.seats, "pack") ?? undefined,
                cells: packHours.map(h => { const p = space.packs.find(x => x.hours === h); return { label: `Pack ${h} h`, value: p ? euros(p.price) : "—" }; }) }))} />
              <div className="hidden overflow-x-auto sm:block" data-testid="table-packs-tarifs">
                <table className="w-full min-w-[520px] text-sm">
                  <caption className="sr-only">Packs d’heures prépayés, montants TTC</caption>
                  <thead>
                    <tr className="border-b border-mbl-line">
                      <th scope="col" className="text-left py-3 pr-4 text-[10px] uppercase tracking-[0.2em] text-mbl-body font-semibold w-44">Espace</th>
                      {packHours.map(h => <th key={h} scope="col" className="text-right py-3 px-3 text-[10px] uppercase tracking-[0.2em] text-mbl-body font-semibold">Pack {h} h</th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-mbl-line">
                    {sortedSpaces.map((space, i) => (
                      <tr key={space.id} className={i % 2 === 0 ? "" : "bg-mbl-ivory"} data-testid={`row-packs-${space.slug}`}>
                        <th scope="row" className="py-4 pr-4 text-left font-medium text-mbl-ink">{shortSpaceName(space.name)}{space.seats && <span className="block text-[11px] font-normal text-mbl-body">salle entière</span>}</th>
                        {packHours.map(h => {
                          const p = space.packs.find(x => x.hours === h);
                          return <td key={h} className="py-4 px-3 text-right font-bold text-mbl-ink" data-testid={`price-${space.slug}-pack${h}`}>{p ? euros(p.price) : "—"}</td>;
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-10" id="acheter-un-pack"><PackShop /></div>
              <ul className="mt-8 grid gap-2 text-sm text-mbl-body sm:grid-cols-2" data-testid="list-conditions">
                {conditions.map((item, i) => <li key={i} className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />{item}</li>)}
              </ul>
            </>
          )}

          <div className="mt-10 grid gap-16 lg:grid-cols-2">
            <div>
              <div className="mb-6">
                <h3 className="font-serif text-xl font-bold text-mbl-ink">Formations en espace</h3>
                <p className="mt-2 text-sm text-mbl-body">Pour les formateurs utilisant nos espaces pour dispenser des formations professionnelles.</p>
              </div>
              <div className="divide-y divide-mbl-line" data-testid="table-formation-tarifs">
                {formationTarifs.map((t, i) => (
                  <div key={i} className="flex items-center justify-between py-4" data-testid={`row-formation-${i}`}>
                    <span className="text-sm font-medium text-mbl-body">{t.label}</span>
                    <div className="text-right">
                      <span className="text-lg font-bold text-mbl-ink">{t.price} €</span>
                      {t.unit && <span className="ml-1 text-xs text-mbl-body">{t.unit}</span>}
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-8 flex gap-3 flex-wrap">
                <Link href={rentalHref()}>
                  <Button className="font-serif text-base font-semibold" data-testid="button-prestation-reserve">
                    Demander un créneau
                    <ArrowRight className="ml-2 h-3.5 w-3.5" />
                  </Button>
                </Link>
                <Link href="/contact">
                  <Button variant="outline" className="font-serif text-base font-semibold" data-testid="button-formation-contact">
                    Nous contacter
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="py-16 bg-mbl-cream">
        <div className="mx-auto max-w-5xl px-6">
          <div className="grid gap-10 md:grid-cols-2">
            <div>
              <h3 className="font-serif text-[2rem] leading-tight text-mbl-ink mb-4">Inclus dans chaque réservation</h3>
              <div className="space-y-3">
                {included.map((item, i) => (
                  <div key={i} className="flex items-center gap-3 text-sm text-mbl-body" data-testid={`item-included-${i}`}>
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h3 className="font-serif text-xs font-medium uppercase tracking-[0.25em] text-mbl-body mb-4">Options disponibles</h3>
              <div className="space-y-3">
                {options.map((opt, i) => (
                  <div key={i} className="flex items-center justify-between text-sm" data-testid={`item-option-${i}`}>
                    <div className="flex items-center gap-2.5 text-mbl-body">
                      <Info className="h-3.5 w-3.5 shrink-0 text-mbl-body" />
                      {opt.label}
                    </div>
                    <span className="text-mbl-body font-medium">{opt.price}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="simulateur" className="scroll-mt-16 border-y border-mbl-line bg-mbl-sand/60 py-14 sm:py-16" aria-labelledby="simulator"><div className={container}>
        <CenteredTitle id="simulator" lead="Le simulateur applique la grille ci-dessus à votre rythme.">Quelle formule vous revient le moins cher ?</CenteredTitle>
        <div className="mt-9"><Simulator /></div>
      </div></section>

      <section id="formations" className="scroll-mt-16 py-16 bg-white">
        <div className="mx-auto max-w-5xl px-6">
          <div className="text-center mb-14">
            <h2 className="font-serif text-[2rem] leading-tight text-mbl-ink">Tarifs de formation</h2>
            <div className="mx-auto mt-3 h-px w-16 bg-primary" />
            <p className="mt-5 text-mbl-body max-w-xl mx-auto text-sm">
              Les tarifs en fonds propres sont présentés ci-dessous. Pour un autre mode de financement, demandez un devis et une confirmation de l’éligibilité de la formation à votre dispositif.
            </p>
          </div>

          {trainingsLoading ? (
            <div className="space-y-4">
              {[1, 2, 3, 4, 5].map(i => (
                <Skeleton key={i} className="h-20" />
              ))}
            </div>
          ) : (
            <div className="divide-y divide-mbl-line" data-testid="table-trainings-tarifs">
              <div className="hidden md:grid md:grid-cols-12 pb-3 mb-1">
                <div className="col-span-6">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-mbl-body">Formation</span>
                </div>
                <div className="col-span-2 text-center">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-mbl-body">Durée</span>
                </div>
                <div className="col-span-2 text-right">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-mbl-body">Fonds propres</span>
                </div>
                <div className="col-span-2 text-right">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-mbl-body">Renseignements</span>
                </div>
              </div>
              {trainings?.map((training) => (
                <div key={training.id} className="py-5" data-testid={`row-training-tarif-${training.id}`}>
                  <div className="md:grid md:grid-cols-12 md:items-center gap-4">
                    <div className="md:col-span-6">
                      <Link href={`/formations/${training.slug}`}>
                        <span className="font-medium text-mbl-ink hover:text-primary transition-colors cursor-pointer text-sm leading-tight">
                          {training.title}
                        </span>
                      </Link>
                    </div>
                    <div className="md:col-span-2 md:text-center mt-1 md:mt-0">
                      <div className="flex items-center gap-1 md:justify-center">
                        {training.duration && training.duration !== "À définir" && <>
                          <Clock className="h-3 w-3 text-mbl-body" />
                          <span className="text-xs text-mbl-body">{training.duration}</span>
                        </>}
                      </div>
                    </div>
                    <div className="md:col-span-2 md:text-right mt-2 md:mt-0 flex items-center gap-3 md:block">
                      <span className="text-xs text-mbl-body md:hidden">Fonds propres :</span>
                      <span className="font-bold text-mbl-ink"><TrainingPrice training={training} /></span>
                    </div>
                    <div className="md:col-span-2 md:text-right mt-1 md:mt-0 flex items-center gap-3 md:block">
                      <Link href="/contact" className="text-xs text-primary underline underline-offset-2">Demander un devis</Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="mt-12 p-6 bg-mbl-cream text-sm text-mbl-body leading-relaxed">
            <p className="font-medium text-mbl-ink mb-2 uppercase tracking-wide text-xs">Projet de financement</p>
            <p>L’éligibilité au CPF, à un OPCO, au FAFCEA ou à l’AIF doit être confirmée pour la formation choisie et votre situation. Une certification qualité de l’organisme ne suffit pas à établir cette éligibilité. <Link href="/contact" className="text-primary underline">Contactez l’équipe avant votre inscription.</Link></p>
          </div>

          <div className="mt-10 text-center">
            <Link href="/formations">
              <Button className="font-serif text-base font-semibold px-8" data-testid="button-tarifs-formations">
                Voir toutes les formations
                <ArrowRight className="ml-2 h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      </section>
      <PageFaq />
    </div>
  );
}
