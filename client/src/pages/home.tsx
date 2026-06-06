import { useState } from "react";
import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { LaunchOfferModal } from "@/components/launch-offer-modal";
import { useSiteContent } from "@/lib/site-content";
import {
  ArrowRight,
  CheckCircle2,
  MapPin,
  Phone,
  Mail,
} from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

export default function Home() {
  const [showOffer, setShowOffer] = useState(false);
  const [, navigate] = useLocation();
  const { c, img } = useSiteContent();

  const heroTitleLines = c("accueil", "hero_title", "Coworking\n& Formation").split("\n");

  const features = [
    { title: c("accueil", "f1_title", "Locations flexibles"),  desc: c("accueil", "f1_desc", "À l'heure, la demi-journée ou la journée") },
    { title: c("accueil", "f2_title", "Cabines équipées"),     desc: c("accueil", "f2_desc", "Tout le matériel professionnel est déjà sur place") },
    { title: c("accueil", "f3_title", "Sans engagement"),      desc: c("accueil", "f3_desc", "Aucune contrainte de bail, totale liberté") },
    { title: c("accueil", "f4_title", "Espaces adaptés"),      desc: c("accueil", "f4_desc", "Conçus spécialement pour les métiers de la beauté") },
    { title: c("accueil", "f5_title", "Accueil cosy"),         desc: c("accueil", "f5_desc", "Des espaces d'accueil chaleureux pour vos clientes") },
    { title: c("accueil", "f6_title", "Tarifs abordables"),    desc: c("accueil", "f6_desc", "Des prix transparents et compétitifs") },
  ];

  return (
    <div>
      <section className="relative h-screen min-h-[600px] overflow-hidden" data-testid="section-hero">
        <div className="absolute inset-0">
          <img
            src={img("hero-main", "/images/hero-main.png")}
            alt="Maison Beauxlieux — espace coworking beauté et bien-être à Vendeville, près de Lille"
            className="h-full w-full object-cover"
            fetchpriority="high"
          />
          <div className="absolute inset-0 bg-black/40" />
        </div>
        <div className="relative flex h-full items-center justify-center text-center">
          <div className="max-w-4xl px-6">
            <h1 className="font-serif text-5xl font-bold leading-tight tracking-wide text-white uppercase sm:text-6xl lg:text-7xl" data-testid="text-hero-title">
              {heroTitleLines.map((line, i) => (
                <span key={i}>
                  {i > 0 && <br className="hidden sm:block" />}
                  {i > 0 ? <>{" "}{line}</> : line}
                </span>
              ))}
            </h1>
            <p className="mt-4 font-serif text-xl font-light tracking-[0.2em] text-white/90 uppercase sm:text-2xl">
              {c("accueil", "hero_subtitle", "Beauté & Bien-être")}
            </p>
            <div className="mt-10 flex flex-wrap justify-center gap-4">
              <Button
                size="lg"
                className="bg-white text-[#2c2c2c] no-default-hover-elevate hover:bg-white/90 uppercase tracking-widest text-xs"
                data-testid="button-hero-reserve"
                onClick={() => setShowOffer(true)}
              >
                Réserver Un Espace
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
              <Link href="/formations">
                <Button
                  variant="outline"
                  size="lg"
                  className="border-white/60 text-white no-default-hover-elevate hover:bg-white/10 uppercase tracking-widest text-xs"
                  data-testid="button-hero-formations"
                >
                  Découvrir nos formations
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="py-24 bg-white" data-testid="section-welcome">
        <div className="mx-auto max-w-4xl px-6 text-center">
          <h2 className="font-serif text-sm font-medium uppercase tracking-[0.3em] text-primary">
            Welcome
          </h2>
          <h3 className="mt-6 font-serif text-3xl font-bold text-[#2c2c2c] sm:text-4xl">
            {c("accueil", "welcome_heading", "Qui sommes nous ?")}
          </h3>
          <p className="mt-8 text-[#666] leading-[1.9] text-base">
            {c("accueil", "welcome_para1", "Bienvenue chez Maison Beauxlieux, votre havre de paix dédié à la beauté et au bien-être, situé au 21 Bis Rue de Faches à Vendeville, près de Lille.")}
          </p>
          <p className="mt-4 text-[#666] leading-[1.9] text-base">
            {c("accueil", "welcome_para2", "Découvrez nos espaces professionnels, conçus pour inspirer tranquillité et créativité. Nos cabines et salles répondent parfaitement aux exigences des professionnelles de la beauté et du bien-être.")}
          </p>
          <p className="mt-4 text-[#666] leading-[1.9] text-base">
            {c("accueil", "welcome_para3", "Optez pour une location flexible à la demi-journée, à la journée ou en forfait d'heures. Chez Maison Beauxlieux, chaque détail est soigneusement étudié pour enrichir votre expérience professionnelle.")}
          </p>
          <p className="mt-4 text-[#666] leading-[1.9] text-base">
            {c("accueil", "welcome_para4", "Rejoignez la communauté Maison Beauxlieux et redéfinissez votre pratique professionnelle dans un espace où chaque détail est pensé pour votre succès.")}
          </p>
          <Link href="/a-propos">
            <Button variant="outline" className="mt-8 uppercase tracking-widest text-xs px-8" data-testid="button-read-more">
              En savoir plus
              <ArrowRight className="ml-2 h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      </section>

      <section className="relative h-[500px] overflow-hidden" data-testid="section-image-spaces">
        <div className="absolute inset-0">
          <img
            src={img("section-cabin", "/images/section-cabin.png")}
            alt="Cabine professionnelle Maison Beauxlieux — espace dédié aux métiers de la beauté"
            className="h-full w-full object-cover"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-black/50" />
        </div>
        <div className="relative flex h-full items-center justify-center text-center">
          <div className="max-w-3xl px-6">
            <h2 className="font-serif text-3xl font-bold text-white sm:text-4xl lg:text-5xl">
              {c("accueil", "cabin_title", "Un espace qui vous ressemble")}
            </h2>
            <p className="mt-6 text-white/80 text-base leading-relaxed">
              {c("accueil", "cabin_desc", "Maison Beauxlieux a été créé par des professionnelles de la beauté et du bien-être qui connaissent vos besoins.")}
            </p>
          </div>
        </div>
      </section>

      <section className="py-24 bg-[#f9f6f2]" data-testid="section-features">
        <div className="mx-auto max-w-5xl px-6">
          <div className="grid gap-12 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((item, i) => (
              <div key={i} className="text-center">
                <div className="mx-auto mb-4 h-px w-12 bg-primary" />
                <h3 className="font-serif text-lg font-bold text-[#2c2c2c]">{item.title}</h3>
                <p className="mt-2 text-sm text-[#888]">{item.desc}</p>
              </div>
            ))}
          </div>
          <div className="mt-16 text-center">
            <Link href="/reservation">
              <Button
                size="lg"
                className="uppercase tracking-widest text-xs"
                data-testid="button-features-reserve"
              >
                Réserver
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <section className="relative h-[500px] overflow-hidden" data-testid="section-image-formations">
        <div className="absolute inset-0">
          <img
            src={img("section-formation", "/images/section-formation.png")}
            alt="Formations professionnelles beauté certifiées Qualiopi — Maison Beauxlieux"
            className="h-full w-full object-cover"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-black/50" />
        </div>
        <div className="relative flex h-full items-center justify-center text-center">
          <div className="max-w-3xl px-6">
            <h2 className="font-serif text-3xl font-bold text-white sm:text-4xl lg:text-5xl">
              {c("accueil", "formation_title", "Un lieu pensé pour vous")}
            </h2>
            <div className="mt-8 grid gap-4 text-left max-w-md mx-auto">
              {[
                "Accès Wifi haut débit",
                "Aux normes d'hygiène",
                "Sans engagement pour une totale flexibilité",
                "Des espaces d'accueil cosy pour vos clientes",
                "Des tarifs abordables",
              ].map((item, i) => (
                <div key={i} className="flex items-center gap-3">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-white/80" />
                  <span className="text-white/90 text-sm">{item}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="py-24 bg-white" data-testid="section-founder">
        <div className="mx-auto max-w-4xl px-6">
          <div className="grid gap-12 items-center md:grid-cols-5">
            <div className="md:col-span-2">
              <div className="aspect-[3/4] overflow-hidden rounded-sm">
                <img
                  src={img("section-beauty", "/images/section-beauty-products.png")}
                  alt="Maison Beauxlieux — espace professionnel beauté et bien-être à Vendeville"
                  className="h-full w-full object-cover"
                  loading="lazy"
                />
              </div>
            </div>
            <div className="md:col-span-3">
              <h2 className="font-serif text-sm font-medium uppercase tracking-[0.3em] text-primary">
                Le fondateur
              </h2>
              <h3 className="mt-4 font-serif text-2xl font-bold text-[#2c2c2c] sm:text-3xl">
                Maison Beauxlieux
              </h3>
              <div className="mt-6 space-y-4 text-[#666] leading-[1.9] text-base">
                <p>{c("accueil", "founder_para1", "Maison Beaux Lieux s'adresse à tous.tes les professionnel.les qui souhaitent exercer leur activité sereinement, en bénéficiant d'un cadre de qualité, d'outils adaptés et du soutien d'une communauté bienveillante.")}</p>
                <p>{c("accueil", "founder_para2", "Que vous soyez esthéticien.ne, formateur.trice ou praticien.ne du bien-être, vous trouverez ici un espace pensé pour vous — alliant formation professionnelle, location de cabines et co-working dédié aux métiers de la beauté.")}</p>
                <p>{c("accueil", "founder_para3", "Parce qu'exercer seul.e ne devrait pas signifier avancer seul.e, Maison Beaux Lieux a été conçue comme un lieu de vie professionnelle : un endroit où chacun peut développer son activité à son rythme, sans les contraintes d'un bail commercial classique, dans un espace pensé avec soin pour les métiers de la beauté.")}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="relative py-24 bg-[#f9f6f2]" data-testid="section-location">
        <div className="mx-auto max-w-4xl px-6 text-center">
          <h2 className="font-serif text-sm font-medium uppercase tracking-[0.3em] text-primary">
            Rejoignez-nous
          </h2>
          <h3 className="mt-4 font-serif text-3xl font-bold text-[#2c2c2c] sm:text-4xl">
            Accès
          </h3>
          <div className="mt-8 flex flex-col items-center gap-4">
            <div className="flex items-center gap-3 text-[#666]">
              <MapPin className="h-5 w-5 text-primary" />
              <span>{c("contact", "address", "21 Bis Rue de Faches, 59175 Vendeville")} (près de Lille)</span>
            </div>
            <div className="flex items-center gap-3 text-[#666]">
              <Mail className="h-5 w-5 text-primary" />
              <span>{c("contact", "email", "maison.beauxlieux@gmail.com")}</span>
            </div>
            <div className="flex items-center gap-3 text-[#666]">
              <Phone className="h-5 w-5 text-primary" />
              <span>{c("contact", "phone", "03.20.16.09.15")}</span>
            </div>
          </div>
          <p className="mt-8 text-[#888] text-sm">
            {c("contact", "location_note", "Facilement accessible depuis toute la métropole lilloise.")}
          </p>
        </div>
      </section>

      <section className="py-24 bg-white" data-testid="section-faq">
        <div className="mx-auto max-w-3xl px-6">
          <div className="text-center mb-12">
            <h2 className="font-serif text-sm font-medium uppercase tracking-[0.3em] text-primary">
              FAQ
            </h2>
            <h3 className="mt-4 font-serif text-3xl font-bold text-[#2c2c2c] sm:text-4xl">
              Questions fréquentes
            </h3>
          </div>
          <Accordion type="single" collapsible className="space-y-2">
            <AccordionItem value="localisation" className="border border-[#e8e0d8] rounded-sm px-6">
              <AccordionTrigger className="font-serif text-base font-semibold text-[#2c2c2c] hover:no-underline py-5" data-testid="faq-trigger-localisation">
                Où se situe Maison Beauxlieux ?
              </AccordionTrigger>
              <AccordionContent className="text-[#666] leading-relaxed pb-5">
                Maison Beauxlieux est situé au {c("contact", "address", "21 Bis Rue de Faches, 59175 Vendeville")}, dans la métropole lilloise. L'adresse est facilement accessible en voiture depuis toute la région.
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="soins" className="border border-[#e8e0d8] rounded-sm px-6">
              <AccordionTrigger className="font-serif text-base font-semibold text-[#2c2c2c] hover:no-underline py-5" data-testid="faq-trigger-soins">
                Quels types de soins et formations sont proposés ?
              </AccordionTrigger>
              <AccordionContent className="text-[#666] leading-relaxed pb-5">
                Maison Beauxlieux propose des espaces de coworking dédiés aux professionnels de l'esthétique et du bien-être, ainsi que des formations professionnelles certifiées Qualiopi : extensions de cils, réhaussement, hydra face, lissage brésilien, blanchiment dentaire cosmétique, madérothérapie, pose gel, maquillage permanent, head spa, drainage lymphatique et plus encore.
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="lille" className="border border-[#e8e0d8] rounded-sm px-6">
              <AccordionTrigger className="font-serif text-base font-semibold text-[#2c2c2c] hover:no-underline py-5" data-testid="faq-trigger-lille">
                Maison Beauxlieux est-il proche de Lille ?
              </AccordionTrigger>
              <AccordionContent className="text-[#666] leading-relaxed pb-5">
                Oui, Maison Beauxlieux est situé à Vendeville, à quelques minutes de Lille. Le lieu est également proche de Seclin, Lesquin, Faches-Thumesnil et Wattignies — idéalement positionné au cœur de la métropole lilloise.
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="rendez-vous" className="border border-[#e8e0d8] rounded-sm px-6">
              <AccordionTrigger className="font-serif text-base font-semibold text-[#2c2c2c] hover:no-underline py-5" data-testid="faq-trigger-rdv">
                Comment prendre rendez-vous ou réserver un espace ?
              </AccordionTrigger>
              <AccordionContent className="text-[#666] leading-relaxed pb-5">
                Vous pouvez réserver un espace directement depuis notre site via la section <Link href="/espaces" className="text-primary underline underline-offset-2">Nos espaces</Link>. Pour toute question ou pour organiser une visite, n'hésitez pas à nous contacter par téléphone au {c("contact", "phone", "03.20.16.09.15")} ou via notre <Link href="/contact" className="text-primary underline underline-offset-2">formulaire de contact</Link>.
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="acces" className="border border-[#e8e0d8] rounded-sm px-6">
              <AccordionTrigger className="font-serif text-base font-semibold text-[#2c2c2c] hover:no-underline py-5" data-testid="faq-trigger-acces">
                L'espace est-il accessible depuis Seclin, Lesquin, Faches-Thumesnil ou Wattignies ?
              </AccordionTrigger>
              <AccordionContent className="text-[#666] leading-relaxed pb-5">
                Absolument. Situé à Vendeville, Maison Beauxlieux est à quelques minutes en voiture de Seclin, Lesquin, Faches-Thumesnil et Wattignies. Son emplacement central dans la métropole lilloise en fait un lieu facilement accessible pour tous les professionnels de la région.
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      </section>

      <section className="relative h-[400px] overflow-hidden" data-testid="section-cta">
        <div className="absolute inset-0">
          <img
            src={img("section-accueil", "/images/section-accueil.png")}
            alt="Contacter Maison Beauxlieux — coworking beauté Vendeville"
            className="h-full w-full object-cover"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-black/50" />
        </div>
        <div className="relative flex h-full items-center justify-center text-center">
          <div className="max-w-2xl px-6">
            <h2 className="font-serif text-3xl font-bold text-white sm:text-4xl">
              {c("accueil", "cta_title", "Contactez-nous")}
            </h2>
            <p className="mt-4 text-white/80">
              {c("accueil", "cta_desc", "Vous souhaitez plus d'informations sur nos offres de locations ou programmer une visite des lieux ?")}
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-4">
              <Link href="/contact">
                <Button
                  size="lg"
                  className="bg-white text-[#2c2c2c] no-default-hover-elevate hover:bg-white/90 uppercase tracking-widest text-xs"
                  data-testid="button-cta-contact"
                >
                  Nous contacter
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
              <Link href="/reservation">
                <Button
                  variant="outline"
                  size="lg"
                  className="border-white/60 text-white no-default-hover-elevate hover:bg-white/10 uppercase tracking-widest text-xs"
                  data-testid="button-cta-reserve"
                >
                  Réserver
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>
      <LaunchOfferModal open={showOffer} onClose={() => { setShowOffer(false); navigate("/espaces"); }} />
    </div>
  );
}
