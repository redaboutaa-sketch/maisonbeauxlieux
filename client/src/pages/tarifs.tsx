import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { rentalHref, shortSpaceName } from "@shared/agenda";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowRight, CheckCircle2, Clock, Info } from "lucide-react";
import type { Training, Space } from "@shared/schema";
import { useSiteContent } from "@/lib/site-content";
import { OptimizedImage } from "@/components/optimized-image";
import { TrainingPrice } from "@/components/training-price";

function fmt(val: string | null | undefined) {
  if (!val) return "—";
  return Number(val).toLocaleString("fr-FR") + " €";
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
  const { data: spaces, isLoading: spacesLoading } = useQuery<Space[]>({
    queryKey: ["/api/spaces"],
  });

  return (
    <div>
      <section className="relative h-[60vh] min-h-[400px] overflow-hidden">
        <div className="absolute inset-0">
          <OptimizedImage
            src="/images/section-studio.png"
            alt="Tarifs location espace beauté et formations esthétique — Maison Beauxlieux Vendeville"
            className="h-full w-full object-cover"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-black/45" />
        </div>
        <div className="relative flex h-full items-center justify-center text-center">
          <div className="max-w-3xl px-6">
            <h1 className="font-serif text-4xl font-bold tracking-wide text-white uppercase sm:text-5xl lg:text-6xl" data-testid="text-tarifs-title">
              Nos tarifs
            </h1>
            <p className="mt-6 text-lg text-white/80">
              Des prix clairs, sans surprise, adaptés à votre rythme d'activité.
            </p>
          </div>
        </div>
      </section>

      <section className="py-24 bg-white">
        <div className="mx-auto max-w-6xl px-6">
          <div className="mb-10">
            <p className="font-serif text-xs font-medium uppercase tracking-[0.3em] text-primary">I. Location d'espaces</p>
            <div className="mt-3 h-px w-16 bg-primary" />
            <h2 className="mt-5 font-serif text-3xl font-bold text-[#2c2c2c]">Tarifs par espace</h2>
            <p className="mt-3 text-sm text-[#888] max-w-xl">Chaque espace dispose de tarifs adaptés à sa superficie. Les forfaits en heures sont valables 12 mois calendaires à compter de leur achat validé.</p>
          </div>

          {spacesLoading ? (
            <div className="space-y-3">{[1,2,3,4,5].map(i => <Skeleton key={i} className="h-14" />)}</div>
          ) : (
            <div className="overflow-x-auto" data-testid="table-prestation-tarifs">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#e8e2dc]">
                    <th className="text-left py-3 pr-4 text-[10px] uppercase tracking-[0.2em] text-[#bbb] font-semibold w-44">Espace</th>
                    <th className="text-right py-3 px-3 text-[10px] uppercase tracking-[0.2em] text-[#bbb] font-semibold">½ journée</th>
                    <th className="text-right py-3 px-3 text-[10px] uppercase tracking-[0.2em] text-[#bbb] font-semibold">Journée</th>
                    <th className="text-right py-3 px-3 text-[10px] uppercase tracking-[0.2em] text-[#bbb] font-semibold">10 h</th>
                    <th className="text-right py-3 px-3 text-[10px] uppercase tracking-[0.2em] text-[#bbb] font-semibold">30 h</th>
                    <th className="text-right py-3 px-3 text-[10px] uppercase tracking-[0.2em] text-[#bbb] font-semibold">60 h</th>
                    <th className="text-right py-3 pl-3 text-[10px] uppercase tracking-[0.2em] text-primary/60 font-semibold">90 h</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0ebe6]">
                  {[...(spaces ?? [])].sort((a, b) => Number(a.halfDayPrice) - Number(b.halfDayPrice)).map((space, i) => (
                    <tr key={space.id} className={i % 2 === 0 ? "" : "bg-[#fdfaf7]"} data-testid={`row-prestation-${space.id}`}>
                      <td className="py-4 pr-4">
                        <Link href={`/espaces/${space.slug}`}>
                          <span className="font-medium text-[#2c2c2c] hover:text-primary transition-colors cursor-pointer leading-tight">
                            {shortSpaceName(space.name)}
                          </span>
                        </Link>
                        <span className="block text-[11px] text-[#bbb]">{space.surface} m²</span>
                      </td>
                      <td className="py-4 px-3 text-right font-bold text-[#2c2c2c]">{fmt(space.halfDayPrice)}</td>
                      <td className="py-4 px-3 text-right font-bold text-[#2c2c2c]">{fmt(space.dayPrice)}</td>
                      <td className="py-4 px-3 text-right font-bold text-[#2c2c2c]">{fmt(space.price10h)}</td>
                      <td className="py-4 px-3 text-right font-bold text-[#2c2c2c]">{fmt(space.price30h)}</td>
                      <td className="py-4 px-3 text-right font-bold text-[#2c2c2c]">{fmt(space.price60h)}</td>
                      <td className="py-4 pl-3 text-right font-bold text-primary">{fmt(space.price90h)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-10 grid gap-16 lg:grid-cols-2">
            <div>
              <div className="mb-6">
                <h3 className="font-serif text-xl font-bold text-[#2c2c2c]">Formations en espace</h3>
                <p className="mt-2 text-sm text-[#888]">Pour les formateurs utilisant nos espaces pour dispenser des formations professionnelles.</p>
              </div>
              <div className="divide-y divide-[#f0ebe6]" data-testid="table-formation-tarifs">
                {formationTarifs.map((t, i) => (
                  <div key={i} className="flex items-center justify-between py-4" data-testid={`row-formation-${i}`}>
                    <span className="text-sm font-medium text-[#444]">{t.label}</span>
                    <div className="text-right">
                      <span className="text-lg font-bold text-[#2c2c2c]">{t.price} €</span>
                      {t.unit && <span className="ml-1 text-xs text-[#999]">{t.unit}</span>}
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-8 flex gap-3 flex-wrap">
                <Link href={rentalHref()}>
                  <Button className="uppercase tracking-widest text-xs" data-testid="button-prestation-reserve">
                    Demander un créneau
                    <ArrowRight className="ml-2 h-3.5 w-3.5" />
                  </Button>
                </Link>
                <Link href="/contact">
                  <Button variant="outline" className="uppercase tracking-widest text-xs" data-testid="button-formation-contact">
                    Nous contacter
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="py-16 bg-[#f9f6f2]">
        <div className="mx-auto max-w-5xl px-6">
          <div className="grid gap-10 md:grid-cols-2">
            <div>
              <h3 className="font-serif text-xs font-medium uppercase tracking-[0.25em] text-primary mb-4">Inclus dans chaque réservation</h3>
              <div className="space-y-3">
                {included.map((item, i) => (
                  <div key={i} className="flex items-center gap-3 text-sm text-[#555]" data-testid={`item-included-${i}`}>
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h3 className="font-serif text-xs font-medium uppercase tracking-[0.25em] text-[#888] mb-4">Options disponibles</h3>
              <div className="space-y-3">
                {options.map((opt, i) => (
                  <div key={i} className="flex items-center justify-between text-sm" data-testid={`item-option-${i}`}>
                    <div className="flex items-center gap-2.5 text-[#555]">
                      <Info className="h-3.5 w-3.5 shrink-0 text-[#bbb]" />
                      {opt.label}
                    </div>
                    <span className="text-[#888] font-medium">{opt.price}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="relative h-[220px] overflow-hidden">
        <div className="absolute inset-0">
          <img
            src="/images/section-cabin.png"
            alt="Formations professionnelles"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-black/50" />
        </div>
        <div className="relative flex h-full items-center justify-center text-center">
          <h2 className="font-serif text-2xl font-bold text-white sm:text-3xl uppercase tracking-wide">
            Tarifs de formation
          </h2>
        </div>
      </section>

      <section className="py-24 bg-white">
        <div className="mx-auto max-w-5xl px-6">
          <div className="text-center mb-14">
            <h2 className="font-serif text-xs font-medium uppercase tracking-[0.3em] text-primary">II. Prestations de formation</h2>
            <div className="mx-auto mt-3 h-px w-16 bg-primary" />
            <p className="mt-5 text-[#888] max-w-xl mx-auto text-sm">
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
            <div className="divide-y divide-[#f0ebe6]" data-testid="table-trainings-tarifs">
              <div className="hidden md:grid md:grid-cols-12 pb-3 mb-1">
                <div className="col-span-6">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#bbb]">Formation</span>
                </div>
                <div className="col-span-2 text-center">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#bbb]">Durée</span>
                </div>
                <div className="col-span-2 text-right">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#bbb]">Fonds propres</span>
                </div>
                <div className="col-span-2 text-right">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-primary/60">Renseignements</span>
                </div>
              </div>
              {trainings?.map((training) => (
                <div key={training.id} className="py-5" data-testid={`row-training-tarif-${training.id}`}>
                  <div className="md:grid md:grid-cols-12 md:items-center gap-4">
                    <div className="md:col-span-6">
                      <Link href={`/formations/${training.slug}`}>
                        <span className="font-medium text-[#2c2c2c] hover:text-primary transition-colors cursor-pointer text-sm leading-tight">
                          {training.title}
                        </span>
                      </Link>
                    </div>
                    <div className="md:col-span-2 md:text-center mt-1 md:mt-0">
                      <div className="flex items-center gap-1 md:justify-center">
                        {training.duration && training.duration !== "À définir" && <>
                          <Clock className="h-3 w-3 text-[#bbb]" />
                          <span className="text-xs text-[#999]">{training.duration}</span>
                        </>}
                      </div>
                    </div>
                    <div className="md:col-span-2 md:text-right mt-2 md:mt-0 flex items-center gap-3 md:block">
                      <span className="text-xs text-[#999] md:hidden">Fonds propres :</span>
                      <span className="font-bold text-[#2c2c2c]"><TrainingPrice training={training} /></span>
                    </div>
                    <div className="md:col-span-2 md:text-right mt-1 md:mt-0 flex items-center gap-3 md:block">
                      <Link href="/contact" className="text-xs text-primary underline underline-offset-2">Demander un devis</Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="mt-12 p-6 bg-[#f9f6f2] text-sm text-[#666] leading-relaxed">
            <p className="font-medium text-[#2c2c2c] mb-2 uppercase tracking-wide text-xs">Projet de financement</p>
            <p>L’éligibilité au CPF, à un OPCO, au FAFCEA ou à l’AIF doit être confirmée pour la formation choisie et votre situation. Une certification qualité de l’organisme ne suffit pas à établir cette éligibilité. <Link href="/contact" className="text-primary underline">Contactez l’équipe avant votre inscription.</Link></p>
          </div>

          <div className="mt-10 text-center">
            <Link href="/formations">
              <Button className="uppercase tracking-widest text-xs px-8" data-testid="button-tarifs-formations">
                Voir toutes les formations
                <ArrowRight className="ml-2 h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
