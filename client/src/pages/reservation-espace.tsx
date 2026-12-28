import { usePaymentConfig } from "@/components/payment";
import { useTarifs } from "@/lib/tarifs";
import { requestPaymentText } from "@shared/payment-text";
import { useSiteContent } from "@/lib/site-content";
import { LAUNCH_OFFER_KEY, launchOfferHidden, seatNotice } from "@shared/tarif";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useSearch } from "wouter";
import { Button } from "@/components/ui/button";
import { formulas, shortSpaceName, type AgendaQuote, type Slot } from "@shared/agenda";
import type { Space } from "@shared/schema";
import { supportApi } from "@/lib/support-api";
import { optionalMeasureId, useAudienceStart } from "@/lib/audience";
import { PackChoice, packUsable, useMyPacks } from "@/components/packs";
import { useAuth } from "@/lib/auth";
import { Area, blankPerson, Choice, Coordinates, Dates, ErrorText, Field, PrivacyNotice, QuoteDisplay, RequestReceipt, RequestShell, useSendRequest } from "@/components/agenda/forms";

export default function ReservationEspace() {
  const p = new URLSearchParams(useSearch());
  const [spaceId, setSpace] = useState(p.get("espace") ?? "");
  const { c } = useSiteContent();
  // Offre de lancement retirée : le lien historique « ?offre=lancement » ouvre une demande au tarif en vigueur.
  const [offer] = useState(p.get("offre") === "lancement" && !launchOfferHidden(c(LAUNCH_OFFER_KEY.section, LAUNCH_OFFER_KEY.key, "visible")) ? "lancement" : undefined);
  const spaces = useQuery<Space[]>({ queryKey: ["/api/spaces"] });
  const [slot, setSlot] = useState<Slot>({ start: "", end: "" });
  // Choix faits dans le simulateur (?formule=…&duree=…) : conservés, modifiables, et toujours recalculés par le serveur.
  const [formula, setFormula] = useState(Object.hasOwn(formulas, p.get("formule") ?? "") ? p.get("formule")! : "");
  const wanted = /^\d{2,3}$/.test(p.get("duree") ?? "") ? Number(p.get("duree")) : 0;
  const [guests, setGuests] = useState("");
  const [use, setUse] = useState("");
  const [needs, setNeeds] = useState("");
  const [person, setPerson] = useState(blankPerson);
  const [step, setStep] = useState(0);
  // Postes individuels : choix du nombre de postes seulement si la réservation par poste est ouverte pour cet espace (grille servie).
  const tarifs = useTarifs();
  const seatInfo = tarifs.data?.spaces.find(s => s.id === Number(spaceId))?.seats ?? null;
  const [seats, setSeats] = useState("1");
  // Pack d'heures : demande déposée depuis le compte client (même API que l'application), rien à payer.
  const { user } = useAuth();
  const [packId, setPackId] = useState<number | null>(p.get("pack") ? Number(p.get("pack")) : null);
  const myPacks = useMyPacks(Boolean(user));
  const pack = myPacks.data?.rows.find(x => x.id === packId && (!x.spaceId || x.spaceId === Number(spaceId)));
  const withPack = Boolean(user && pack);
  // À l'heure : un ou plusieurs postes. Demi-journée, journée et pack : salle entière.
  const perPost = Boolean(seatInfo?.booking && formula === "hour" && !withPack);
  const selection = { spaceId: Number(spaceId), slot, formula, guests: Number(guests), offer, ...(perPost && { seats: Number(seats) || 1 }), ...(withPack && { pack: true }) };
  const quote = useMutation({ mutationFn: () => supportApi<AgendaQuote>("/api/agenda/rental/quote", "POST", selection) });
  const request = useSendRequest("rental");
  const minutes = slot.start && slot.end ? (Date.parse(`${slot.end}:00Z`) - Date.parse(`${slot.start}:00Z`)) / 60_000 : 0;
  const packRequest = useMutation({ mutationFn: (quoteId: string) => supportApi<{ reference: string; created: boolean; emailEnabled: boolean }>("/api/coworking/requests", "POST", {
    key: crypto.randomUUID(), spaceId: Number(spaceId), slot, formula, guests: Number(guests), ...(selection.seats && { seats: selection.seats }), use, ...(needs ? { needs } : {}), ...(person.phone ? { phone: person.phone } : {}), forfait: pack!.id, quote: quoteId }) });
  const receipt = request.data ?? packRequest.data;
  const start = useAudienceStart("start_space_request");
  // Texte du règlement selon la configuration réelle (même source et même texte que l'application).
  const payments = usePaymentConfig();
  const paymentText = requestPaymentText(payments.data?.settlement?.rental);
  return <RequestShell heading="Demander un créneau" paragraph={withPack ? "Demande soumise à confirmation — réglée avec votre pack d’heures." : paymentText.short} step={receipt ? undefined : step}>
    {receipt ? <RequestReceipt data={receipt}>{packRequest.data ? "Réglée avec votre pack d’heures : l’équipe valide le créneau, puis les heures sont débitées à la confirmation. Rien à payer." : `L’équipe doit valider le créneau et le tarif. Aucun montant n’a été débité. ${paymentText.text}`}</RequestReceipt>
      : <form className="space-y-5 rounded-xl border bg-card p-5 sm:p-7" onSubmit={e => {
        e.preventDefault();
        if (step < 2) { if (step === 0) start({ spaceId: optionalMeasureId(spaceId) }); else quote.mutate(); setStep(step + 1); }
        else if (quote.data && withPack) packRequest.mutate(quote.data.fingerprint);
        else if (quote.data) request.send({ ...selection, ...person, use, needs, quote: quote.data.fingerprint });
      }}>
        <h2 className="font-serif text-xl font-bold">{["Espace et créneau souhaité", "Votre activité et vos coordonnées", "Vérifier la demande"][step]}</h2>
        {step === 0 && <>
          <Choice id="rental-space" label="Espace *" value={spaceId} change={setSpace} items={(spaces.data ?? []).map(s => [String(s.id), shortSpaceName(s.name)])} placeholder="Choisir un espace" required />
          <Dates slot={slot} prefix="rental" setSlot={next => {
            // Première saisie du début : la fin est proposée d'après la durée choisie, sans changer de jour.
            const planned = formula === "hour" ? wanted : tarifs.data?.spaces.find(s => s.id === Number(spaceId))?.formats.find(f => f.formula === formula)?.max ?? 0;
            const end = planned && next.start && !slot.end && !next.end ? new Date(Date.parse(`${next.start}:00Z`) + planned * 60_000).toISOString().slice(0, 16) : "";
            setSlot(end && end.slice(0, 10) === next.start.slice(0, 10) ? { ...next, end } : next);
          }} />
          <Choice id="rental-formula" label="Formule souhaitée *" value={formula} change={setFormula} items={Object.entries(formulas)} placeholder="Choisir" required />
          <Field id="rental-guests" label="Nombre total de personnes présentes, vous compris *" value={guests} change={setGuests} type="number" min={1} max={200} required />
          <p className="text-xs text-muted-foreground">Comptez toutes les personnes : vous, vos assistant·e·s et vos client·e·s ou apprenant·e·s (ex. 1 formatrice + 4 apprenantes = 5).</p>
          {perPost && seatInfo && <Field id="rental-seats" label={`Nombre de postes (sur ${seatInfo.count}) *`} value={seats} change={setSeats} type="number" min={1} max={seatInfo.count ?? 1} required />}
          {seatInfo && <p className="text-xs text-muted-foreground" data-testid="rental-per-seat">{!formula ? seatNotice(seatInfo) : perPost ? "Prix par poste : d’autres professionnels peuvent travailler à côté de vous. Pour toute la salle, choisissez la demi-journée, la journée ou un pack." : seatInfo.booking ? "Cette demande réserve la salle entière." : seatNotice(seatInfo)}</p>}
          {spaceId && <PackChoice spaceId={Number(spaceId)} minutes={minutes} value={withPack ? packId : null} change={setPackId} />}
          {offer && <p className="text-sm">Contexte : offre de lancement. Son application et son tarif seront confirmés par l’équipe.</p>}
          <ErrorText error={spaces.error} />
        </>}
        {step === 1 && <Coordinates data={person} setData={setPerson}>
          <Field id="rental-use" label="Activité prévue *" value={use} change={setUse} required maxLength={240} />
          <Area id="rental-needs" label="Besoins complémentaires (facultatif)" value={needs} change={setNeeds} />
        </Coordinates>}
        {step === 2 && <>
          {quote.isPending && <p role="status">Vérification du créneau et des conditions…</p>}
          {quote.data && <QuoteDisplay data={quote.data} pack={withPack} />}
          <p className="text-sm"><strong>{person.firstName} {person.lastName}</strong> · {person.email} · {person.phone}</p>
          <p className="text-sm">{use} · {guests} personne(s) au total{offer && " · Offre de lancement à étudier"}</p>
          {withPack && <p className="rounded-lg border border-primary/40 p-3 text-sm" data-testid="pack-summary">Règlement avec votre pack {pack!.hours} h : {Math.floor(minutes / 60)} h{minutes % 60 ? ` ${minutes % 60}` : ""} débitées à la confirmation · solde après : {Math.floor(Math.max(pack!.availableMinutes - minutes, 0) / 60)} h{Math.max(pack!.availableMinutes - minutes, 0) % 60 ? ` ${Math.max(pack!.availableMinutes - minutes, 0) % 60}` : ""}. Aucun paiement en ligne.</p>}
          <PrivacyNotice /><ErrorText error={quote.error || request.error || packRequest.error} />
          {(quote.isError || request.isError) && <Button variant="outline" type="button" onClick={() => { request.reset(); quote.mutate(); }}>Actualiser le récapitulatif</Button>}
        </>}
        <div className="flex flex-wrap gap-2">
          {step > 0 && <Button className="min-h-11" type="button" variant="outline" onClick={() => { request.reset(); setStep(step - 1); }}>Précédent</Button>}
          <Button className="min-h-11" type="submit" disabled={request.isPending || packRequest.isPending || (withPack && step === 0 && minutes > 0 && !packUsable(minutes, pack)) || (step === 2 && (!quote.data || quote.isPending))}>{step < 2 ? "Continuer" : request.isPending ? "Enregistrement…" : "Envoyer ma demande"}</Button>
        </div>
      </form>}
    <Link href="/espaces" className="inline-block text-sm font-medium underline">Voir les espaces coworking</Link>
  </RequestShell>;
}
