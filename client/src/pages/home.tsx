import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Sparkles,
  CalendarCheck,
  Shield,
  Clock,
  Heart,
  MapPin,
  GraduationCap,
  Building2,
  ArrowRight,
  CheckCircle2,
} from "lucide-react";

const advantages = [
  { icon: Sparkles, title: "Espaces pré-équipés", desc: "Tout le matériel professionnel est déjà sur place" },
  { icon: CalendarCheck, title: "Réservation simple et rapide", desc: "Réservez en quelques clics, quand vous voulez" },
  { icon: Shield, title: "Cadre professionnel et élégant", desc: "Un environnement pensé pour votre image de marque" },
  { icon: Clock, title: "Flexibilité sans engagement", desc: "À l'heure, la demi-journée ou la journée" },
  { icon: Heart, title: "Environnement propre et rassurant", desc: "Hygiène et confort au cœur de nos priorités" },
  { icon: MapPin, title: "Proximité de Lille", desc: "Accès facile depuis toute la métropole lilloise" },
  { icon: GraduationCap, title: "Exercer et se former", desc: "Pratiquez et développez vos compétences au même endroit" },
  { icon: Sparkles, title: "Expérience premium", desc: "Un service haut de gamme pour vos clientes" },
];

export default function Home() {
  return (
    <div>
      <section className="relative overflow-hidden bg-gradient-to-br from-background via-accent/30 to-background" data-testid="section-hero">
        <div className="absolute inset-0 opacity-[0.03]" style={{ backgroundImage: "radial-gradient(circle at 1px 1px, currentColor 1px, transparent 0)", backgroundSize: "40px 40px" }} />
        <div className="relative mx-auto max-w-7xl px-4 py-20 sm:px-6 sm:py-28 lg:px-8 lg:py-36">
          <div className="max-w-3xl">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-1.5 text-sm font-medium text-primary">
              <Sparkles className="h-3.5 w-3.5" />
              Coworking esthétique à Vendeville
            </div>
            <h1 className="font-serif text-4xl font-bold leading-tight tracking-tight text-foreground sm:text-5xl lg:text-6xl" data-testid="text-hero-title">
              Votre espace beauté professionnel à Vendeville
            </h1>
            <p className="mt-6 text-lg leading-relaxed text-muted-foreground sm:text-xl" data-testid="text-hero-subtitle">
              Cabines et espaces pré-équipés à louer pour les métiers de l'esthétique, avec des formations professionnelles dédiées à celles et ceux qui souhaitent développer leur activité dans un cadre premium, flexible et accueillant.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/reservation">
                <Button size="lg" data-testid="button-hero-reserve">
                  Réserver un créneau
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
              <Link href="/espaces">
                <Button variant="outline" size="lg" data-testid="button-hero-spaces">
                  Découvrir nos espaces
                </Button>
              </Link>
              <Link href="/formations">
                <Button variant="outline" size="lg" data-testid="button-hero-trainings">
                  Voir les formations
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8" data-testid="section-concept">
        <div className="mx-auto max-w-3xl text-center">
          <h2 className="font-serif text-3xl font-bold text-foreground sm:text-4xl">
            Un lieu pensé pour les professionnelles de l'esthétique
          </h2>
          <p className="mt-6 text-lg leading-relaxed text-muted-foreground">
            Maison Nass Coworking est un espace conçu pour répondre aux besoins concrets des professionnelles de la beauté, du soin et du bien-être. Nous mettons à disposition des espaces élégants, propres, fonctionnels et pré-équipés pour accueillir vos clientes dans les meilleures conditions. Que vous soyez esthéticienne, technicienne de cils, prothésiste ongulaire, praticienne visage ou formatrice, vous bénéficiez d'un lieu professionnel flexible, sans les contraintes d'un bail classique.
          </p>
        </div>
      </section>

      <section className="bg-card py-20" data-testid="section-double-offer">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <h2 className="font-serif text-3xl font-bold text-foreground sm:text-4xl">
              Deux solutions, un même objectif
            </h2>
            <p className="mt-3 text-lg text-muted-foreground">Faire grandir votre activité</p>
          </div>
          <div className="mt-12 grid gap-8 md:grid-cols-2">
            <Card className="group relative border-0 bg-background shadow-md">
              <CardContent className="p-8">
                <div className="mb-5 inline-flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10">
                  <Building2 className="h-6 w-6 text-primary" />
                </div>
                <h3 className="font-serif text-2xl font-bold text-foreground">Location d'espaces</h3>
                <p className="mt-3 text-muted-foreground leading-relaxed">
                  Louez une cabine ou une salle adaptée à votre activité, à l'heure, à la demi-journée ou à la journée, selon vos besoins.
                </p>
                <Link href="/espaces">
                  <Button variant="outline" className="mt-6" data-testid="button-discover-spaces">
                    Découvrir
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </Link>
              </CardContent>
            </Card>

            <Card className="group relative border-0 bg-background shadow-md">
              <CardContent className="p-8">
                <div className="mb-5 inline-flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10">
                  <GraduationCap className="h-6 w-6 text-primary" />
                </div>
                <h3 className="font-serif text-2xl font-bold text-foreground">Formations</h3>
                <p className="mt-3 text-muted-foreground leading-relaxed">
                  Développez vos compétences grâce à des formations esthétiques professionnalisantes, pensées pour accompagner votre montée en expertise.
                </p>
                <Link href="/formations">
                  <Button variant="outline" className="mt-6" data-testid="button-discover-trainings">
                    Découvrir
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </Link>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8" data-testid="section-advantages">
        <div className="text-center">
          <h2 className="font-serif text-3xl font-bold text-foreground sm:text-4xl">
            Pourquoi choisir Maison Nass Coworking ?
          </h2>
        </div>
        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {advantages.map((adv, i) => (
            <div key={i} className="flex gap-4 rounded-lg p-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                <adv.icon className="h-5 w-5 text-primary" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-foreground">{adv.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{adv.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-card py-20" data-testid="section-location">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <div className="mb-4 inline-flex items-center gap-2 text-primary">
              <MapPin className="h-5 w-5" />
            </div>
            <h2 className="font-serif text-3xl font-bold text-foreground sm:text-4xl">
              À Vendeville, aux portes de Lille
            </h2>
            <p className="mt-6 text-lg leading-relaxed text-muted-foreground">
              Situé à Vendeville, Maison Nass Coworking bénéficie d'un emplacement stratégique pour les professionnelles de la métropole lilloise. Le lieu est facilement accessible et permet d'accueillir votre clientèle dans un cadre calme, pratique et professionnel.
            </p>
          </div>
        </div>
      </section>

      <section className="relative overflow-hidden bg-gradient-to-br from-primary/5 via-background to-accent/10 py-20" data-testid="section-cta">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="font-serif text-3xl font-bold text-foreground sm:text-4xl">
              Réservez votre espace dès maintenant
            </h2>
            <p className="mt-4 text-lg text-muted-foreground">
              Choisissez votre cabine, votre créneau et réservez en quelques clics. Développez votre activité dans un lieu pensé pour votre réussite.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link href="/reservation">
                <Button size="lg" data-testid="button-cta-reserve">
                  Réserver
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
              <Link href="/contact">
                <Button variant="outline" size="lg" data-testid="button-cta-contact">
                  Nous contacter
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
