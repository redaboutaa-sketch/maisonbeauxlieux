// Réservation d'un rendez-vous modèle : coordonnées, questionnaire de la prestation, accord explicite pour les réponses.
import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { ANSWERS_DAYS, RENDEZVOUS_PATH, type BookingState, type PublicModelSlot } from "@shared/modeles";
import { GoldRule, primaryButton, secondaryButton } from "@/components/premium";
import { Field, Area } from "@/components/agenda/forms";
import { modelDay, modelTime } from "@/lib/modeles";
import { euros } from "@/lib/tarifs";
import { supportApi, supportError } from "@/lib/support-api";

type Result = { status: BookingState; id: string; token: string; emailEnabled: boolean };
const outcome: Partial<Record<BookingState, [string, string]>> = {
  confirmed: ["Votre rendez-vous est confirmé", "À bientôt chez Maison Beaux Lieux."],
  review: ["Votre demande est enregistrée", "Votre place est réservée. La formatrice relit vos réponses avant de confirmer le rendez-vous."],
  waitlist: ["Vous êtes sur la liste d’attente", "Si une place se libère, vous recevrez un e-mail pour l’accepter."],
};

export function ModelBooking({ slot, onClose }: { slot: PublicModelSlot; onClose: () => void }) {
  const cache = useQueryClient(), body = useRef<HTMLDivElement>(null);
  const [person, setPerson] = useState({ firstName: "", lastName: "", email: "", phone: "" });
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const [note, setNote] = useState(""), [website, setWebsite] = useState(""), [adult, setAdult] = useState(false), [consent, setConsent] = useState(false), [full, setFull] = useState(slot.places === 0);
  const send = useMutation({
    mutationFn: () => supportApi<Result>("/api/modeles/reservations", "POST", { slotId: slot.id, ...person, price: slot.lastMinutePrice ?? slot.price, waitlist: full, adult, consent, answers, note, website }),
    onSuccess: () => { void cache.invalidateQueries({ queryKey: ["/api/modeles"] }); },
    onError: error => { if (error instanceof Error && error.message.includes('"full":true')) setFull(true); },
  });
  useEffect(() => { if (send.isSuccess) { body.current?.scrollTo(0, 0); body.current?.querySelector<HTMLElement>("[data-result]")?.focus(); } }, [send.isSuccess]);
  const set = (k: keyof typeof person) => (v: string) => setPerson({ ...person, [k]: v });
  const health = slot.questions.length > 0 || !!note.trim(), check = "mt-1 h-5 w-5 shrink-0 accent-mbl-button";
  const done = send.data && outcome[send.data.status];
  return <Dialog.Root open onOpenChange={open => { if (!open && !send.isPending) onClose(); }}><Dialog.Portal>
    <Dialog.Overlay className="fixed inset-0 z-[70] bg-stone-950/45" />
    <Dialog.Content className="fixed inset-x-0 bottom-0 z-[71] mx-auto flex max-h-[94dvh] w-full max-w-2xl flex-col rounded-t-xl bg-mbl-ivory text-mbl-ink shadow-xl sm:bottom-auto sm:top-1/2 sm:max-h-[90dvh] sm:-translate-y-1/2 sm:rounded-xl" aria-describedby="model-summary" data-testid="model-booking">
      <Dialog.Close aria-label="Fermer" className="mr-2 mt-2 grid h-11 w-11 shrink-0 place-items-center self-end rounded-full hover:bg-mbl-sand"><X className="h-5 w-5" strokeWidth={1.5} aria-hidden /></Dialog.Close>
      <div ref={body} className="overflow-y-auto overscroll-contain px-5 pb-6 sm:px-8 sm:pb-8">
        <Dialog.Title className="font-serif text-3xl leading-tight">{slot.title}</Dialog.Title><GoldRule className="mt-3" />
        <p id="model-summary" className="mt-4 text-mbl-body"><span className="inline-block first-letter:uppercase">{modelDay(slot.startAt)}</span> à {modelTime(slot.startAt)}, environ {slot.duration} min · <strong className="text-mbl-ink">{euros(slot.lastMinutePrice ?? slot.price)} TTC</strong></p>
        {done && send.data ? <div className="mt-6 space-y-4" role="status">
          <h3 tabIndex={-1} data-result className="font-serif text-2xl outline-none" data-testid="model-result">{done[0]}</h3><p>{done[1]}</p>
          {send.data.emailEnabled && <p>Un e-mail vous est envoyé à {person.email} avec toutes les informations. Pensez à vérifier les courriers indésirables.</p>}
          <div className="flex flex-col gap-3 sm:flex-row"><Link href={`${RENDEZVOUS_PATH}#${send.data.id}.${send.data.token}`} className={secondaryButton}>Gérer mon rendez-vous</Link><button type="button" className={primaryButton} onClick={onClose}>Terminer</button></div>
        </div> : <form className="mt-6 space-y-6" onSubmit={e => { e.preventDefault(); send.mutate(); }}>
          {full && <p className="rounded-md border border-mbl-gold bg-white p-3 text-sm">Ce rendez-vous est complet. Inscrivez-vous sur la liste d’attente : si une place se libère, vous recevrez un e-mail pour l’accepter.</p>}
          <fieldset className="grid gap-3 sm:grid-cols-2"><legend className="mb-3 font-serif text-xl font-semibold">Vos coordonnées</legend>
            <Field id="model-first" label="Prénom *" value={person.firstName} change={set("firstName")} required maxLength={80} autoComplete="given-name" />
            <Field id="model-last" label="Nom *" value={person.lastName} change={set("lastName")} required maxLength={80} autoComplete="family-name" />
            <Field id="model-email" label="E-mail *" type="email" value={person.email} change={set("email")} required maxLength={254} autoComplete="email" />
            <Field id="model-phone" label="Téléphone *" type="tel" value={person.phone} change={set("phone")} required maxLength={35} autoComplete="tel" /></fieldset>
          <div className="space-y-4">
            <h3 className="font-serif text-xl font-semibold">Questionnaire</h3>
            {slot.questions.map(q => <fieldset key={q.id} className="border-b border-mbl-line pb-3 sm:grid sm:grid-cols-[1fr_auto] sm:items-center sm:gap-4"><legend className="float-left w-full text-sm font-medium">{q.label.replace(/ ([?!:;])/g, "\u00a0$1")}</legend>
              <div className="clear-both flex gap-2 pt-2 sm:pt-0">{([["Oui", true], ["Non", false]] as const).map(([label, value]) => <label key={label} className={`flex min-h-11 min-w-[4.5rem] cursor-pointer items-center justify-center gap-2 rounded-md border px-3 text-sm focus-within:outline focus-within:outline-2 focus-within:outline-mbl-gold-dark ${answers[q.id] === value ? "border-mbl-button bg-mbl-button text-white" : "border-mbl-line bg-white"}`}>
                <input type="radio" className="sr-only" name={`q-${q.id}`} required checked={answers[q.id] === value} onChange={() => setAnswers({ ...answers, [q.id]: value })} />{label}</label>)}</div></fieldset>)}
            <Area id="model-note" label="Une précision pour la formatrice ? (facultatif)" value={note} change={v => setNote(v.slice(0, 600))} />
          </div>
          <div className="space-y-3 text-sm">
            <label className="flex gap-3"><input type="checkbox" className={check} required checked={adult} onChange={e => setAdult(e.target.checked)} /><span>J’ai 18 ans ou plus et j’ai compris que la prestation est réalisée par une personne en formation, sous la supervision de la formatrice.</span></label>
            {health && <label className="flex gap-3"><input type="checkbox" className={check} required checked={consent} onChange={e => setConsent(e.target.checked)} /><span>J’accepte que mes réponses, qui peuvent concerner ma santé, soient lues par l’équipe pour préparer ce rendez-vous. Elles sont effacées {ANSWERS_DAYS} jours après, ou dès l’annulation. <a href="/confidentialite#modeles" target="_blank" rel="noopener" className="underline">En savoir plus</a></span></label>}
          </div>
          <input hidden aria-hidden tabIndex={-1} autoComplete="off" value={website} onChange={e => setWebsite(e.target.value)} />
          {send.isError && <p role="alert" className="text-sm font-medium text-red-800">{supportError(send.error)}</p>}
          <button type="submit" className={`${primaryButton} w-full`} disabled={send.isPending} data-testid="model-submit">{send.isPending ? "Envoi…" : full ? "Rejoindre la liste d’attente" : "Réserver ce rendez-vous"}</button>
          <p className="text-center text-xs text-mbl-body">Aucun paiement en ligne.</p>
        </form>}
      </div>
    </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
