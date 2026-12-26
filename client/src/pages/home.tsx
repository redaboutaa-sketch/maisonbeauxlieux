// Accueil premium (refonte du 16/12/2026, maquette docs/maquettes/refonte-accueil.webp).
// Photos : uniquement les photos réelles des espaces (médiathèque). Tarifs : grille publique servie par le serveur
// (/api/tarifs, régime HT/TTC en vigueur) ; aucun montant n'est écrit dans ce composant.
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { enrollmentHref, rentalHref, shortSpaceName } from "@shared/agenda";
import { questionHref } from "@shared/support";
import { priceLabels, type PublicTarifs } from "@shared/tarif";
import type { Space } from "@shared/schema";
import { HOME_IMAGE_ALT_SECTION, homeDefaultPhotos, isSiteMedia, type HomeImageKey } from "@shared/home-images";
import { UpcomingSessions } from "@/components/agenda/public-sessions";
import { ReviewExcerpt } from "@/components/reviews/public-reviews";
import { useSiteContent } from "@/lib/site-content";
import { PageFaq } from "@/lib/page-seo";
import { OptimizedImage } from "@/components/optimized-image";
import { ContactLinks } from "@/components/contact-links";
import {
  Armchair, ArrowRight, BadgeCheck, CalendarDays, Clock3, DoorOpen, GraduationCap, Mail, MapPin, PanelsTopLeft, Phone, ReceiptText, Sparkles,
} from "lucide-react";

const eyebrow = "text-[11px] font-semibold uppercase tracking-[.22em] text-mbl-gold-dark";
const sectionTitle = "font-serif text-3xl leading-tight text-mbl-ink sm:text-4xl";
const paragraph = "text-[15px] leading-relaxed text-mbl-body sm:text-base";
export const primaryButton = "inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-mbl-gold px-6 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-mbl-gold-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mbl-gold-dark";
export const secondaryButton = "inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-mbl-gold bg-white/60 px-6 text-sm font-semibold text-mbl-gold-dark transition-colors hover:bg-mbl-cream focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mbl-gold-dark";
// Textes du hero (refonte) : modifiables dans l'administration (accueil.hero_heading / hero_lead) ; les anciennes clés
// hero_title / hero_subtitle de l'ancien bandeau ne sont plus affichées et restent en base, intactes.
export const HERO_HEADING = "Formez-vous. Lancez-vous. Développez votre activité.";
export const HERO_LEAD = "Votre centre de formation esthétique et vos espaces professionnels dédiés aux métiers de la beauté et du bien-être, à Vendeville, près de Lille.";
const card = "rounded-2xl border border-mbl-line bg-white/80 shadow-sm shadow-stone-900/5";

const euros = (price: string) => Number(price).toLocaleString("fr-FR", { minimumFractionDigits: Number(price) % 1 ? 2 : 0, maximumFractionDigits: 2 });

/** Tarif horaire le plus bas de la grille en vigueur : « À partir de 12 € HT/h — 14,40 € TTC/h » (ou TTC seul en régime TTC). */
export function startingPrice(tarifs: PublicTarifs | undefined) {
  const hours = (tarifs?.spaces ?? []).flatMap(s => s.formats.filter(f => f.formula === "hour" && f.price != null));
  const lowest = hours.sort((a, b) => Number(a.price) - Number(b.price))[0];
  if (!lowest) return null;
  if (lowest.taxes === "HT" && lowest.priceTtc) return `À partir de ${euros(lowest.price!)} € HT/h — ${euros(lowest.priceTtc)} € TTC/h`;
  return `À partir de ${euros(lowest.price!)} € TTC/h`;
}

export default function Home() {
  const { c } = useSiteContent();
  const spaces = useQuery<Space[]>({ queryKey: ["/api/spaces"] });
  const tarifs = useQuery<PublicTarifs>({ queryKey: ["/api/tarifs"] });
  // Photos : image propre à chaque emplacement si l'administration en a envoyé une (Images › Page d'accueil),
  // sinon repli sur la photo réelle d'un espace (homeDefaultPhotos, logique inchangée depuis la refonte).
  const defaults = homeDefaultPhotos(spaces.data ?? []);
  const { rooms, "hero-main": largest } = defaults;
  const custom = (key: HomeImageKey) => { const url = c("images", key); return isSiteMedia(url) ? url : null; };
  const customAlt = (key: HomeImageKey) => c(HOME_IMAGE_ALT_SECTION, key).trim();
  const photo = (s?: Space) => s?.imageUrl || null;
  const slotImage = (key: HomeImageKey) => custom(key) ?? photo(defaults[key]);
  const heroCustom = custom("hero-main");
  const heroImage = slotImage("hero-main");
  const heroAlt = heroCustom ? customAlt("hero-main") || "Maison Beaux Lieux à Vendeville"
    : customAlt("hero-main") || largest?.imageAlt || (largest ? `Photo de l’${shortSpaceName(largest.name)} à Maison Beaux Lieux, Vendeville` : "");
  const from = startingPrice(tarifs.data);
  const packFrom = (tarifs.data?.spaces ?? []).flatMap(s => s.packs).sort((a, b) => Number(a.price) - Number(b.price))[0];
  const packHours = Array.from(new Set((tarifs.data?.spaces ?? []).flatMap(s => s.packs.map(p => p.hours)))).sort((a, b) => a - b);

  const pathways = [
    {
      key: "formation", title: "Je souhaite me former", Icon: GraduationCap, image: slotImage("home-path-training"), alt: customAlt("home-path-training"),
      text: "Des formations esthétiques professionnelles en petits groupes, à Vendeville.",
      links: [
        { label: "Découvrir les formations", href: "/formations" },
        { label: "Consulter les prochaines dates", href: "/calendrier" },
        { label: "Étudier mon financement", href: questionHref({ category: "financement" }) },
        { label: "Demander mon inscription", href: enrollmentHref() },
      ],
    },
    {
      key: "espace", title: "Je souhaite louer un espace", Icon: DoorOpen, image: slotImage("home-path-space"), alt: customAlt("home-path-space"),
      text: "Des espaces professionnels équipés pour accueillir votre propre clientèle.",
      links: [
        { label: `Découvrir les ${rooms.length || "six"} espaces professionnels`, href: "/espaces" },
        { label: "Consulter les tarifs", href: "/tarifs" },
        { label: "Demander un créneau", href: rentalHref() },
        { label: "Programmer une visite", href: questionHref({ category: "visite" }) },
      ],
    },
  ];
  const features = [
    { title: c("accueil", "f1_title", "Locations flexibles"), desc: c("accueil", "f1_desc", "À l'heure, la demi-journée ou la journée"), Icon: Clock3 },
    { title: c("accueil", "f2_title", "Cabines équipées"), desc: c("accueil", "f2_desc", "Tout le matériel professionnel est déjà sur place"), Icon: Sparkles },
    { title: c("accueil", "f3_title", "Sans engagement"), desc: c("accueil", "f3_desc", "Aucune contrainte de bail, totale liberté"), Icon: DoorOpen },
    { title: c("accueil", "f4_title", "Espaces adaptés"), desc: c("accueil", "f4_desc", "Conçus spécialement pour les métiers de la beauté"), Icon: PanelsTopLeft },
    { title: c("accueil", "f5_title", "Accueil cosy"), desc: c("accueil", "f5_desc", "Des espaces d'accueil chaleureux pour vos clientes"), Icon: Armchair },
    { title: c("accueil", "f6_title", "Tarifs abordables"), desc: c("accueil", "f6_desc", "Des prix transparents et compétitifs"), Icon: ReceiptText },
  ];
  const address = c("contact", "address", "21 Bis Rue de Faches, 59175 Vendeville");
  const email = c("contact", "email", "maison.beauxlieux@gmail.com");
  const phone = c("contact", "phone", "03.20.16.09.15");
  const hours = [c("contact", "hours_weekday", "Lun - Sam : 8h - 20h"), c("contact", "hours_weekend", "Dim : 9h - 18h")].filter(Boolean);

  return (
    <div className="bg-mbl-ivory text-mbl-ink">
      {/* ——— Hero : texte et boutons à gauche, photo réelle à droite (empilés sur mobile) ——— */}
      <section className="mx-auto grid max-w-7xl items-center gap-8 px-5 pb-12 pt-28 sm:px-8 sm:pt-32 lg:grid-cols-[1.05fr_1fr] lg:gap-12 lg:pb-16" data-testid="section-hero">
        <div className="min-w-0">
          <p className={eyebrow}>Maison Beaux Lieux · Vendeville, près de Lille</p>
          <h1 className="mt-4 text-balance font-serif text-[clamp(2.2rem,4.6vw,3.9rem)] leading-[1.08] text-mbl-ink" data-testid="text-hero-title">
            {c("accueil", "hero_heading", HERO_HEADING)}
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-mbl-body">
            {c("accueil", "hero_lead", HERO_LEAD)}
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <Link href="/formations" className={primaryButton} data-testid="button-hero-formations">Découvrir les formations <ArrowRight className="h-4 w-4" aria-hidden /></Link>
            <Link href="/espaces" className={secondaryButton} data-testid="button-hero-espaces">Découvrir les espaces et les tarifs</Link>
          </div>
          {from && <p className="mt-5 text-sm font-medium text-mbl-taupe" data-testid="text-hero-starting-price">{from}</p>}
        </div>
        <div className="relative min-w-0">
          <div className="aspect-[4/3] overflow-hidden rounded-3xl bg-mbl-sand shadow-lg shadow-stone-900/10 lg:aspect-[5/4]">
            {heroImage && <OptimizedImage src={heroImage} alt={heroAlt}
              className="h-full w-full object-cover" fetchPriority="high" sizes="(min-width: 1024px) 600px, 100vw" data-testid="img-home-hero" />}
          </div>
          {!heroCustom && largest && <p className="mt-2 text-right text-xs text-mbl-muted">{shortSpaceName(largest.name)} · {largest.surface} m²</p>}
        </div>
      </section>

      {/* ——— Deux parcours de même importance ——— */}
      <section className="mx-auto max-w-7xl px-5 pb-14 sm:px-8" aria-label="Choisir votre parcours">
        <div className="grid gap-6 md:grid-cols-2">
          {pathways.map(({ key, title, text, Icon, image, alt, links }) => (
            <article key={key} className={`${card} flex min-w-0 flex-col overflow-hidden`} data-testid={`home-path-${key}`}>
              <div className="aspect-[2.2/1] overflow-hidden bg-mbl-sand">
                {image && <OptimizedImage src={image} alt={alt} loading="lazy" className="h-full w-full object-cover" sizes="(min-width: 768px) 50vw, 100vw" data-testid={`img-home-path-${key}`} />}
              </div>
              <div className="flex flex-1 flex-col p-6 sm:p-7">
                <h2 className="flex items-center gap-3 font-serif text-2xl text-mbl-ink sm:text-[1.7rem]">
                  <span aria-hidden className="grid h-10 w-10 place-items-center rounded-xl bg-mbl-cream text-mbl-gold-dark"><Icon className="h-5 w-5" /></span>{title}
                </h2>
                <p className={`mt-3 ${paragraph}`}>{text}</p>
                <ul className="mt-5 grid gap-2">
                  {links.map(l => <li key={l.label}>
                    <Link href={l.href} className="group flex min-h-11 items-center justify-between gap-3 rounded-lg border border-mbl-line bg-mbl-ivory px-4 text-sm font-medium text-mbl-ink hover:border-mbl-gold hover:bg-white">
                      {l.label}<ArrowRight className="h-4 w-4 text-mbl-gold-dark transition-transform group-hover:translate-x-0.5" aria-hidden />
                    </Link>
                  </li>)}
                </ul>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* ——— 1. Prochaines formations ——— */}
      <section className="bg-mbl-cream py-14" data-testid="section-sessions">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <UpcomingSessions variant="home" />
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/calendrier" className={secondaryButton}><CalendarDays className="h-4 w-4" aria-hidden /> Voir le calendrier des formations</Link>
          </div>
        </div>
      </section>

      {/* ——— 2. Les espaces professionnels (photos réelles, tarifs de la grille) ——— */}
      {rooms.length > 0 && <section className="py-16" data-testid="section-spaces">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <p className={eyebrow}>Location d’espaces</p>
          <h2 className={`mt-3 ${sectionTitle}`}>Les {rooms.length} espaces professionnels</h2>
          <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {rooms.map(room => {
              const t = tarifs.data?.spaces.find(s => s.id === room.id);
              const hour = t?.formats.find(f => f.formula === "hour" && f.price != null);
              const label = hour ? priceLabels(hour, Boolean(t?.seats)) : null;
              return <li key={room.id} className={`${card} overflow-hidden`} data-testid={`home-space-${room.slug}`}>
                <Link href={`/espaces/${room.slug}`} className="block">
                  <div className="aspect-[4/3] overflow-hidden bg-mbl-sand">
                    {room.imageUrl && <OptimizedImage src={room.imageUrl} alt={room.imageAlt || `Photo de l’${shortSpaceName(room.name)}`} loading="lazy" className="h-full w-full object-cover transition-transform duration-500 hover:scale-[1.03]" sizes="(min-width: 1024px) 400px, (min-width: 640px) 50vw, 100vw" />}
                  </div>
                  <div className="p-5">
                    <h3 className="font-serif text-xl text-mbl-ink">{shortSpaceName(room.name)}</h3>
                    <p className="mt-1 text-sm text-mbl-muted">{room.surface} m² · {room.usageTypes.slice(0, 2).join(", ")}</p>
                    {label && <p className="mt-3 text-sm text-mbl-ink"><strong className="text-base">{label.amount}</strong> {label.unit}{label.ttcHint && <span className="block text-xs text-mbl-muted">{label.ttcHint}</span>}</p>}
                  </div>
                </Link>
              </li>;
            })}
          </ul>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link href={rentalHref()} className={primaryButton} data-testid="button-spaces-request">Demander un créneau <ArrowRight className="h-4 w-4" aria-hidden /></Link>
            <Link href="/tarifs" className={secondaryButton}>Consulter tous les tarifs</Link>
          </div>
        </div>
      </section>}

      {/* ——— 3. Solutions de location et forfaits (montants de la grille) ——— */}
      <section className="bg-mbl-cream py-16" data-testid="section-solutions">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <p className={eyebrow}>Solutions</p>
          <h2 className={`mt-3 ${sectionTitle}`}>Location ponctuelle ou forfait d’heures</h2>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            <div className={`${card} p-6 sm:p-7`}>
              <h3 className="font-serif text-2xl">Location ponctuelle</h3>
              <p className={`mt-3 ${paragraph}`}>À l’heure, à la demi-journée (4 h) ou à la journée (7 h), sans engagement et sans supplément le week-end.</p>
              {from && <p className="mt-4 text-sm font-medium text-mbl-taupe">{from}</p>}
              <Link href={rentalHref()} className={`${primaryButton} mt-6`}>Demander un créneau</Link>
            </div>
            <div className={`${card} p-6 sm:p-7`}>
              <h3 className="font-serif text-2xl">Forfaits d’heures</h3>
              <p className={`mt-3 ${paragraph}`}>{packHours.length ? `Packs de ${packHours.map(h => `${h} h`).join(", ")} prépayés, utilisables dans l’espace choisi pendant leur durée de validité.` : "Packs d’heures prépayés, utilisables dans l’espace choisi."}</p>
              {packFrom && <p className="mt-4 text-sm font-medium text-mbl-taupe">À partir de {euros(packFrom.price)} € TTC</p>}
              <Link href="/tarifs#acheter-un-pack" className={`${secondaryButton} mt-6`}>Voir les forfaits</Link>
            </div>
          </div>
        </div>
      </section>

      {/* ——— 4. Avantages du coworking beauté ——— */}
      <section className="py-16" aria-labelledby="advantages" data-testid="section-features">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <p className={eyebrow}>Coworking beauté</p>
          <h2 id="advantages" className={`mt-3 ${sectionTitle}`}>Les avantages du coworking beauté</h2>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map(({ title, desc, Icon }) => (
              <li key={title} className={`${card} flex items-start gap-3 p-5`}>
                <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-mbl-cream text-mbl-gold-dark"><Icon className="h-5 w-5" /></span>
                <div><h3 className="font-semibold text-mbl-ink">{title}</h3><p className="mt-1 text-sm leading-relaxed text-mbl-body">{desc}</p></div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ——— 5. De la formation à l'installation professionnelle ——— */}
      <section className="bg-mbl-brown py-16 text-mbl-ivory" data-testid="section-installation">
        <div className="mx-auto grid max-w-7xl items-center gap-8 px-5 sm:px-8 lg:grid-cols-[1.2fr_1fr]">
          <div>
            <h2 className="font-serif text-3xl leading-tight sm:text-4xl">Formez-vous aujourd’hui. Lancez votre activité demain.</h2>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-mbl-sand">
              Maison Beaux Lieux vous accompagne dans l’apprentissage de nouvelles compétences et le développement de votre activité. Après votre formation, profitez de nos espaces professionnels équipés pour accueillir votre propre clientèle, sans les contraintes d’un bail commercial classique.
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Link href="/coworking-beaute-lille" className={primaryButton}>Découvrir le coworking beauté</Link>
              <Link href={questionHref({ category: "projet" })} className="inline-flex min-h-12 items-center justify-center rounded-lg border border-mbl-sand/60 px-6 text-sm font-semibold text-mbl-ivory hover:bg-white/10" data-testid="button-installation-project">Être accompagné dans mon projet</Link>
            </div>
          </div>
          <ul className="grid gap-3 text-sm">
            <li className="rounded-xl border border-white/15 bg-white/5 p-4"><strong className="block font-serif text-lg">Location ponctuelle</strong>À l’heure, à la demi-journée ou à la journée.</li>
            <li className="rounded-xl border border-white/15 bg-white/5 p-4"><strong className="block font-serif text-lg">Forfaits d’heures</strong>Des heures prépayées dans l’espace de votre choix.</li>
          </ul>
        </div>
      </section>

      {/* ——— 6. Équipe et réassurance ——— */}
      <section className="py-16" data-testid="section-founder">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 sm:px-8 lg:grid-cols-[1.3fr_1fr]">
          <div>
            <p className={eyebrow}>L’équipe</p>
            <h2 className={`mt-3 ${sectionTitle}`}>Un lieu pensé pour les métiers de la beauté</h2>
            <div className={`mt-5 space-y-3 ${paragraph}`}>
              <p>{c("accueil", "founder_para1", "Maison Beaux Lieux s'adresse à tous.tes les professionnel.les qui souhaitent exercer leur activité sereinement, en bénéficiant d'un cadre de qualité, d'outils adaptés et du soutien d'une communauté bienveillante.")}</p>
              <p>{c("accueil", "founder_para2", "Que vous soyez esthéticien.ne, formateur.trice ou praticien.ne du bien-être, vous trouverez ici un espace pensé pour vous — alliant formation professionnelle, location de cabines et co-working dédié aux métiers de la beauté.")}</p>
            </div>
            <Link href="/a-propos" className={`${secondaryButton} mt-6`}>En savoir plus</Link>
          </div>
          <aside className={`${card} p-6`} aria-label="Certification">
            <div className="flex items-center gap-4">
              <img src="/images/qualiopi.jpeg" alt="Logo Qualiopi, processus certifié" width={96} height={96} loading="lazy" className="h-20 w-auto rounded bg-white" />
              <div>
                <p className="flex items-center gap-1.5 font-semibold"><BadgeCheck className="h-4 w-4 text-mbl-gold-dark" aria-hidden /> Certification Qualiopi</p>
                <p className="mt-1 text-sm text-mbl-body">Tech Formation Nord, organisme de formation : certification délivrée au titre de la catégorie « Actions de formation ».</p>
              </div>
            </div>
            <a href="/qualiopi-certificat.pdf" target="_blank" rel="noreferrer" className="mt-4 inline-block text-sm font-medium text-mbl-gold-dark underline">Consulter le certificat</a>
            <p className="mt-3 text-xs text-mbl-muted">Une formation n’est jamais automatiquement éligible à un financement : l’équipe étudie chaque demande.</p>
          </aside>
        </div>
      </section>

      {/* ——— 7. Témoignages (masqués tant qu'aucun avis n'est publié) ——— */}
      <ReviewExcerpt />

      {/* ——— 8. Coordonnées, horaires et accès ——— */}
      <section className="bg-mbl-cream py-16" data-testid="section-location">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <p className={eyebrow}>Nous trouver</p>
          <h2 className={`mt-3 ${sectionTitle}`}>Coordonnées, horaires et accès</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "Adresse", text: `${address} (près de Lille)`, Icon: MapPin, href: "/contact" },
              { label: "Téléphone", text: phone, Icon: Phone, href: `tel:${phone.replace(/[^\d+]/g, "")}`, event: "click_phone" },
              { label: "E-mail", text: email, Icon: Mail, href: `mailto:${email}`, event: "click_email" },
              { label: "Horaires", text: hours.join(" · "), Icon: Clock3 },
            ].map(({ label, text, Icon, href, event }) => {
              const content = <>
                <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-mbl-gold-dark"><Icon className="h-5 w-5" /></span>
                <span className="min-w-0"><span className="block text-sm font-semibold">{label}</span><span className="mt-0.5 block break-words text-sm text-mbl-body">{text}</span></span>
              </>;
              const cls = `${card} flex min-w-0 items-center gap-3 p-4`;
              return !href ? <div key={label} className={cls}>{content}</div>
                : event ? <a key={label} href={href} className={`${cls} hover:border-mbl-gold`} data-audience-click={event} data-audience-placement="access">{content}</a>
                : <Link key={label} href={href} className={`${cls} hover:border-mbl-gold`}>{content}</Link>;
            })}
          </div>
          <p className="mt-5 text-sm text-mbl-body">{c("contact", "location_note", "Facilement accessible depuis toute la métropole lilloise.")}</p>
          <div className="mt-6"><ContactLinks app /></div>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link href="/contact" className={primaryButton} data-testid="button-cta-contact">Nous contacter</Link>
            <Link href={questionHref({ category: "visite" })} className={secondaryButton}>Programmer une visite</Link>
            <Link href="/mon-compte?vue=messages" className={secondaryButton} data-testid="button-cta-reserve">Suivre ma demande</Link>
          </div>
        </div>
      </section>

      <PageFaq />
    </div>
  );
}
