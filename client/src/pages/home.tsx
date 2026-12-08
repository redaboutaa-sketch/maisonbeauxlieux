import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import type { Space, Training } from "@shared/schema";
import { enrollmentHref, rentalHref } from "@shared/agenda";
import { UpcomingSessions } from "@/components/agenda/public-sessions";
import { ReviewExcerpt } from "@/components/reviews/public-reviews";
import { Button } from "@/components/ui/button";
import { useSiteContent } from "@/lib/site-content";
import { PageFaq } from "@/lib/page-seo";
import { OptimizedImage } from "@/components/optimized-image";
import {
  Armchair,
  ArrowRight,
  CheckCircle2,
  Clock3,
  DoorOpen,
  GraduationCap,
  MapPin,
  MessageSquareText,
  Phone,
  Mail,
  PanelsTopLeft,
  ReceiptText,
  Sparkles,
} from "lucide-react";

const sectionTitle = "font-serif text-3xl font-semibold leading-tight text-[#362820] sm:text-4xl";
const eyebrow = "font-sans text-[11px] font-semibold uppercase tracking-[.2em] text-[#875442]";
const paragraph = "text-[15px] leading-relaxed text-[#67564e] sm:text-base sm:leading-relaxed";

// Liens HTML vers chaque fiche active (noms issus de la base) : l'accueil était la seule page sans lien vers les fiches.
function CatalogLinks() {
  const { data: spaces } = useQuery<Space[]>({ queryKey: ["/api/spaces"] });
  const { data: trainings } = useQuery<Training[]>({ queryKey: ["/api/trainings"] });
  if (!spaces?.length && !trainings?.length) return null;
  const linkClass = "text-[#744937] underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#875442]";
  return (
    <section className="bg-[#fffcf8] py-12 sm:py-16" aria-label="Espaces et formations" data-testid="section-catalog-links">
      <div className="mx-auto grid max-w-5xl gap-8 px-5 sm:px-6 md:grid-cols-2">
        {!!spaces?.length && (
          <div>
            <h2 className="font-serif text-2xl font-semibold text-[#362820]">Espaces à louer à Vendeville</h2>
            <ul className="mt-4 space-y-2 text-[15px]">
              {spaces.map(s => <li key={s.id}><Link href={`/espaces/${s.slug}`} className={linkClass}>{s.name}</Link></li>)}
            </ul>
            <p className="mt-4 text-sm"><Link href="/espaces" className={linkClass}>Tous les espaces et cabines</Link></p>
          </div>
        )}
        {!!trainings?.length && (
          <div>
            <h2 className="font-serif text-2xl font-semibold text-[#362820]">Formations beauté</h2>
            <ul className="mt-4 space-y-2 text-[15px]">
              {trainings.map(t => <li key={t.id}><Link href={`/formations/${t.slug}`} className={linkClass}>{t.title}</Link></li>)}
            </ul>
            <p className="mt-4 text-sm"><Link href="/formations" className={linkClass}>Toutes les formations</Link></p>
          </div>
        )}
      </div>
    </section>
  );
}

export default function Home() {
  const { c, img } = useSiteContent();

  const heroTitleLines = c("accueil", "hero_title", "Centre de Formation").split("\n");

  const pathways = [
    {
      key: "formation", href: enrollmentHref(),
      label: c("accueil", "training_request_cta", "Je souhaite me former"),
      image: img("home-path-training", "/images/hero-formations.png"),
      Icon: GraduationCap,
    },
    {
      key: "espace", href: rentalHref(),
      label: c("accueil", "rental_request_cta", "Je souhaite louer un espace"),
      image: img("home-path-space", "/images/section-cabin.png"),
      Icon: DoorOpen,
    },
  ];

  const features = [
    { title: c("accueil", "f1_title", "Locations flexibles"),  desc: c("accueil", "f1_desc", "À l'heure, la demi-journée ou la journée"), Icon: Clock3 },
    { title: c("accueil", "f2_title", "Cabines équipées"),     desc: c("accueil", "f2_desc", "Tout le matériel professionnel est déjà sur place"), Icon: Sparkles },
    { title: c("accueil", "f3_title", "Sans engagement"),      desc: c("accueil", "f3_desc", "Aucune contrainte de bail, totale liberté"), Icon: DoorOpen },
    { title: c("accueil", "f4_title", "Espaces adaptés"),      desc: c("accueil", "f4_desc", "Conçus spécialement pour les métiers de la beauté"), Icon: PanelsTopLeft },
    { title: c("accueil", "f5_title", "Accueil cosy"),         desc: c("accueil", "f5_desc", "Des espaces d'accueil chaleureux pour vos clientes"), Icon: Armchair },
    { title: c("accueil", "f6_title", "Tarifs abordables"),    desc: c("accueil", "f6_desc", "Des prix transparents et compétitifs"), Icon: ReceiptText },
  ];
  const address = c("contact", "address", "21 Bis Rue de Faches, 59175 Vendeville");
  const email = c("contact", "email", "maison.beauxlieux@gmail.com");
  const phone = c("contact", "phone", "03.20.16.09.15");

  return (
    <div>
      <section className="relative h-[53svh] min-h-[400px] max-h-[520px] overflow-hidden sm:h-[59svh] sm:min-h-[460px] sm:max-h-[650px]" data-testid="section-hero">
        <div className="absolute inset-0">
          <OptimizedImage
            src={img("hero-main", "/images/hero-main.png")}
            alt="Maison Beauxlieux — espace coworking beauté et bien-être à Vendeville, près de Lille"
            className="h-full w-full object-cover"
            fetchPriority="high"
          />
          <div className="absolute inset-0 bg-black/40" />
        </div>
        <div className="relative flex h-full items-center justify-center pb-14 pt-20 text-center sm:pb-20">
          <div className="max-w-3xl px-6">
            <h1 className="text-balance font-serif text-[clamp(2.35rem,5.15vw,4.5rem)] font-bold leading-[1.08] tracking-wide text-white uppercase" data-testid="text-hero-title">
              {heroTitleLines.map((line, i) => (
                <span key={i}>
                  {i > 0 && <br className="hidden sm:block" />}
                  {i > 0 ? <>{" "}{line}</> : line}
                </span>
              ))}
            </h1>
            <p className="mt-5 font-sans text-sm font-medium uppercase tracking-[.22em] text-white sm:text-base">
              {c("accueil", "hero_subtitle", "Beauté & Bien-être")}
            </p>
          </div>
        </div>
      </section>

      <section className="bg-[#f9f6f2] pb-12 pt-px sm:pb-16" aria-label="Choisir votre parcours">
        <div className="relative z-10 mx-auto -mt-9 max-w-5xl space-y-6 px-5 sm:-mt-14 sm:space-y-8 sm:px-6">
          <nav aria-label="Formation ou location" className="grid gap-4 sm:grid-cols-2 sm:gap-6">
            {pathways.map(({ key, href, label, image, Icon }) => (
              <Link
                key={key}
                href={href}
                data-testid={`home-path-${key}`}
                className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-[#e6d9cc] bg-[#fffcf8] shadow-md shadow-stone-900/10 transition-shadow hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#885541]"
              >
                <div className="relative aspect-[2.25/1] overflow-hidden bg-[#e9dfd3] sm:aspect-[2.1/1]">
                  <OptimizedImage
                    src={image}
                    alt=""
                    fetchPriority="low"
                    sizes="(min-width: 1024px) 476px, (min-width: 640px) calc((100vw - 72px) / 2), calc(100vw - 40px)"
                    className="h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-105"
                  />
                  <span aria-hidden="true" className="absolute left-3 top-3 grid h-9 w-9 place-items-center rounded-lg bg-[#fffcf8] text-[#875442] shadow-sm sm:left-4 sm:top-4">
                    <Icon className="h-[18px] w-[18px]" />
                  </span>
                </div>
                <div className="flex flex-1 items-center justify-between gap-3 px-4 py-3.5 sm:px-5 sm:py-4">
                  <span className="min-w-0 break-words font-sans text-[17px] font-semibold leading-snug text-[#362820] sm:text-lg">{label}</span>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#f2e6db] text-[#875442] transition-colors group-hover:bg-[#875442] group-hover:text-white" aria-hidden="true">
                    <ArrowRight className="h-4 w-4" />
                  </span>
                </div>
              </Link>
            ))}
          </nav>
          <UpcomingSessions variant="home" />
        </div>
      </section>
      <section className="bg-[#fffcf8] py-12 sm:py-16" data-testid="section-welcome">
        <div className="mx-auto max-w-3xl px-5 sm:px-6 sm:text-center">
          <p className={eyebrow}>Bienvenue</p>
          <h2 className={`mt-3 ${sectionTitle}`}>{c("accueil", "welcome_heading", "Qui sommes-nous ?")}</h2>
          <p className={`mt-5 ${paragraph}`}>
            {c("accueil", "welcome_para1", "Bienvenue chez Maison Beauxlieux, votre havre de paix dédié à la beauté et au bien-être, situé au 21 Bis Rue de Faches à Vendeville, près de Lille.")}
          </p>
          <p className={`mt-3 ${paragraph}`}>
            {c("accueil", "welcome_para2", "Découvrez nos espaces professionnels, conçus pour inspirer tranquillité et créativité. Nos cabines et salles répondent parfaitement aux exigences des professionnelles de la beauté et du bien-être.")}
          </p>
          <p className={`mt-3 ${paragraph}`}>
            {c("accueil", "welcome_para3", "Optez pour une location flexible à la demi-journée, à la journée ou en forfait d'heures. Chez Maison Beauxlieux, chaque détail est soigneusement étudié pour enrichir votre expérience professionnelle.")}
          </p>
          <p className={`mt-3 ${paragraph}`}>
            {c("accueil", "welcome_para4", "Rejoignez la communauté Maison Beauxlieux et redéfinissez votre pratique professionnelle dans un espace où chaque détail est pensé pour votre succès.")}
          </p>
            <Button asChild variant="outline" className="mt-6 min-h-11 [--button-outline:#deccbd] text-[#744937] hover:bg-[#f6ede4]">
            <Link href="/a-propos" data-testid="button-read-more">En savoir plus <ArrowRight aria-hidden="true" /></Link>
          </Button>
        </div>
      </section>

      <section className="bg-[#f9f6f2] pt-12 sm:pt-16" data-testid="section-image-spaces">
        <div className="mx-auto max-w-5xl px-5 sm:px-6">
          <div className="grid overflow-hidden rounded-2xl border border-[#e6d9cc] bg-[#f0e4d8] md:grid-cols-2">
            <div className="relative min-h-48 bg-[#e1d1c3] sm:min-h-60 md:min-h-[300px]">
              <OptimizedImage
                src={img("section-cabin", "/images/section-cabin.png")}
                alt="Cabine de soins professionnelle"
                className="absolute inset-0 h-full w-full object-cover"
                sizes="(min-width: 1024px) 488px, (min-width: 768px) 50vw, 100vw"
                loading="lazy"
              />
            </div>
            <div className="flex flex-col justify-center p-6 sm:p-9">
              <h2 className={sectionTitle}>{c("accueil", "cabin_title", "Un espace qui vous ressemble")}</h2>
              <p className={`mt-4 ${paragraph}`}>{c("accueil", "cabin_desc", "Maison Beauxlieux a été créé par des professionnelles de la beauté et du bien-être qui connaissent vos besoins.")}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-[#f9f6f2] pb-12 pt-5 sm:pb-16 sm:pt-6" aria-label="Avantages de la location" data-testid="section-features">
        <div className="mx-auto max-w-5xl px-5 sm:px-6">
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {features.map(({ title, desc, Icon }, i) => (
              <li key={i} className="flex min-w-0 items-start gap-3 rounded-xl border border-[#e6d9cc] bg-[#fffcf8] p-4">
                <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#efe1d4] text-[#875442]"><Icon className="h-4 w-4" /></span>
                <div className="min-w-0">
                  <h3 className="break-words font-sans text-sm font-semibold text-[#362820]">{title}</h3>
                  <p className="mt-1 break-words text-sm leading-relaxed text-[#67564e]">{desc}</p>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-6 text-center sm:mt-8">
            <Button asChild className="min-h-11 bg-[#875442] px-5 text-white hover:bg-[#704332]">
              <Link href={rentalHref()} data-testid="button-features-reserve">Demander un créneau <ArrowRight aria-hidden="true" /></Link>
            </Button>
          </div>
        </div>
      </section>

      <CatalogLinks />

      <section className="relative isolate overflow-hidden bg-[#3e2d25]" data-testid="section-image-formations">
        <div className="absolute inset-0 -z-10">
          <OptimizedImage
            src={img("section-formation", "/images/section-formation.png")}
            alt="Illustration des formations professionnelles beauté — Maison Beauxlieux"
            className="h-full w-full object-cover"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-[#211510]/75 sm:bg-gradient-to-r sm:from-[#211510]/90 sm:to-[#211510]/30" />
        </div>
        <div className="mx-auto max-w-5xl px-5 py-12 sm:px-6 sm:py-16">
          <div className="max-w-lg">
            <h2 className="font-serif text-3xl font-semibold leading-tight text-white sm:text-4xl">
              {c("accueil", "formation_title", "Un lieu pensé pour vous")}
            </h2>
            <ul className="mt-5 grid gap-3">
              {[
                "Accès Wifi haut débit",
                "Aux normes d'hygiène",
                "Sans engagement pour une totale flexibilité",
                "Des espaces d'accueil cosy pour vos clientes",
                "Des tarifs abordables",
              ].map((item, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#efd2b7]" aria-hidden="true" />
                  <span className="text-sm leading-relaxed text-white">{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="bg-[#fffcf8] py-12 sm:py-16" data-testid="section-founder">
        <div className="mx-auto max-w-5xl px-5 sm:px-6">
          <div className="grid items-center gap-6 md:grid-cols-5 md:gap-10">
            <div className="md:col-span-2">
              <div className="aspect-[16/9] overflow-hidden rounded-2xl bg-[#e9dfd3] md:aspect-[4/5]">
                <OptimizedImage
                  src={img("section-beauty", "/images/section-beauty-products.png")}
                  alt="Maison Beauxlieux — espace professionnel beauté et bien-être à Vendeville"
                  className="h-full w-full object-cover"
                  sizes="(min-width: 1024px) 374px, (min-width: 768px) 40vw, 100vw"
                  loading="lazy"
                />
              </div>
            </div>
            <div className="md:col-span-3">
              <p className={eyebrow}>Le fondateur</p>
              <h2 className={`mt-3 ${sectionTitle}`}>Maison Beauxlieux</h2>
              <div className={`mt-5 space-y-3 ${paragraph}`}>
                <p>{c("accueil", "founder_para1", "Maison Beaux Lieux s'adresse à tous.tes les professionnel.les qui souhaitent exercer leur activité sereinement, en bénéficiant d'un cadre de qualité, d'outils adaptés et du soutien d'une communauté bienveillante.")}</p>
                <p>{c("accueil", "founder_para2", "Que vous soyez esthéticien.ne, formateur.trice ou praticien.ne du bien-être, vous trouverez ici un espace pensé pour vous — alliant formation professionnelle, location de cabines et co-working dédié aux métiers de la beauté.")}</p>
                <p>{c("accueil", "founder_para3", "Parce qu'exercer seul.e ne devrait pas signifier avancer seul.e, Maison Beaux Lieux a été conçue comme un lieu de vie professionnelle : un endroit où chacun peut développer son activité à son rythme, sans les contraintes d'un bail commercial classique, dans un espace pensé avec soin pour les métiers de la beauté.")}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-[#f9f6f2] py-12 sm:py-16" data-testid="section-location">
        <div className="mx-auto max-w-5xl px-5 sm:px-6">
          <header className="sm:text-center">
            <p className={eyebrow}>Rejoignez-nous</p>
            <h2 className={`mt-3 ${sectionTitle}`}>Accès</h2>
          </header>
          <div className="mt-5 grid gap-3 md:grid-cols-3">
            {[
              { label: "Adresse", text: `${address} (près de Lille)`, Icon: MapPin, href: "/contact" },
              { label: "E-mail", text: email, Icon: Mail, href: `mailto:${email}`, event: "click_email" },
              { label: "Téléphone", text: phone, Icon: Phone, href: `tel:${phone.replace(/[^\d+]/g, "")}`, event: "click_phone" },
            ].map(({ label, text, Icon, href, event }) => {
              const className = "group flex min-w-0 items-center gap-3 rounded-xl border border-[#e6d9cc] bg-[#fffcf8] p-4 hover:border-[#b68b76] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#875442]";
              const content = <>
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#efe1d4] text-[#875442]" aria-hidden="true"><Icon className="h-4 w-4" /></span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-[#362820]">{label}</span>
                  <span className="mt-0.5 block break-words text-sm leading-snug text-[#67564e] group-hover:underline">{text}</span>
                </span>
              </>;
              return event
                ? <a key={label} href={href} className={className} data-audience-click={event} data-audience-placement="access">{content}</a>
                : <Link key={label} href={href} className={className}>{content}</Link>;
            })}
          </div>
          <p className="mt-5 text-sm text-[#67564e] sm:text-center">
            {c("contact", "location_note", "Facilement accessible depuis toute la métropole lilloise.")}
          </p>
        </div>
      </section>

      <ReviewExcerpt />
      <PageFaq />

      <section className="relative isolate overflow-hidden bg-[#3e2d25]" data-testid="section-cta">
        <div className="absolute inset-0 -z-10">
          <OptimizedImage
            src={img("section-accueil", "/images/section-accueil.png")}
            alt="Contacter Maison Beauxlieux — coworking beauté Vendeville"
            className="h-full w-full object-cover"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-[#211510]/75" />
        </div>
        <div className="mx-auto max-w-2xl px-5 py-12 text-center sm:px-6 sm:py-16">
            <h2 className="font-serif text-3xl font-semibold text-white sm:text-4xl">
              {c("accueil", "cta_title", "Contactez-nous")}
            </h2>
            <p className="mt-4 leading-relaxed text-white">
              {c("accueil", "cta_desc", "Vous souhaitez plus d'informations sur nos offres de locations ou programmer une visite des lieux ?")}
            </p>
            <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
              <Button asChild className="min-h-11 border-transparent bg-[#fffcf8] px-5 text-[#493831] no-default-hover-elevate hover:bg-white">
                <Link href="/contact" data-testid="button-cta-contact">Nous contacter <ArrowRight aria-hidden="true" /></Link>
              </Button>
              <Button asChild variant="outline" className="min-h-11 [--button-outline:rgba(255,255,255,.6)] bg-transparent px-5 text-white no-default-hover-elevate hover:bg-white/15">
                <Link href="/mon-compte?vue=messages" data-testid="button-cta-reserve"><MessageSquareText aria-hidden="true" /> Suivre ma demande</Link>
              </Button>
            </div>
        </div>
      </section>
    </div>
  );
}
