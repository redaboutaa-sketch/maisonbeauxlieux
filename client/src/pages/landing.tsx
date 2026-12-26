// Page de location par activité : textes propres à chaque besoin (shared/landing-pages.ts), espaces, photos et prix servis par la base.
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { ArrowRight, CheckCircle2, MapPin } from "lucide-react";
import type { Space, Training } from "@shared/schema";
import { rentalHref, shortSpaceName } from "@shared/agenda";
import { questionHref } from "@shared/support";
import { landingPage, landingSpaces } from "@shared/landing-pages";
import { normalizePath, spaceImage, spaceImageAlt } from "@shared/seo";
import { priceLabels, taxNotice } from "@shared/tarif";
import { ContactLinks } from "@/components/contact-links";
import { LandingLinks } from "@/components/landing-links";
import { OptimizedImage } from "@/components/optimized-image";
import { PageBreadcrumbs, PageFaq, useSeoData } from "@/lib/page-seo";
import { useSiteContent } from "@/lib/site-content";
import { euros, formatLabel, pricedFormats, useTarifs } from "@/lib/tarifs";
import NotFound from "@/pages/not-found";
import { primaryButton, secondaryButton } from "@/pages/home";

export default function Landing() {
  const [location] = useLocation();
  const page = landingPage(normalizePath(location));
  const { data: { seo } } = useSeoData();
  const { c } = useSiteContent();
  const spaces = useQuery<Space[]>({ queryKey: ["/api/spaces"] });
  const trainings = useQuery<Training[]>({ queryKey: ["/api/trainings"] });
  const tarifs = useTarifs();
  if (!page) return <NotFound />;
  const rooms = landingSpaces(page, spaces.data ?? []);
  const linked = page.trainings.flatMap(slug => trainings.data?.find(t => t.slug === slug && t.isActive) ?? []);
  const intro = seo?.pages.find(p => p.path === page.path)?.intro || page.intro;
  const single = rooms.length === 1 ? rooms[0] : undefined;

  return <div className="bg-mbl-ivory text-mbl-ink">
    <section className="mx-auto max-w-7xl px-5 pb-12 pt-28 sm:px-8 sm:pt-32">
      <PageBreadcrumbs />
      <h1 className="max-w-4xl text-balance font-serif text-4xl leading-tight sm:text-5xl" data-testid="text-landing-title">{page.h1}</h1>
      <p className="mt-5 max-w-3xl whitespace-pre-line text-lg leading-relaxed text-mbl-body">{intro}</p>
      <div className="mt-7 flex flex-col gap-3 sm:flex-row">
        <Link href={rentalHref(single?.id)} className={primaryButton} data-testid="button-landing-reserve">Réserver mon espace <ArrowRight className="h-4 w-4" aria-hidden /></Link>
        <Link href={questionHref({ space: single?.slug, category: "visite" })} className={secondaryButton} data-testid="button-landing-visit">Programmer une visite</Link>
      </div>
      <p className="mt-4 text-sm text-mbl-muted">Votre demande est confirmée par l’équipe. Aucun paiement à l’envoi.</p>
    </section>

    <section className="bg-mbl-cream py-14" aria-labelledby="landing-spaces">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <h2 id="landing-spaces" className="font-serif text-3xl">{rooms.length > 1 ? `Les ${rooms.length} espaces adaptés` : "L’espace adapté"}</h2>
        {tarifs.data && <p className="mt-3 text-sm text-mbl-body">{taxNotice(tarifs.data.tax)}, sans supplément le week-end.</p>}
        <ul className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {rooms.map(room => {
            const published = tarifs.data?.spaces.find(s => s.id === room.id);
            const name = shortSpaceName(room.name);
            return <li key={room.id} className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-mbl-line bg-white" data-testid={`landing-space-${room.slug}`}>
              <div className="aspect-[4/3] bg-mbl-sand"><OptimizedImage src={spaceImage(room)} alt={spaceImageAlt(room, `${name}, à louer à Vendeville près de Lille`)} loading="lazy" className="h-full w-full object-cover" sizes="(min-width: 1024px) 400px, (min-width: 768px) 50vw, 100vw" /></div>
              <div className="flex flex-1 flex-col p-5">
                <h3 className="font-serif text-2xl"><Link href={`/espaces/${room.slug}`} className="hover:text-mbl-gold-dark">{name}</Link></h3>
                <p className="mt-1 text-sm text-mbl-muted">{room.surface} m²</p>
                <p className="mt-3 text-sm text-mbl-body"><strong className="font-semibold text-mbl-ink">Activités :</strong> {room.usageTypes.join(", ")}</p>
                <ul className="mt-3 space-y-1.5 text-sm text-mbl-body">{room.equipment.map(e => <li key={e} className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-mbl-gold-dark" aria-hidden />{e}</li>)}</ul>
                {published && <dl className="mt-4 divide-y divide-mbl-line border-t border-mbl-line text-sm">
                  {pricedFormats(published.formats).map(f => { const l = priceLabels(f, Boolean(published.seats)); return <div key={f.formula} className="flex justify-between gap-3 py-2"><dt className="text-mbl-body">{formatLabel(f)}</dt><dd className="text-right font-semibold">{l.amount}{f.formula === "hour" && published.seats ? " / poste" : ""}{l.ttcHint && <span className="block text-xs font-normal text-mbl-muted">{l.ttcHint}</span>}</dd></div>; })}
                  {published.packs.map(p => <div key={p.hours} className="flex justify-between gap-3 py-2"><dt className="text-mbl-body">Forfait {p.hours} h</dt><dd className="font-semibold">{euros(p.price)} TTC</dd></div>)}
                </dl>}
                <div className="mt-auto grid gap-2 pt-5">
                  <Link href={rentalHref(room.id)} className={primaryButton}>Réserver mon espace</Link>
                  <Link href={`/espaces/${room.slug}`} className="py-2 text-center text-sm font-medium text-mbl-gold-dark underline">Voir l’{name}</Link>
                </div>
              </div>
            </li>;
          })}
        </ul>
      </div>
    </section>

    <section className="mx-auto grid max-w-7xl gap-10 px-5 py-14 sm:px-8 lg:grid-cols-2">
      {page.sections.map(s => <div key={s.heading}><h2 className="font-serif text-2xl">{s.heading}</h2>{s.text.map(t => <p key={t} className="mt-3 leading-relaxed text-mbl-body">{t}</p>)}</div>)}
      <div>
        <h2 className="font-serif text-2xl">Louer à la demande plutôt qu’un local</h2>
        <ul className="mt-3 space-y-2 text-mbl-body">
          {["Pas de bail commercial à signer", "Pas d’abonnement mensuel ni de frais d’inscription", "Un espace déjà aménagé, avec les équipements indiqués sur sa fiche", "Eau, électricité et Wi-Fi inclus dans la location"].map(t => <li key={t} className="flex items-start gap-2"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-mbl-gold-dark" aria-hidden />{t}</li>)}
        </ul>
      </div>
      <div>
        <h2 className="font-serif text-2xl">À Vendeville, au sud de Lille</h2>
        <p className="mt-3 flex items-start gap-2 text-mbl-body"><MapPin className="mt-1 h-4 w-4 shrink-0 text-mbl-gold-dark" aria-hidden />{c("contact", "address", "21 Bis Rue de Faches, 59175 Vendeville")}</p>
        <p className="mt-3 leading-relaxed text-mbl-body">Maison Beaux Lieux se trouve à Vendeville, près de Faches-Thumesnil, Lesquin et Seclin. Le lieu accueille des professionnels de toute la métropole européenne de Lille.</p>
        <div className="mt-4"><ContactLinks app /></div>
      </div>
    </section>

    {linked.length > 0 && <section className="bg-mbl-brown py-14 text-mbl-ivory">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <h2 className="font-serif text-3xl">Formez-vous aujourd’hui. Lancez votre activité demain.</h2>
        <p className="mt-4 max-w-2xl text-mbl-sand">Vous souhaitez ajouter une prestation avant de louer ? Ces formations ont lieu à Vendeville.</p>
        <ul className="mt-6 flex flex-wrap gap-3">{linked.map(t => <li key={t.id}><Link href={`/formations/${t.slug}`} className="inline-flex min-h-11 items-center rounded-lg border border-mbl-sand/60 px-4 text-sm font-semibold hover:bg-white/10">{t.title}</Link></li>)}</ul>
      </div>
    </section>}
    <PageFaq />
    <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8"><LandingLinks title="Autres besoins de location" paths={page.related} /></div>
  </div>;
}
