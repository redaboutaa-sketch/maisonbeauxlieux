// Offre 2027 : bandeau sous l'en-tête des pages, section de l'accueil et fenêtre différée. Rien ne s'affiche sans offre active.
import { lazy, Suspense, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { ArrowRight, Check } from "lucide-react";
import { enrollmentHref } from "@shared/agenda";
import { offerPoints, offerSentence, type PublicOffer } from "@shared/offer";
import { container, eyebrow, GoldRule, lightButton } from "@/components/premium";

export const useOffer = () => useQuery<PublicOffer | null>({ queryKey: ["/api/offer"], staleTime: 5 * 60 * 1000 }).data ?? null;
/** Pages commerciales seulement ; sur une fiche formation, uniquement si elle est concernée. */
export function offerPage(path: string, offer: PublicOffer) {
  const slug = /^\/formations\/([^/]+)$/.exec(path)?.[1];
  if (slug) return offer.trainings.some(t => t.slug === slug);
  return ["/", "/formations", "/espaces", "/tarifs", "/calendrier", "/lancez-votre-activite-beaute", "/formation-prothesiste-ongulaire-lille", "/reconversion-esthetique-lille"].includes(path);
}

export function OfferStrip() {
  const offer = useOffer(), [path] = useLocation();
  if (!offer?.banner || path === "/" || !offerPage(path, offer)) return null;
  return <aside aria-label={offer.eyebrow} className="bg-mbl-brown text-mbl-ivory" data-testid="offer-strip">
    <Link href="/#offre-2027" className={`${container} flex min-h-12 flex-wrap items-center justify-center gap-x-3 gap-y-1 py-2.5 text-center text-sm hover:underline`}>
      <strong className="font-semibold">{offer.eyebrow}</strong><span>{offer.hours} heures de coworking offertes pour une formation éligible</span><ArrowRight className="h-4 w-4" aria-hidden />
    </Link>
  </aside>;
}

export function OfferSection() {
  const offer = useOffer();
  useEffect(() => { if (offer && window.location.hash === "#offre-2027") document.getElementById("offre-2027")?.scrollIntoView(); }, [!!offer]);
  if (!offer) return null;
  return <section id="offre-2027" aria-labelledby="offer-title" className="scroll-mt-20 bg-mbl-brown py-14 text-mbl-ivory sm:py-16" data-testid="section-offer">
    <div className={`${container} grid gap-9 lg:grid-cols-[1.2fr_1fr] lg:gap-16`}>
      <div>
        <p className={`${eyebrow} !text-mbl-beige`}>{offer.eyebrow}</p>
        <h2 id="offer-title" className="mt-3 font-serif text-[2rem] leading-tight sm:text-[2.6rem]">{offer.title}</h2><GoldRule className="mt-4" />
        <p className="mt-5 max-w-xl text-lg leading-relaxed text-mbl-sand">{offerSentence(offer)}</p>
        <ul className="mt-5 space-y-2">{offerPoints.map(p => <li key={p} className="flex items-center gap-3"><Check className="h-5 w-5 shrink-0 text-mbl-gold" aria-hidden />{p}</li>)}</ul>
        <Link href={enrollmentHref()} className={`${lightButton} mt-7`} data-testid="button-offer">{offer.button}</Link>
      </div>
      <div className="rounded-xl border border-mbl-gold/50 p-6">
        <h3 className="font-serif text-2xl">Formations concernées</h3>
        <ul className="mt-3">{offer.trainings.map(t => <li key={t.slug}><Link href={`/formations/${t.slug}`} className="inline-flex min-h-11 items-center underline decoration-mbl-gold underline-offset-4">{t.title}</Link></li>)}</ul>
        <h3 className="mt-5 font-serif text-2xl">Conditions</h3>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-mbl-sand">{offer.conditions.map(c => <li key={c}>{c}</li>)}</ul>
      </div>
    </div>
  </section>;
}

// Fichier non reçu (coupure réseau) : pas de fenêtre, mais la page reste intacte.
const Popup = lazy(() => import("@/components/offer-popup").catch(() => ({ default: (() => null) as unknown as typeof import("@/components/offer-popup").default })));
const seenKey = "mbl-offre-2027-fermee", wait = 5000;

/** Fenêtre affichée 5 secondes après l'arrivée sur le site, plus jamais dans la même session une fois fermée, ni par-dessus le choix de mesure d'audience. */
export function OfferPopup() {
  const offer = useOffer(), [path] = useLocation(), [open, setOpen] = useState(false);
  const eligible = !!offer?.popup && offerPage(path, offer);
  useEffect(() => {
    if (!eligible || open) return;
    try { if (sessionStorage.getItem(seenKey)) return; } catch { return; }
    const timer = window.setInterval(() => {
      if (performance.now() < wait) return;
      if (document.visibilityState !== "visible" || document.querySelector("[data-audience-panel],[role=dialog]") || document.activeElement?.matches("input,select,textarea")) return;
      setOpen(true);
    }, 250);
    return () => window.clearInterval(timer);
  }, [eligible, open]);
  const close = () => { try { sessionStorage.setItem(seenKey, "1"); } catch { /* stockage refusé */ } setOpen(false); };
  if (!offer || !open) return null;
  return <Suspense fallback={null}><Popup offer={offer} onClose={close} /></Suspense>;
}
