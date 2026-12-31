import { GoogleReviews } from "@/components/google-reviews";
import { placeAlt } from "@shared/images";
import { Banner, CenteredTitle } from "@/components/premium";
import { PageBreadcrumbs } from "@/lib/page-seo";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";

const values = [
  { title: "Excellence", desc: "Des espaces soignés et un service irréprochable pour refléter la qualité de votre travail." },
  { title: "Bienveillance", desc: "Un environnement accueillant, où chaque professionnelle se sent soutenue et valorisée." },
  { title: "Confiance", desc: "Hygiène, sécurité et transparence au cœur de chaque interaction." },
  { title: "Flexibilité", desc: "Des formules adaptées à votre rythme, sans engagement contraignant." },
];

export default function APropos() {
  return (
    <div>
      <Banner image="/images/lieu-prestige.webp" alt={placeAlt("prestige")} titleTestId="text-about-title" title="À propos" above={<PageBreadcrumbs />}>
        <p className="mt-5 max-w-xl text-lg leading-relaxed text-mbl-body">Un espace dédié aux professionnelles de la beauté, pensé avec passion et exigence.</p>
      </Banner>

      <section className="py-14 sm:py-16 bg-white">
        <div className="mx-auto max-w-4xl px-6">
          <div className="text-center">
            <h2 className="font-serif text-[2rem] leading-tight text-mbl-ink">
              Notre histoire
            </h2>
            <div className="mx-auto mt-3 h-px w-16 bg-primary" />
          </div>
          <div className="mt-10 space-y-6 text-mbl-body leading-[1.9] text-base text-center">
            <p>
              Maison Beaux Lieux est née d'un constat simple : les professionnelles de l'esthétique méritent un lieu à la hauteur de leur savoir-faire. Un espace qui allie élégance, fonctionnalité et flexibilité pour leur permettre de se concentrer sur l'essentiel — leur métier et leurs clientes.
            </p>
            <p>
              Situé au 21 Bis Rue de Faches, 59175 Vendeville, aux portes de Lille, notre espace a été conçu pour répondre aux besoins spécifiques des métiers de la beauté et du bien-être. Chaque détail a été pensé pour offrir un cadre professionnel premium, de l'aménagement des espaces à la qualité de l'éclairage.
            </p>
            <p>
              Au-delà de la location d'espaces, Maison Beaux Lieux propose également des formations professionnelles pour accompagner les esthéticiennes dans le développement de leurs compétences et de leur activité.
            </p>
          </div>
        </div>
      </section>

      <div className="bg-mbl-cream pt-14"><CenteredTitle>Nos valeurs</CenteredTitle></div>

      <section className="pb-16 pt-10 bg-mbl-cream">
        <div className="mx-auto max-w-5xl px-6">
          <div className="grid gap-12 sm:grid-cols-2 lg:grid-cols-4">
            {values.map((v, i) => (
              <div key={i} className="text-center" data-testid={`card-value-${i}`}>
                <div className="mx-auto mb-4 h-px w-12 bg-primary" />
                <h3 className="font-serif text-lg font-bold text-mbl-ink">{v.title}</h3>
                <p className="mt-3 text-sm text-mbl-body leading-relaxed">{v.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-14 sm:py-16 bg-white">
        <div className="mx-auto max-w-4xl px-6 text-center">
          <h2 className="font-serif text-[2rem] leading-tight text-mbl-ink">
            Notre mission
          </h2>
          <div className="mx-auto mt-3 h-px w-16 bg-primary" />
          <p className="mt-10 text-mbl-body leading-[1.9] text-base max-w-2xl mx-auto">
            Offrir aux professionnelles de la beauté un environnement de travail à la hauteur de leur ambition. Nous croyons que chaque esthéticienne, prothésiste ongulaire ou formatrice mérite un espace professionnel, flexible et inspirant pour exercer son métier et accueillir ses clientes.
          </p>
          <div className="mt-10 flex flex-wrap justify-center gap-4">
            <Link href="/espaces">
              <Button className="font-serif text-base font-semibold px-8" data-testid="button-about-spaces">
                Découvrir nos espaces
                <ArrowRight className="ml-2 h-3.5 w-3.5" />
              </Button>
            </Link>
            <Link href="/contact">
              <Button variant="outline" className="font-serif text-base font-semibold px-8" data-testid="button-about-contact">
                Nous contacter
              </Button>
            </Link>
          </div>
        </div>
      </section>
      <GoogleReviews variant="full" page="apropos" extract />
    </div>
  );
}
