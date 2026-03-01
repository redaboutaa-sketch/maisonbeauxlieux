import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { ArrowRight, Heart, Shield, Sparkles, Users, Star, Target } from "lucide-react";

const values = [
  { icon: Sparkles, title: "Excellence", desc: "Des espaces soignés et un service irréprochable pour refléter la qualité de votre travail." },
  { icon: Heart, title: "Bienveillance", desc: "Un environnement accueillant, où chaque professionnelle se sent soutenue et valorisée." },
  { icon: Shield, title: "Confiance", desc: "Hygiène, sécurité et transparence au cœur de chaque interaction." },
  { icon: Target, title: "Flexibilité", desc: "Des formules adaptées à votre rythme, sans engagement contraignant." },
];

export default function APropos() {
  return (
    <div>
      <section className="bg-gradient-to-br from-background via-accent/20 to-background py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <h1 className="font-serif text-3xl font-bold text-foreground sm:text-4xl lg:text-5xl" data-testid="text-about-title">
              À propos de Maison Nass
            </h1>
            <p className="mt-4 text-lg text-muted-foreground leading-relaxed">
              Un espace dédié aux professionnelles de la beauté, pensé avec passion et exigence.
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl">
          <h2 className="font-serif text-2xl font-bold text-foreground sm:text-3xl">Notre histoire</h2>
          <div className="mt-6 space-y-4 text-muted-foreground leading-relaxed">
            <p>
              Maison Nass Coworking est née d'un constat simple : les professionnelles de l'esthétique méritent un lieu à la hauteur de leur savoir-faire. Un espace qui allie élégance, fonctionnalité et flexibilité pour leur permettre de se concentrer sur l'essentiel — leur métier et leurs clientes.
            </p>
            <p>
              Situé à Vendeville, aux portes de Lille, notre espace a été conçu pour répondre aux besoins spécifiques des métiers de la beauté et du bien-être. Chaque détail a été pensé pour offrir un cadre professionnel premium, de l'aménagement des cabines à la qualité de l'éclairage.
            </p>
            <p>
              Au-delà de la location d'espaces, Maison Nass propose également des formations professionnelles pour accompagner les esthéticiennes dans le développement de leurs compétences et de leur activité.
            </p>
          </div>
        </div>
      </section>

      <section className="bg-card py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center mb-12">
            <h2 className="font-serif text-2xl font-bold text-foreground sm:text-3xl">Nos valeurs</h2>
          </div>
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {values.map((v, i) => (
              <div key={i} className="text-center" data-testid={`card-value-${i}`}>
                <div className="mx-auto mb-4 inline-flex h-14 w-14 items-center justify-center rounded-xl bg-primary/10">
                  <v.icon className="h-7 w-7 text-primary" />
                </div>
                <h3 className="font-serif text-lg font-bold text-foreground">{v.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground leading-relaxed">{v.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl">
          <h2 className="font-serif text-2xl font-bold text-foreground sm:text-3xl">Notre mission</h2>
          <p className="mt-6 text-muted-foreground leading-relaxed">
            Offrir aux professionnelles de la beauté un environnement de travail à la hauteur de leur ambition. Nous croyons que chaque esthéticienne, prothésiste ongulaire ou formatrice mérite un espace professionnel, flexible et inspirant pour exercer son métier et accueillir ses clientes.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/espaces">
              <Button data-testid="button-about-spaces">
                Découvrir nos espaces
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
            <Link href="/contact">
              <Button variant="outline" data-testid="button-about-contact">
                Nous contacter
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
