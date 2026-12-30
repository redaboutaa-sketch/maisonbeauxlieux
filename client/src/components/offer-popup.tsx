// Fenêtre promotionnelle 2027 : offre à gauche, photo réelle à droite, séparées par une courbe à liseré champagne. Sur mobile, photo au-dessus.
import { useEffect } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { Link } from "wouter";
import type { PublicOffer } from "@shared/offer";
import { OptimizedImage } from "@/components/optimized-image";
import { primaryButton } from "@/components/premium";
import { emitAudience } from "@/lib/audience";

/** Total anonyme (aucun identifiant) ; un échec ne gêne jamais le visiteur. */
const count = (action: "views" | "clicks") => void fetch("/api/offer/fenetre", { method: "POST", keepalive: true, credentials: "same-origin", headers: { "Content-Type": "application/json", "X-Site-Request": "1" }, body: JSON.stringify({ action }) }).catch(() => {});

export default function OfferDialog({ offer, onClose, preview = false }: { offer: Pick<PublicOffer, "hours" | "cpf" | "popupContent">; onClose: () => void; preview?: boolean }) {
  const p = offer.popupContent;
  useEffect(() => { if (!preview) count("views"); }, [preview]);
  const go = (click: boolean) => (e: React.MouseEvent) => { if (preview) e.preventDefault(); else if (click) { count("clicks"); emitAudience("click_offer"); } onClose(); };
  return <Dialog.Root open onOpenChange={value => { if (!value) onClose(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-[70] bg-mbl-brown/55 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-500" />
      <div className="pointer-events-none fixed inset-0 z-[71] grid place-items-center p-4 sm:p-8">
        <Dialog.Content data-testid="offer-popup" onOpenAutoFocus={e => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }} className="pointer-events-auto relative flex max-h-full w-full max-w-[25rem] flex-col overflow-y-auto overflow-x-hidden rounded-2xl bg-mbl-ivory text-mbl-ink shadow-[0_24px_60px_-20px_rgba(64,54,47,.5)] focus:outline-none motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:slide-in-from-bottom-3 motion-safe:duration-700 md:grid md:min-h-[33rem] md:max-w-[62rem] md:grid-cols-[45fr_55fr]">
          <div className="order-2 flex flex-col items-center px-6 pb-6 pt-2 text-center md:order-1 md:justify-center md:py-10 md:pl-6 md:pr-0 lg:pl-10 lg:pr-4">
            <p className="font-serif text-base font-semibold uppercase tracking-[.2em] md:text-[.95rem] md:tracking-[.14em] lg:text-lg lg:tracking-[.2em]">Maison Beaux Lieux</p>
            <p className="mt-1 text-xs font-semibold uppercase tracking-[.24em] text-mbl-gold-dark md:mt-3">{p.eyebrow}</p>
            <Dialog.Title className="mt-2 font-serif font-medium md:mt-4">
              <span className="block whitespace-nowrap leading-[.8]"><span className="text-[6.5rem] tracking-tight md:text-[9.5rem]">{offer.hours}</span><span className="ml-2 text-5xl md:text-7xl">H</span></span>
              <span className="mt-2 block text-2xl font-semibold uppercase tracking-[.22em] text-mbl-gold-dark md:mt-4 md:text-3xl">{p.highlight}</span>
              <span className="mt-1 block text-xl italic md:text-2xl">{p.subtitle}</span>
            </Dialog.Title>
            <Dialog.Description className="mt-3 text-mbl-body md:mt-5 md:text-sm lg:text-base">{p.line}<span className="mt-0.5 block font-semibold text-mbl-ink">{p.slogan}</span></Dialog.Description>
            <Link href={p.href} onClick={go(true)} className={`${primaryButton} mt-4 w-full uppercase tracking-[.08em] md:mt-6 md:max-w-[17rem]`} data-testid="button-offer-popup">{p.button}</Link>
            <p className="mt-3 text-xs leading-relaxed text-mbl-body md:mt-5">{p.note}<span className="block">{!offer.cpf && "Hors financement CPF. "}<Link href="/#offre-2027" onClick={go(false)} className="inline-block py-1 underline underline-offset-2">Voir les conditions</Link></span></p>
          </div>
          <div className="relative order-1 h-[clamp(8.5rem,27vh,15rem)] shrink-0 md:order-2 md:h-auto">
            <OptimizedImage src={p.image} alt={p.imageAlt} sizes="(min-width: 768px) 660px, 100vw" className="absolute inset-0 h-full w-full object-cover object-[35%_60%]" />
            <svg aria-hidden viewBox="0 0 100 600" preserveAspectRatio="none" className="absolute inset-y-0 -left-px hidden h-full w-24 md:block"><path d="M0 0H84C-20 170-20 430 84 600H0Z" className="fill-mbl-ivory" /><path d="M84 0C-20 170-20 430 84 600" fill="none" strokeWidth="3" vectorEffect="non-scaling-stroke" className="stroke-mbl-beige" /></svg>
            <svg aria-hidden viewBox="0 0 400 40" preserveAspectRatio="none" className="absolute inset-x-0 -bottom-px h-9 w-full md:hidden"><path d="M0 2C120 44 280 44 400 2V40H0Z" className="fill-mbl-ivory" /><path d="M0 2C120 44 280 44 400 2" fill="none" strokeWidth="3" vectorEffect="non-scaling-stroke" className="stroke-mbl-beige" /></svg>
          </div>
          <Dialog.Close aria-label="Fermer" className="absolute right-2 top-2 z-10 grid h-11 w-11 place-items-center rounded-full bg-mbl-ivory/80 text-mbl-ink transition-colors hover:bg-mbl-ivory focus-visible:outline focus-visible:outline-2 focus-visible:outline-mbl-gold-dark"><X className="h-4 w-4" aria-hidden /></Dialog.Close>
        </Dialog.Content>
      </div>
    </Dialog.Portal>
  </Dialog.Root>;
}
