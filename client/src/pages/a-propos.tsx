import { Link } from "wouter";
import { OptimizedImage } from "@/components/optimized-image";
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
      <section className="relative h-[60vh] min-h-[400px] overflow-hidden">
        <div className="absolute inset-0">
          <OptimizedImage
            src="/images/section-accueil.png"
            alt="À propos de Maison Beaux Lieux — espace beauté professionnel à Vendeville"
            className="h-full w-full object-cover"
            fetchPriority="high"
          />
          <div className="absolute inset-0 bg-black/40" />
        </div>
        <div className="relative flex h-full items-center justify-center text-center">
          <div className="max-w-3xl px-6">
            <h1 className="font-serif text-4xl font-bold tracking-wide text-white uppercase sm:text-5xl lg:text-6xl" data-testid="text-about-title">
              À propos
            </h1>
            <p className="mt-6 text-lg text-white/80 leading-relaxed">
              Un espace dédié aux professionnelles de la beauté, pensé avec passion et exigence.
            </p>
          </div>
        </div>
      </section>

      <section className="py-24 bg-white">
        <div className="mx-auto max-w-4xl px-6">
          <div className="text-center">
            <h2 className="font-serif text-sm font-medium uppercase tracking-[0.3em] text-primary">
              Notre histoire
            </h2>
            <div className="mx-auto mt-3 h-px w-16 bg-primary" />
          </div>
          <div className="mt-10 space-y-6 text-[#666] leading-[1.9] text-base text-center">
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

      <section className="relative h-[350px] overflow-hidden">
        <div className="absolute inset-0">
          <OptimizedImage
            src="/images/section-beauty-products.png"
            alt="Les valeurs de Maison Beaux Lieux — excellence, bienveillance, flexibilité"
            className="h-full w-full object-cover"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-black/50" />
        </div>
        <div className="relative flex h-full items-center justify-center text-center">
          <h2 className="font-serif text-3xl font-bold text-white sm:text-4xl">
            Nos valeurs
          </h2>
        </div>
      </section>

      <section className="py-24 bg-[#f9f6f2]">
        <div className="mx-auto max-w-5xl px-6">
          <div className="grid gap-12 sm:grid-cols-2 lg:grid-cols-4">
            {values.map((v, i) => (
              <div key={i} className="text-center" data-testid={`card-value-${i}`}>
                <div className="mx-auto mb-4 h-px w-12 bg-primary" />
                <h3 className="font-serif text-lg font-bold text-[#2c2c2c]">{v.title}</h3>
                <p className="mt-3 text-sm text-[#888] leading-relaxed">{v.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-24 bg-white">
        <div className="mx-auto max-w-4xl px-6 text-center">
          <h2 className="font-serif text-sm font-medium uppercase tracking-[0.3em] text-primary">
            Notre mission
          </h2>
          <div className="mx-auto mt-3 h-px w-16 bg-primary" />
          <p className="mt-10 text-[#666] leading-[1.9] text-base max-w-2xl mx-auto">
            Offrir aux professionnelles de la beauté un environnement de travail à la hauteur de leur ambition. Nous croyons que chaque esthéticienne, prothésiste ongulaire ou formatrice mérite un espace professionnel, flexible et inspirant pour exercer son métier et accueillir ses clientes.
          </p>
          <div className="mt-10 flex flex-wrap justify-center gap-4">
            <Link href="/espaces">
              <Button className="uppercase tracking-widest text-xs px-8" data-testid="button-about-spaces">
                Découvrir nos espaces
                <ArrowRight className="ml-2 h-3.5 w-3.5" />
              </Button>
            </Link>
            <Link href="/contact">
              <Button variant="outline" className="uppercase tracking-widest text-xs px-8" data-testid="button-about-contact">
                Nous contacter
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
