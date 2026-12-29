import * as Dialog from "@radix-ui/react-dialog";
import { Link } from "wouter";
import { Check, X } from "lucide-react";
import { enrollmentHref } from "@shared/agenda";
import { offerPoints, offerSentence, type PublicOffer } from "@shared/offer";
import { eyebrow, GoldRule, primaryButton } from "@/components/premium";

export default function OfferDialog({ offer, onClose }: { offer: PublicOffer; onClose: () => void }) {
  return <Dialog.Root open onOpenChange={value => { if (!value) onClose(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-[70] bg-mbl-brown/60" />
      <Dialog.Content data-testid="offer-popup" className="fixed inset-x-0 bottom-0 z-[71] max-h-[85vh] overflow-y-auto rounded-t-2xl bg-mbl-ivory p-6 text-mbl-ink shadow-xl motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-4 sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:p-9">
        <p className={`${eyebrow} pr-12`}>{offer.eyebrow}</p>
        <Dialog.Title className="mt-3 font-serif text-[1.9rem] leading-tight sm:text-[2.3rem]">{offer.title}</Dialog.Title><GoldRule className="mt-3" />
        <Dialog.Description className="mt-4 leading-relaxed text-mbl-body">{offerSentence(offer)}</Dialog.Description>
        <ul className="mt-4 space-y-1.5 text-sm">{offerPoints.map(p => <li key={p} className="flex items-center gap-2.5"><Check className="h-4 w-4 shrink-0 text-mbl-gold-dark" aria-hidden />{p}</li>)}</ul>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-5">
          <Link href={enrollmentHref()} onClick={onClose} className={primaryButton} data-testid="button-offer-popup">{offer.button}</Link>
          <Link href="/#offre-2027" onClick={onClose} className="inline-flex min-h-11 items-center justify-center text-sm font-semibold underline decoration-mbl-gold underline-offset-4">Formations et conditions</Link>
        </div>
        <p className="mt-4 text-xs text-mbl-muted">Offre soumise à conditions, dans les {offer.validityDays} jours qui suivent la formation et selon les disponibilités.</p>
        <Dialog.Close aria-label="Fermer" className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-md hover:bg-mbl-sand focus-visible:outline focus-visible:outline-2 focus-visible:outline-mbl-gold-dark"><X className="h-5 w-5" aria-hidden /></Dialog.Close>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
