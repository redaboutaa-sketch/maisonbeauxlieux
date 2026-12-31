// Accueil premium 2027 (maquette docs/maquettes/refonte-premium-2027.webp).
// Photos : uniquement des photos réelles des locaux. Chiffres, tarifs et dates : servis par le serveur ; rien n'est écrit en dur ici.
import { GoogleReviews } from "@/components/google-reviews";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { ArrowRight, Clock3, DoorOpen, Mail, MapPin, Phone } from "lucide-react";
import { enrollmentHref, rentalHref, shortSpaceName, type PublicSession } from "@shared/agenda";
import type { Space, Training } from "@shared/schema";
import { HOME_IMAGE_ALT_SECTION, isSiteMedia, type HomeImageKey } from "@shared/home-images";
import { placeAlt, placeImage, trainingPhoto, type PlaceName } from "@shared/images";
import { questionHref } from "@shared/support";
import { priceLabels, type PublicTarifs } from "@shared/tarif";
import { trainingPriceLabel } from "@shared/training-pricing";
import { APP_URL } from "@shared/visibility";
import { UpcomingSessions, sessionDates } from "@/components/agenda/public-sessions";
import { ContactLinks } from "@/components/contact-links";
import { LazyContactForm } from "@/components/lazy-contact-form";
import { OfferSection, useOffer } from "@/components/offer";
import { OptimizedImage } from "@/components/optimized-image";
import { Banner, CenteredTitle, container, GoldRule, lightButton, panel, paragraph, primaryButton, secondaryButton, sectionTitle } from "@/components/premium";
import { ReviewExcerpt } from "@/components/reviews/public-reviews";
import { Simulator } from "@/components/simulator";
import { PageFaq } from "@/lib/page-seo";
import { useSiteContent } from "@/lib/site-content";

// Textes du bandeau : modifiables dans l'administration (accueil.hero_heading / hero_lead).
export const HERO_HEADING = "Votre talent mérite un lieu d’exception.";
export const HERO_LEAD = "Apprenez un métier, lancez votre activité et développez votre clientèle en toute liberté.";
/** Formations mises en avant : la maquette en montre trois ; une formation désactivée est remplacée par la suivante. */
const featured = ["head-spa", "pose-gel-capsules", "extensions-de-cils", "rehaussement-cils-browlift", "maderotherapie-visage-corps", "hydra-face-peeling-nano"];
const shortNames: Record<string, string> = { "pose-gel-capsules": "Onglerie", "extensions-de-cils": "Extensions de cils", "head-spa": "Head Spa" };

const euros = (price: string) => Number(price).toLocaleString("fr-FR", { minimumFractionDigits: Number(price) % 1 ? 2 : 0, maximumFractionDigits: 2 });

function lowestHour(tarifs: PublicTarifs | undefined) {
  return (tarifs?.spaces ?? []).flatMap(s => s.formats.filter(f => f.formula === "hour" && f.price != null)).sort((a, b) => Number(a.price) - Number(b.price))[0];
}

/** Tarif horaire le plus bas de la grille en vigueur : « À partir de 12 € HT/h — 14,40 € TTC/h » (ou TTC seul en régime TTC). */
export function startingPrice(tarifs: PublicTarifs | undefined) {
  const lowest = lowestHour(tarifs);
  if (!lowest) return null;
  if (lowest.taxes === "HT" && lowest.priceTtc) return `À partir de ${euros(lowest.price!)} € HT/h — ${euros(lowest.priceTtc)} € TTC/h`;
  return `À partir de ${euros(lowest.price!)} € TTC/h`;
}

export default function Home() {
  const { c } = useSiteContent();
  const offer = useOffer();
  const spaces = useQuery<Space[]>({ queryKey: ["/api/spaces"] });
  const trainings = useQuery<Training[]>({ queryKey: ["/api/trainings"] });
  const tarifs = useQuery<PublicTarifs>({ queryKey: ["/api/tarifs"] });
  const sessions = useQuery<PublicSession[]>({ queryKey: ["/api/agenda/calendar?upcoming=1"], staleTime: 0 });

  const rooms = (spaces.data ?? []).filter(s => s.isActive).sort((a, b) => Number(a.hourlyPrice ?? 0) - Number(b.hourlyPrice ?? 0) || a.surface - b.surface);
  const catalogue = (trainings.data ?? []).filter(t => t.isActive);
  const selection = [...featured.flatMap(slug => catalogue.find(t => t.slug === slug) ?? []), ...catalogue.filter(t => !featured.includes(t.slug))].slice(0, 3);
  const nextOf = (id: number) => (sessions.data ?? []).find(s => s.trainingId === id && s.availability === "open");
  const lowest = lowestHour(tarifs.data), from = startingPrice(tarifs.data);

  // Image envoyée par l'administration (Images › Page d'accueil), sinon photo réelle des locaux.
  const slot = (key: HomeImageKey, place: PlaceName) => {
    const url = c("images", key), alt = c(HOME_IMAGE_ALT_SECTION, key).trim();
    return isSiteMedia(url) ? { src: url, alt: alt || "Maison Beaux Lieux à Vendeville" } : { src: placeImage(place), alt: placeAlt(place) };
  };
  const hero = slot("hero-main", "accueil");
  const financingHref = questionHref({ category: "financement" });
  const paths = [
    { key: "formation", title: "Se former", text: "Acquérir de nouvelles compétences professionnelles, en petit groupe.", action: "Découvrir les formations", href: "/formations", image: slot("home-path-training", "signature") },
    { key: "espace", title: "S’installer", text: "Disposer d’un espace esthétique équipé, sans bail commercial.", action: "Réserver un espace", href: "/espaces", image: slot("home-path-space", "essentiel") },
    { key: "activite", title: "Se développer", text: "Construire et fidéliser votre clientèle, à votre rythme.", action: "Lancer mon activité", href: "/lancez-votre-activite-beaute", image: { src: placeImage("equilibre"), alt: placeAlt("equilibre") } },
  ];
  const figures = [
    rooms.length > 0 && { value: rooms.length, before: "", after: "espaces professionnels", href: "/espaces" },
    catalogue.length > 0 && { value: catalogue.length, before: "", after: "formations disponibles", href: "/formations" },
    lowest && { value: `${euros(lowest.price!)} €`, before: "Dès", after: lowest.taxes === "HT" ? "HT/h" : "TTC/h", href: "/tarifs" },
  ].filter(f => !!f);
  const address = c("contact", "address", "21 Bis Rue de Faches, 59175 Vendeville");
  const email = c("contact", "email", "maison.beauxlieux@gmail.com");
  const phone = c("contact", "phone", "03.20.16.09.15");
  const hours = [c("contact", "hours_weekday", "Lun - Sam : 8h - 20h"), c("contact", "hours_weekend", "Dim : 9h - 18h")].filter(Boolean);
  const map = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`Maison Beaux Lieux, ${address}`)}`;

  return (
    <div className="bg-mbl-ivory text-mbl-ink">
      <Banner large image={hero.src} alt={hero.alt} position="center 62%" testId="section-hero" titleTestId="text-hero-title" title={c("accueil", "hero_heading", HERO_HEADING)}>
        <p className="mt-6 max-w-lg font-serif text-[1.35rem] font-medium leading-snug text-mbl-body sm:text-[1.5rem]">{c("accueil", "hero_lead", HERO_LEAD)}</p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <Link href="/formations" className={primaryButton} data-testid="button-hero-formations">Découvrir les formations</Link>
          <Link href="/espaces" className={secondaryButton} data-testid="button-hero-espaces">Réserver un espace</Link>
          <Link href={financingHref} className={secondaryButton} data-testid="button-hero-financement">Étudier mon financement</Link>
        </div>
        <GoogleReviews variant="compact" page="accueil" className="mt-4" />
      </Banner>

      {figures.length > 0 && <section className="border-y border-mbl-line bg-mbl-cream" aria-label="Maison Beaux Lieux en chiffres" data-testid="section-figures">
        <ul className={`${container} grid py-2 md:grid-cols-3 md:py-6`}>
          {figures.map((f, i) => <li key={f.href} className={`text-center font-serif text-[1.45rem] italic leading-tight text-mbl-ink lg:text-[1.75rem] ${i ? "border-t border-mbl-line md:border-l md:border-t-0 md:border-mbl-gold/60" : ""}`}>
            <Link href={f.href} className="block py-3 hover:text-mbl-gold-dark md:py-1">{f.before} <strong className="text-[1.25em] font-semibold text-mbl-gold-dark">{f.value}</strong> {f.after}</Link></li>)}
        </ul>
        {from && <p className="sr-only" data-testid="text-hero-starting-price">{from}</p>}
      </section>}

      <section className="py-14 sm:py-16" aria-labelledby="project">
        <div className={container}>
          <CenteredTitle id="project" lead="Une même maison, à Vendeville près de Lille, pour apprendre, exercer et faire grandir votre activité beauté.">Se former, s’installer, se développer</CenteredTitle>
          <div className="mt-9 grid gap-5 md:grid-cols-3 lg:gap-7">
            {paths.map(p => <Link key={p.key} href={p.href} data-testid={`home-path-${p.key}`}
              className="group relative isolate flex min-h-[21rem] flex-col items-start justify-end overflow-hidden rounded-xl p-6 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-mbl-gold-dark lg:min-h-[26rem] lg:p-8">
              <OptimizedImage src={p.image.src} alt={p.image.alt} loading="lazy" sizes="(min-width: 768px) 33vw, 100vw" className="absolute inset-0 -z-20 h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]" data-testid={`img-home-path-${p.key}`} />
              <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-[#2b211b]/95 via-[#2b211b]/60 to-[#2b211b]/5" />
              <h3 className="font-serif text-[1.9rem] leading-tight text-white lg:text-[2.2rem]">{p.title}</h3>
              <span className="mt-2 leading-relaxed text-white">{p.text}</span>
              <span className={`${lightButton} mt-5`}>{p.action}</span>
            </Link>)}
          </div>
        </div>
      </section>

      <OfferSection />

      {selection.length > 0 && <section className={offer ? "py-14 sm:py-16" : "pb-14 sm:pb-16"} aria-labelledby="trainings" data-testid="section-trainings">
        <div className={container}>
          <CenteredTitle id="trainings">Nos formations phares</CenteredTitle>
          <ul className="mt-9 grid gap-5 md:grid-cols-3 lg:gap-7">
            {selection.map(t => {
              const photo = trainingPhoto(t), next = nextOf(t.id);
              return <li key={t.id}><Link href={`/formations/${t.slug}`} data-testid={`home-training-${t.slug}`} className="group flex h-full flex-col overflow-hidden rounded-xl bg-mbl-sand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-mbl-gold-dark">
                <span className="block aspect-[1.55/1] overflow-hidden"><OptimizedImage src={photo.src} alt={photo.alt} loading="lazy" sizes="(min-width: 768px) 33vw, 100vw" className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]" /></span>
                <span className="flex flex-1 flex-col px-5 pb-5 pt-4">
                  <span className="flex items-center justify-between gap-3"><h3 className="font-serif text-[1.6rem] leading-tight text-mbl-ink">{shortNames[t.slug] ?? t.title}</h3><ArrowRight className="h-5 w-5 shrink-0 text-mbl-gold-dark transition-transform group-hover:translate-x-1" strokeWidth={1.5} aria-hidden /></span>
                  <span className="mt-1 text-sm text-mbl-body">{[t.duration !== "À définir" && t.duration, `${trainingPriceLabel(t)} TTC`].filter(Boolean).join(" · ")}</span>
                  <span className="mt-1 text-sm text-mbl-body">{next ? `Prochaine session : ${sessionDates(next).replace(/^Du /, "du ")}` : "Dates à venir"}</span>
                  <span className="mt-3 text-sm font-semibold text-mbl-ink underline decoration-mbl-gold underline-offset-4">Découvrir</span>
                </span>
              </Link></li>;
            })}
          </ul>
          <p className="mt-8 text-center"><Link href="/formations" className={secondaryButton}>Voir les {catalogue.length} formations</Link></p>
        </div>
      </section>}

      <section className="border-y border-mbl-line bg-mbl-cream py-14 sm:py-16" data-testid="section-sessions"><div className={container}><UpcomingSessions variant="home" /></div></section>

      {rooms.length > 0 && <section className="py-14 sm:py-16" aria-labelledby="spaces" data-testid="section-spaces">
        <div className={container}>
          <CenteredTitle id="spaces" lead="Des espaces équipés à louer à l’heure, à la demi-journée, à la journée ou avec un pack d’heures, sans bail commercial.">Nos {rooms.length} espaces de coworking beauté</CenteredTitle>
          <ul className="mt-9 grid gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 lg:gap-x-7">
            {rooms.map(room => {
              const t = tarifs.data?.spaces.find(s => s.id === room.id);
              const hour = t?.formats.find(f => f.formula === "hour" && f.price != null);
              const label = hour ? priceLabels(hour, Boolean(t?.seats)) : null;
              return <li key={room.id} data-testid={`home-space-${room.slug}`}><Link href={`/espaces/${room.slug}`} className="group block rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-mbl-gold-dark">
                <span className="block aspect-[1.4/1] overflow-hidden rounded-xl bg-mbl-sand">{room.imageUrl && <OptimizedImage src={room.imageUrl} alt={room.imageAlt || `${shortSpaceName(room.name)}, Maison Beaux Lieux à Vendeville`} loading="lazy" className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]" sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" />}</span>
                <span className="mt-4 flex items-baseline justify-between gap-3"><h3 className="font-serif text-2xl text-mbl-ink">{shortSpaceName(room.name)}</h3><span className="text-sm text-mbl-body">{room.surface} m²</span></span>
                <span className="mt-1 block text-sm text-mbl-body">{room.usageTypes.slice(0, 2).join(", ")}</span>
                {label && <span className="mt-2 block text-sm text-mbl-ink"><strong>{label.amount}</strong> {label.unit}{label.ttcHint && <span className="text-mbl-body"> · {label.ttcHint}</span>}</span>}
              </Link></li>;
            })}
          </ul>
          <div className="mt-10 flex flex-col justify-center gap-3 sm:flex-row">
            <Link href={rentalHref()} className={primaryButton} data-testid="button-spaces-request">Demander un créneau</Link>
            <Link href="/espaces#comparer" className={secondaryButton}>Comparer les espaces</Link>
          </div>
        </div>
      </section>}

      <section className="border-y border-mbl-line bg-mbl-sand/60 py-14 sm:py-16" id="simulateur" aria-labelledby="simulator" data-testid="section-simulator">
        <div className={container}>
          <CenteredTitle id="simulator" lead="Choisissez votre activité et votre rythme : le total et la formule la moins chère s’affichent, au tarif en vigueur.">Estimez le coût de votre location</CenteredTitle>
          <div className="mt-9"><Simulator /></div>
        </div>
      </section>

      <section className="py-14 sm:py-16" aria-labelledby="application" data-testid="section-app">
        <div className={`${container} grid items-center gap-10 md:grid-cols-[1fr_auto] lg:px-24`}>
          <div>
            <h2 id="application" className={sectionTitle}>Votre espace, depuis votre téléphone</h2><GoldRule className="mt-3" />
            <p className={`mt-5 max-w-xl ${paragraph}`}>L’application Maison Beaux Lieux s’ouvre dans votre navigateur, sans téléchargement. Vous y consultez les espaces et leurs disponibilités, vous demandez un créneau et vous retrouvez vos réservations et vos packs d’heures.</p>
            <a href={APP_URL} className={`${primaryButton} mt-7`} data-testid="link-home-app">Ouvrir l’application</a>
          </div>
          <img src="/images/application-accueil.webp" alt="Écran d’accueil de l’application Maison Beaux Lieux" width={390} height={780} loading="lazy" className="mx-auto h-auto w-[13.5rem] rounded-[1.6rem] border-[6px] border-mbl-brown" />
        </div>
      </section>

      <section className="border-y border-mbl-line bg-mbl-cream py-14 sm:py-16" aria-labelledby="financing" data-testid="section-financing">
        <div className={`${container} grid gap-10 lg:grid-cols-[1.4fr_1fr] lg:gap-16`}>
          <div>
            <h2 id="financing" className={sectionTitle}>Financer votre formation</h2><GoldRule className="mt-3" />
            <p className={`mt-5 max-w-2xl ${paragraph}`}>Selon votre situation et la formation choisie, une prise en charge peut être étudiée : CPF, OPCO, FAFCEA ou AIF. Rien n’est acquis d’avance : l’organisme financeur décide.</p>
            <ol className="mt-6 grid gap-6 sm:grid-cols-3">
              {[["Votre projet", "Vous choisissez une formation et une date."], ["Votre situation", "Vous nous indiquez votre statut : salarié·e, indépendant·e ou en recherche d’emploi."], ["La vérification", "L’équipe étudie votre demande et vous répond, avec ou sans prise en charge possible."]].map(([title, text]) =>
                <li key={title} className="border-t border-mbl-taupe pt-4"><h3 className="font-serif text-xl">{title}</h3><p className="mt-1 text-sm leading-relaxed text-mbl-body">{text}</p></li>)}
            </ol>
            <Link href={financingHref} className={`${primaryButton} mt-8`} data-testid="button-financing">Étudier mon financement</Link>
          </div>
          <aside className={`${panel} self-start p-6 sm:p-7`} aria-label="Organisme de formation">
            <h3 className="font-serif text-2xl text-mbl-ink">Tech Formation Nord, organisme de formation</h3>
            <img src="/images/qualiopi.jpeg" alt="Logo Qualiopi, processus certifié" width={96} height={96} loading="lazy" className="mt-5 h-20 w-auto rounded bg-white" />
            <p className="mt-4 text-sm leading-relaxed text-mbl-body">Tech Formation Nord est titulaire de la certification Qualiopi, délivrée au titre de la catégorie « Actions de formation ».</p>
            <a href="/qualiopi-certificat.pdf" target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-mbl-ink underline decoration-mbl-gold underline-offset-4">Consulter le certificat</a>
            <p className="mt-3 border-t border-mbl-line pt-3 text-sm text-mbl-body">Cette certification ne garantit pas le financement d’une formation.</p>
          </aside>
        </div>
      </section>

      <ReviewExcerpt />

      <section className="py-14 sm:py-16" data-testid="section-founder">
        <div className={`${container} max-w-5xl`}>
          <div>
            <h2 className={sectionTitle}>Un lieu pensé pour les métiers de la beauté</h2><GoldRule className="mt-3" />
            <div className={`mt-5 space-y-3 ${paragraph}`}>
              <p>{c("accueil", "founder_para1", "Maison Beaux Lieux s'adresse à tous.tes les professionnel.les qui souhaitent exercer leur activité sereinement, en bénéficiant d'un cadre de qualité, d'outils adaptés et du soutien d'une communauté bienveillante.")}</p>
              <p>{c("accueil", "founder_para2", "Que vous soyez esthéticien.ne, formateur.trice ou praticien.ne du bien-être, vous trouverez ici un espace pensé pour vous — alliant formation professionnelle, location de cabines et co-working dédié aux métiers de la beauté.")}</p>
            </div>
            <ul className="mt-6 grid gap-x-8 gap-y-3 sm:grid-cols-2">
              {[["f1", "Locations flexibles", "À l'heure, la demi-journée ou la journée"], ["f2", "Cabines équipées", "Tout le matériel professionnel est déjà sur place"], ["f3", "Sans engagement", "Aucune contrainte de bail, totale liberté"], ["f4", "Espaces adaptés", "Conçus spécialement pour les métiers de la beauté"], ["f5", "Accueil cosy", "Des espaces d'accueil chaleureux pour vos clientes"], ["f6", "Tarifs abordables", "Des prix transparents et compétitifs"]].map(([k, title, desc]) =>
                <li key={k} className="border-t border-mbl-beige pt-3 text-sm"><strong className="font-semibold text-mbl-ink">{c("accueil", `${k}_title`, title)}</strong><span className="block text-mbl-body">{c("accueil", `${k}_desc`, desc)}</span></li>)}
            </ul>
            <Link href="/a-propos" className={`${secondaryButton} mt-7`}>Découvrir la maison</Link>
          </div>
        </div>
      </section>

      <GoogleReviews variant="full" page="accueil" />

      <PageFaq />

      <section className="border-t border-mbl-line bg-white py-14 sm:py-16" data-testid="section-contact-form" aria-label="Contact et demande de rappel">
        <div className="mx-auto max-w-3xl px-5 sm:px-6"><LazyContactForm title="Écrivez-nous ou demandez un rappel" /></div>
      </section>

      <section className="py-14 sm:py-16" data-testid="section-location" aria-labelledby="access">
        <div className={container}>
          <CenteredTitle id="access" lead={c("contact", "location_note", "Facilement accessible depuis toute la métropole lilloise.")}>Nous rendre visite</CenteredTitle>
          <div className="mt-9 grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "Adresse", text: `${address} (près de Lille)`, Icon: MapPin, href: map, event: "click_directions", external: true },
              { label: "Téléphone", text: phone, Icon: Phone, href: `tel:${phone.replace(/[^\d+]/g, "")}`, event: "click_phone" },
              { label: "E-mail", text: email, Icon: Mail, href: `mailto:${email}`, event: "click_email" },
              { label: "Horaires", text: hours.join(" · "), Icon: Clock3 },
            ].map(({ label, text, Icon, href, event, external }) => {
              const content = <><Icon className="mt-1 h-5 w-5 shrink-0 text-mbl-gold-dark" strokeWidth={1.5} aria-hidden /><span className="min-w-0"><span className="block font-serif text-xl font-semibold">{label}</span><span className="mt-0.5 block break-words text-sm text-mbl-body">{text}</span></span></>;
              const cls = "flex min-w-0 items-start gap-3 border-t border-mbl-beige pt-4";
              return href ? <a key={label} href={href} className={`${cls} hover:border-mbl-gold`} data-audience-click={event} data-audience-placement="access" {...(external && { target: "_blank", rel: "noopener noreferrer" })}>{content}</a> : <div key={label} className={cls}>{content}</div>;
            })}
          </div>
          <div className="mt-8 flex justify-center"><ContactLinks app /></div>
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <Link href={questionHref({ category: "visite" })} className={primaryButton}><DoorOpen className="h-5 w-5" strokeWidth={1.5} aria-hidden /> Programmer une visite</Link>
            <Link href="/contact" className={secondaryButton} data-testid="button-cta-contact">Nous contacter</Link>
            <Link href={enrollmentHref()} className={secondaryButton}>Demander mon inscription</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
