import { useSiteContent } from "@/lib/site-content";
import { LAUNCH_OFFER_KEY, launchOfferHidden } from "@shared/tarif";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useSearch } from "wouter";
import { Button } from "@/components/ui/button";
import { formulas, shortSpaceName, type AgendaQuote, type Slot } from "@shared/agenda";
import type { Space } from "@shared/schema";
import { supportApi } from "@/lib/support-api";
import { optionalMeasureId, useAudienceStart } from "@/lib/audience";
import { Area, blankPerson, Choice, Coordinates, Dates, ErrorText, Field, PrivacyNotice, QuoteDisplay, RequestReceipt, RequestShell, useSendRequest } from "@/components/agenda/forms";

export default function ReservationEspace() {
  const p = new URLSearchParams(useSearch());
  const [spaceId, setSpace] = useState(p.get("espace") ?? "");
  const { c } = useSiteContent();
  // Offre de lancement retirée : le lien historique « ?offre=lancement » ouvre une demande au tarif en vigueur.
  const [offer] = useState(p.get("offre") === "lancement" && !launchOfferHidden(c(LAUNCH_OFFER_KEY.section, LAUNCH_OFFER_KEY.key, "visible")) ? "lancement" : undefined);
  const spaces = useQuery<Space[]>({ queryKey: ["/api/spaces"] });
  const [slot, setSlot] = useState<Slot>({ start: "", end: "" });
  const [formula, setFormula] = useState("");
  const [guests, setGuests] = useState("");
  const [use, setUse] = useState("");
  const [needs, setNeeds] = useState("");
  const [person, setPerson] = useState(blankPerson);
  const [step, setStep] = useState(0);
  const selection = { spaceId: Number(spaceId), slot, formula, guests: Number(guests), offer };
  const quote = useMutation({ mutationFn: () => supportApi<AgendaQuote>("/api/agenda/rental/quote", "POST", selection) });
  const request = useSendRequest("rental");
  const start = useAudienceStart("start_space_request");
  return <RequestShell heading="Demander un créneau" paragraph="Demande soumise à confirmation — aucun paiement en ligne." step={request.data ? undefined : step}>
    {request.data ? <RequestReceipt data={request.data}>L’équipe doit valider le créneau et le tarif. Aucun montant n’a été débité.</RequestReceipt>
      : <form className="space-y-5 rounded-xl border bg-card p-5 sm:p-7" onSubmit={e => {
        e.preventDefault();
        if (step < 2) { if (step === 0) start({ spaceId: optionalMeasureId(spaceId) }); else quote.mutate(); setStep(step + 1); }
        else if (quote.data) request.send({ ...selection, ...person, use, needs, quote: quote.data.fingerprint });
      }}>
        <h2 className="font-serif text-xl font-bold">{["Espace et créneau souhaité", "Votre activité et vos coordonnées", "Vérifier la demande"][step]}</h2>
        {step === 0 && <>
          <Choice id="rental-space" label="Espace *" value={spaceId} change={setSpace} items={(spaces.data ?? []).map(s => [String(s.id), shortSpaceName(s.name)])} placeholder="Choisir un espace" required />
          <Dates slot={slot} setSlot={setSlot} prefix="rental" />
          <Choice id="rental-formula" label="Formule souhaitée *" value={formula} change={setFormula} items={Object.entries(formulas)} placeholder="Choisir" required />
          <Field id="rental-guests" label="Nombre total de personnes présentes, vous compris *" value={guests} change={setGuests} type="number" min={1} max={200} required />
          <p className="text-xs text-muted-foreground">Comptez toutes les personnes : vous, vos assistant·e·s et vos client·e·s ou apprenant·e·s (ex. 1 formatrice + 4 apprenantes = 5).</p>
          {offer && <p className="text-sm">Contexte : offre de lancement. Son application et son tarif seront confirmés par l’équipe.</p>}
          <ErrorText error={spaces.error} />
        </>}
        {step === 1 && <Coordinates data={person} setData={setPerson}>
          <Field id="rental-use" label="Activité prévue *" value={use} change={setUse} required maxLength={240} />
          <Area id="rental-needs" label="Besoins complémentaires (facultatif)" value={needs} change={setNeeds} />
        </Coordinates>}
        {step === 2 && <>
          {quote.isPending && <p role="status">Vérification du créneau et des conditions…</p>}
          {quote.data && <QuoteDisplay data={quote.data} />}
          <p className="text-sm"><strong>{person.firstName} {person.lastName}</strong> · {person.email} · {person.phone}</p>
          <p className="text-sm">{use} · {guests} personne(s) au total{offer && " · Offre de lancement à étudier"}</p>
          <PrivacyNotice /><ErrorText error={quote.error || request.error} />
          {(quote.isError || request.isError) && <Button variant="outline" type="button" onClick={() => { request.reset(); quote.mutate(); }}>Actualiser le récapitulatif</Button>}
        </>}
        <div className="flex flex-wrap gap-2">
          {step > 0 && <Button type="button" variant="outline" onClick={() => { request.reset(); setStep(step - 1); }}>Précédent</Button>}
          <Button type="submit" disabled={request.isPending || (step === 2 && (!quote.data || quote.isPending))}>{step < 2 ? "Continuer" : request.isPending ? "Enregistrement…" : "Envoyer ma demande"}</Button>
        </div>
      </form>}
    <Link href="/espaces" className="inline-block text-sm font-medium underline">Voir les espaces coworking</Link>
  </RequestShell>;
}
