import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useSearch } from "wouter";
import { Button } from "@/components/ui/button";
import { calendarHref, formatParis, fundingModes, situations, type AgendaQuote, type PublicSession } from "@shared/agenda";
import type { Training } from "@shared/schema";
import { trainingPriceOptions } from "@shared/training-pricing";
import { supportApi } from "@/lib/support-api";
import { emitAudience, useAudienceStart } from "@/lib/audience";
import { blankPerson, Choice, Coordinates, ErrorText, PrivacyNotice, QuoteDisplay, RequestReceipt, RequestShell, useSendRequest } from "@/components/agenda/forms";
import { sessionDates } from "@/components/agenda/public-sessions";
import { useAuth } from "@/lib/auth";

export default function InscriptionFormation() {
  const params = new URLSearchParams(useSearch());
  const [trainingId, setTraining] = useState(params.get("formation") ?? "");
  const [sessionId, setSession] = useState(params.get("session") ?? "");
  const [variant, setVariant] = useState("");
  const [person, setPerson] = useState(blankPerson);
  // Client connecté : coordonnées du compte préremplies (modifiables) ; les visiteurs gardent le formulaire vide.
  const { user } = useAuth();
  useEffect(() => {
    if (!user) return;
    const u = user as { firstName?: string; lastName?: string; email?: string; phone?: string | null };
    setPerson(p => ({ ...p, firstName: p.firstName || u.firstName || "", lastName: p.lastName || u.lastName || "", email: p.email || u.email || "", phone: p.phone || u.phone || "" }));
  }, [user]);
  const [situation, setSituation] = useState("");
  const [funding, setFunding] = useState("");
  const [step, setStep] = useState(0);
  const stepHead = useRef<HTMLHeadingElement>(null);
  const trainings = useQuery<Training[]>({ queryKey: ["/api/trainings"] });
  const training = trainings.data?.find(t => String(t.id) === trainingId);
  const sessions = useQuery<PublicSession[]>({ queryKey: [`/api/agenda/training/${trainingId}`], enabled: !!training, staleTime: 0 });
  const selectedSession = sessions.data?.find(s => s.id === sessionId);
  // Session complète : plus de demande (décision du 13/12/2026, pas de liste d'attente).
  const eligible = sessions.data?.filter(s => s.availability === "open") ?? [];
  const options = training ? trainingPriceOptions(training).filter(option => !selectedSession?.variant || option.label === selectedSession.variant) : [];
  const selectedVariant = options.length === 1 ? options[0].label : variant;
  const selection = { trainingId: Number(trainingId), sessionId: sessionId === "interest" ? null : sessionId, variant: selectedVariant };
  const quote = useMutation({ mutationFn: () => supportApi<AgendaQuote>("/api/agenda/training/quote", "POST", selection) });
  const request = useSendRequest("training");
  const start = useAudienceStart("start_training_application");
  const go = (index: number) => { setStep(index); request.reset(); };
  useEffect(() => { if (step) stepHead.current?.focus(); }, [step]);

  return <RequestShell heading="Demander une inscription" paragraph="La demande est gratuite. L’équipe vérifie les places et les modalités avant de confirmer une inscription." step={request.data ? undefined : step}>
    {request.data ? <RequestReceipt data={request.data}>{sessionId === "interest" ? "Votre intérêt pour les prochaines dates a été enregistré. Il ne vaut pas inscription." : "Votre demande est soumise à validation. Elle ne garantit ni une place ni une prise en charge."}</RequestReceipt> :
      <form className="space-y-5 rounded-xl border bg-card p-5 sm:p-7" onSubmit={e => {
        e.preventDefault();
        if (step < 2) { if (step === 0) start({ trainingId: training?.id, sessionId: selectedSession?.id }); else quote.mutate(); go(step + 1); }
        else if (quote.data && funding) request.send({ ...person, ...selection, situation, funding, quote: quote.data.fingerprint });
      }}>
        <h2 ref={stepHead} tabIndex={-1} className="font-serif text-xl font-bold">{["Formation, variante et date", "Vos coordonnées et votre projet", "Financement et récapitulatif"][step]}</h2>
        {step === 0 && <>
          <Choice id="enroll-training" label="Formation *" value={trainingId} change={value => { setTraining(value); setSession(""); setVariant(""); }}
            items={(trainings.data ?? []).map(t => [String(t.id), t.title])} placeholder="Choisir une formation" required />
          {training && <Choice id="enroll-session" label="Session ou prochaines dates *" value={sessionId}
            change={value => {
              setSession(value); setVariant("");
              if (eligible.some(s => s.id === value)) emitAudience("select_session", { trainingId: training.id, sessionId: value, placement: "form" });
            }}
            items={[...(eligible.map(s => [s.id, `${sessionDates(s)}${s.price ? ` · ${s.priceFrom ? "à partir de " : ""}${Number(s.price).toLocaleString("fr-FR")} €` : ""} · ${s.seats === 1 ? "dernière place" : `${s.seats} places`}`] as const)),
              ["interest", "Être informé des prochaines dates"]]}
            placeholder={sessions.isPending ? "Chargement des dates…" : "Choisir"}
            required />}
          {selectedSession && !eligible.includes(selectedSession) && <p role="status" className="text-sm">Cette session n’accepte plus de demandes. Choisissez une autre date ou les prochaines dates.</p>}
          {training && !sessions.isPending && !sessions.isError && eligible.length === 0 && <p className="text-sm text-muted-foreground">Les prochaines dates seront annoncées prochainement.</p>}
          {training && <Choice id="enroll-variant" label="Variante *" value={selectedVariant} change={setVariant} items={options.map(price => [price.label, price.label])} placeholder="Choisir une variante" required />}
          <ErrorText error={trainings.error || sessions.error} />
        </>}
        {step === 1 && <Coordinates data={person} setData={setPerson}>
          <Choice id="enroll-situation" label="Situation professionnelle *" value={situation} change={setSituation} items={Object.entries(situations)} placeholder="Choisir" required />
        </Coordinates>}
        {step === 2 && <>
          <Choice id="enroll-funding" label="Financement souhaité *" value={funding} change={setFunding} items={Object.entries(fundingModes)} placeholder="Choisir" required />
          <p className="text-sm text-muted-foreground">L’éligibilité et la prise en charge dépendent d’une étude du dossier. Aucun dispositif n’est garanti.</p>
          <p className="text-sm"><strong>{person.firstName} {person.lastName}</strong> · {person.email} · {person.phone}</p>
          {quote.isPending && <p role="status">Vérification de la sélection et du tarif…</p>}
          {quote.data && <QuoteDisplay data={quote.data} />}
          <PrivacyNotice />
          <ErrorText error={quote.error || request.error} />
          {(quote.isError || request.isError) && <Button className="min-h-11" type="button" variant="outline" onClick={() => { request.reset(); quote.mutate(); }}>Actualiser le récapitulatif</Button>}
        </>}
        <div className="flex flex-wrap gap-2">
          {step > 0 && <Button className="min-h-11" type="button" variant="outline" onClick={() => go(step - 1)}>Précédent</Button>}
          <Button className="min-h-11" type="submit" disabled={request.isPending || (step === 2 && (!quote.data || quote.isPending)) || (step === 0 && (!training || !selectedVariant || (sessionId !== "interest" && !eligible.some(s => s.id === sessionId))))}>
            {step < 2 ? "Continuer" : request.isPending ? "Enregistrement…" : sessionId === "interest" ? "M’informer des prochaines dates" : "Envoyer ma demande"}
          </Button>
        </div>
      </form>}
    <Link href={calendarHref(training?.slug)} className="inline-block text-sm font-medium underline">Voir le calendrier des formations</Link>
  </RequestShell>;
}
