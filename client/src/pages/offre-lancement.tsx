import { Link } from "wouter";
import { rentalHref } from "@shared/agenda";
import { Button } from "@/components/ui/button";
import { ArrowRight, Gift, Users, GraduationCap, CheckCircle2 } from "lucide-react";
import { useSiteContent } from "@/lib/site-content";
import { LAUNCH_OFFER_KEY, launchOfferHidden } from "@shared/tarif";

const packs = [
  {
    name: "Pack Découverte",
    hours: "10h",
    bonus: "+ 2h offertes",
    price: "150",
    tag: "Idéal pour tester sans engagement",
    highlight: false,
  },
  {
    name: "Pack Pro",
    hours: "30h",
    bonus: "+ 6h offertes",
    price: "420",
    tag: "Le plus populaire",
    highlight: true,
  },
  {
    name: "Pack Elite",
    hours: "60h",
    bonus: "+ 15h offertes",
    price: "750",
    tag: "Meilleur rapport qualité / prix",
    highlight: false,
  },
];

export default function OffreLancement() {
  const { c } = useSiteContent();
  // Retirée à la bascule de la grille 2026-12 (« packs sans remise supplémentaire ») ; les packs déjà vendus gardent leurs conditions.
  if (launchOfferHidden(c(LAUNCH_OFFER_KEY.section, LAUNCH_OFFER_KEY.key, "visible"))) return (
    <section className="py-32 text-center" data-testid="section-offre-terminee">
      <div className="mx-auto max-w-xl px-6">
        <h1 className="font-serif text-3xl font-bold text-mbl-ink">L’offre de lancement est terminée</h1>
        <p className="mt-4 text-sm text-mbl-body">Consultez la grille tarifaire en vigueur. Les packs déjà achetés conservent leurs conditions.</p>
        <Link href="/tarifs"><Button className="mt-8 font-serif text-base font-semibold">Voir les tarifs<ArrowRight className="ml-2 h-3.5 w-3.5" /></Button></Link>
      </div>
    </section>
  );
  return (
    <div>
      <section className="relative py-28 bg-mbl-ink text-center" data-testid="section-offre-hero">
        <div className="mx-auto max-w-3xl px-6">
          <p className="text-xs font-semibold uppercase tracking-[0.35em] text-primary mb-4">
            Offre de lancement
          </p>
          <h1 className="font-serif text-4xl font-bold text-white sm:text-5xl leading-tight">
            Coworking Beauxlieux
          </h1>
          <p className="mt-4 text-sm text-white/60 uppercase tracking-wider">
            Places limitées — Offre valable uniquement pour le lancement
          </p>
          <div className="mx-auto mt-6 h-px w-16 bg-primary" />
        </div>
      </section>

      <section className="py-20 bg-mbl-ivory">
        <div className="mx-auto max-w-4xl px-6">
          <div className="text-center mb-12">
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-mbl-body mb-3">
              Packs disponibles
            </p>
            <h2 className="font-serif text-2xl font-bold text-mbl-ink">
              Réservez vos heures dès maintenant
            </h2>
            <p className="mt-3 text-mbl-body text-sm leading-relaxed max-w-xl mx-auto">
              Profitez de nos tarifs de lancement avec des heures offertes sur chaque pack. Une opportunité unique pour démarrer votre activité dans les meilleures conditions.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-3 mb-16">
            {packs.map((pack) => (
              <div
                key={pack.name}
                className={`relative flex flex-col p-7 text-center border transition-all ${
                  pack.highlight
                    ? "border-primary bg-primary/5 shadow-lg"
                    : "border-mbl-line bg-white"
                }`}
                data-testid={`card-pack-${pack.name.toLowerCase().replace(/\s/g, "-")}`}
              >
                {pack.highlight && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 bg-primary px-4 py-1 text-[10px] font-bold uppercase tracking-widest text-white">
                    Le plus populaire
                  </span>
                )}
                <h3 className="font-serif text-lg font-bold text-mbl-ink mb-4">
                  {pack.name}
                </h3>
                <div className="mb-1">
                  <span className="text-4xl font-bold text-mbl-ink">
                    {pack.hours}
                  </span>
                </div>
                <span className="text-sm font-semibold text-primary mb-6">
                  {pack.bonus}
                </span>
                <div className="mt-auto border-t border-mbl-line pt-5">
                  <p className="text-3xl font-bold text-mbl-ink mb-1">
                    {pack.price} €
                  </p>
                  <p className="text-xs text-mbl-body leading-tight">
                    {pack.tag}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white border border-mbl-line p-8 mb-10">
            <div className="flex items-center gap-3 mb-6">
              <Gift className="h-5 w-5 text-primary shrink-0" />
              <h3 className="text-sm font-bold uppercase tracking-[0.2em] text-mbl-ink">
                Offre parrainage — Formation CPF
              </h3>
            </div>
            <p className="mb-6 text-xs text-mbl-body leading-relaxed">Cette offre ne confirme pas l’éligibilité au CPF de toutes les formations. Faites confirmer l’éligibilité de la formation choisie et les conditions du parrainage auprès de l’équipe avant l’inscription.</p>

            <div className="grid gap-6 sm:grid-cols-2">
              <div className="bg-mbl-cream p-6">
                <div className="flex items-center gap-2 mb-3">
                  <Users className="h-4 w-4 text-primary shrink-0" />
                  <p className="text-xs font-bold uppercase tracking-wider text-mbl-ink">
                    Apporteurs d'affaires
                  </p>
                </div>
                <p className="text-sm text-mbl-body leading-relaxed">
                  Vous recommandez une personne qui s'inscrit en formation CPF :
                </p>
                <p className="mt-3 font-bold text-primary">
                  🎁 2h offertes en espace coworking
                </p>
                <p className="text-xs text-mbl-body mt-1">
                  Pour vos prestations clients
                </p>
              </div>

              <div className="bg-mbl-cream p-6">
                <div className="flex items-center gap-2 mb-3">
                  <GraduationCap className="h-4 w-4 text-primary shrink-0" />
                  <p className="text-xs font-bold uppercase tracking-wider text-mbl-ink">
                    Stagiaires CPF
                  </p>
                </div>
                <p className="text-sm text-mbl-body leading-relaxed">
                  À la fin de votre formation CPF :
                </p>
                <p className="mt-3 font-bold text-primary">
                  🎁 1 semaine offerte d'espace de travail
                </p>
                <p className="text-xs text-mbl-body mt-1">
                  Pour démarrer votre activité
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white border border-mbl-line p-8 mb-10">
            <h3 className="text-sm font-bold uppercase tracking-[0.2em] text-mbl-ink mb-5">
              Pourquoi profiter de cette offre ?
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                "Espaces haut de gamme entièrement équipés",
                "Flexibilité totale dans la planification de vos heures",
                "Adresse professionnelle dans un cadre prestige",
                "Communauté de professionnels de la beauté",
                "Formations certifiantes disponibles sur place",
                "Offre valable uniquement pour les premiers membres",
              ].map((point) => (
                <div key={point} className="flex items-start gap-3">
                  <CheckCircle2 className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <p className="text-sm text-mbl-body leading-relaxed">{point}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="text-center">
            <p className="text-sm text-mbl-body mb-6">
              Intéressé(e) par cette offre ? Contactez-nous pour en bénéficier avant la fin du lancement.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Link href={rentalHref(undefined, true)}>
                <Button className="font-serif text-base font-semibold px-10" size="lg" data-testid="button-offre-contact">
                  Faire une demande liée à l’offre
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
              <Link href="/contact?categorie=location#message">
                <Button variant="outline" className="font-serif text-base font-semibold px-10" size="lg" data-testid="button-offre-reserver">
                  Poser une question
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
