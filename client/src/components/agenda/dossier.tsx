import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Choice, DayList, Dates, ErrorText, Field, QuoteDisplay, SlotList } from "./forms";
import { fundingModes, fundingStates, priceEUR, rentalStates, situations, trainingStates, formatParis, type DossierDetail, type Slot } from "@shared/agenda";
import { supportApi } from "@/lib/support-api";
import { PayPanel, SettlementPanel, usePaymentConfig } from "@/components/payment";

const names: Record<string, string> = { ...trainingStates, ...rentalStates, ...fundingStates };
const lookup = (map: Record<string, string>, key?: string | null) => key ? map[key] ?? key : "—";
const blankSlot = { start: "", end: "" };

function ProposalAnswer({ data, refresh, move = false }: { data: DossierDetail; refresh: () => void; move?: boolean }) {
  const event = data.events.find(e => e.field === (move ? "reschedule" : "status") && e.to === "proposed");
  const [confirm, setConfirm] = useState<boolean | null>(null);
  const response = useMutation({
    mutationFn: (accept: boolean) => supportApi(`/api/agenda/my/${data.threadId}/proposal`, "POST", { version: String(event?.id), accept }),
    onSuccess: refresh,
  });
  if (!data.proposalQuote || !event) return null;
  return <section className="space-y-3 rounded-lg border border-primary/40 p-4">
    <h3 className="font-semibold">{move ? "Déplacement proposé par l’équipe" : "Créneau proposé par l’équipe"}</h3>
    {move && <p className="text-sm">Votre réservation actuelle reste valable tant que vous n’avez pas accepté ce nouveau créneau.</p>}
    {event.reason && <p className="text-sm">« {event.reason} »</p>}
    <p className="text-sm font-medium">Proposition valable jusqu’au {formatParis(new Date(Date.parse(event.at) + 72 * 3600_000).toISOString())}. Passé ce délai, elle ne pourra plus être acceptée{move ? " et votre réservation actuelle restera inchangée" : ""}.</p>
    <QuoteDisplay data={data.proposalQuote} />
    {confirm == null ? <div className="flex flex-wrap gap-2">
      <Button size="sm" onClick={() => setConfirm(true)}>Accepter ce créneau</Button>
      <Button size="sm" variant="outline" onClick={() => setConfirm(false)}>Refuser</Button>
    </div> : <div className="space-y-2">
      <p className="text-sm">{confirm ? "Confirmer ce créneau et son montant, sans paiement en ligne ?" : move ? "Refuser ce déplacement et garder la réservation actuelle ?" : "Refuser ce créneau et remettre le dossier en étude ?"}</p>
      <Button size="sm" disabled={response.isPending} onClick={() => response.mutate(confirm)}>Valider ma décision</Button>{" "}
      <Button variant="outline" size="sm" disabled={response.isPending} onClick={() => setConfirm(null)}>Revenir</Button>
    </div>}
    <ErrorText error={response.error} />
  </section>;
}

function Decision({ data, refresh }: { data: DossierDetail; refresh: () => void }) {
  const [status, setStatus] = useState("");
  const [funding, setFunding] = useState("");
  const [reason, setReason] = useState("");
  const [price, setPrice] = useState("");
  const [priceReason, setPriceReason] = useState("");
  const [scheduleReason, setScheduleReason] = useState("");
  const [proposal, setProposal] = useState<Slot>(blankSlot);
  const [payOnline, setPayOnline] = useState(false);
  const payments = usePaymentConfig();
  const mutation = useMutation({
    mutationFn: () => supportApi(`/api/team/agenda/dossiers/${data.threadId}`, "PATCH", {
      ...(status && { status }), ...(funding && { fundingStatus: funding }), ...(reason && { reason }),
      ...(price !== "" && { price }), ...(priceReason && { priceReason }), ...(scheduleReason && { scheduleReason }),
      ...(status === "proposed" && { proposal }), ...(status === "proposed" && payOnline && { payOnline: true }),
    }),
    onSuccess: () => { setStatus(""); setFunding(""); setReason(""); setProposal(blankSlot); setPrice(""); setPriceReason(""); setScheduleReason(""); refresh(); },
  });
  const rental = data.kind === "rental";
  const closed = ["refused", "cancelled", "completed", "payment"].includes(data.status);
  const options = Object.entries(rental ? rentalStates : trainingStates).filter(([key]) => key !== "received" && (key !== data.status || key === "proposed") &&
    (data.status === "confirmed" ? ["cancelled", "completed"].includes(key) : key !== "completed") &&
    (data.kind !== "interest" || !["confirmed", "waitlist"].includes(key)) && (data.status !== "proposed" || key !== "confirmed") &&
    (key !== "payment" || (rental && Boolean(payments.data?.enabled) && ["received", "review"].includes(data.status))));
  return <form className="space-y-3 rounded-lg border p-4" onSubmit={e => { e.preventDefault(); if (!mutation.isPending) mutation.mutate(); }}>
    <div className="grid gap-3 sm:grid-cols-2">
      {!closed && <Choice id="dossier-change" label="Nouvelle décision" value={status} change={setStatus} items={options} placeholder="Garder l’état actuel" />}
      {!rental && <Choice id="dossier-funding-status" label="État du financement" value={funding} change={setFunding} items={Object.entries(fundingStates)} placeholder="Garder l’état actuel" />}
    </div>
    {["refused", "cancelled", "proposed"].includes(status) && <Field id="dossier-decision-reason" label="Motif visible par le demandeur *" value={reason} change={setReason} maxLength={700} required />}
    {status === "proposed" && <Dates slot={proposal} setSlot={setProposal} prefix="dossier-counter" />}
    {status === "proposed" && rental && payments.data?.enabled && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={payOnline} onChange={e => setPayOnline(e.target.checked)} /> À régler en ligne : à l’acceptation, le créneau est mis en option et le client paie pour confirmer</label>}
    {status === "payment" && <p className="text-sm text-muted-foreground" data-testid="payment-decision-help">Le créneau est revérifié et bloqué (option exclusive) ; le client reçoit le lien « Payer et confirmer ». La réservation est confirmée automatiquement à réception du paiement ; sans paiement à l’échéance, l’option est libérée et la demande repasse en étude.</p>}
    {rental && ["proposed", "confirmed", "payment"].includes(status) && <>
      <Field id="dossier-manual-price" label="Montant total validé en EUR, s’il diffère ou manque" value={price} change={setPrice} maxLength={11} />
      <Field id="dossier-price-reason" label="Motif du montant manuel (interne)" value={priceReason} change={setPriceReason} maxLength={400} />
      <p className="text-sm text-muted-foreground">Dimanche sur rendez-vous : confirmez depuis la fiche du planning (accord daté, canal et plage convenue).</p>
      <Field id="dossier-schedule-reason" label="Dérogation aux règles (sans effet tant que la direction ne l’a pas activée)" value={scheduleReason} change={setScheduleReason} maxLength={400} />
      <p className="text-sm text-muted-foreground">Si le montant initial est à confirmer ou a changé, proposez le créneau et le tarif au client. Une proposition ne réserve pas la salle avant acceptation.</p>
    </>}
    <ErrorText error={mutation.error} />
    {(!closed || !rental) && <Button type="submit" size="sm" disabled={mutation.isPending || (!status && !funding)}>Enregistrer la décision</Button>}
    {mutation.isSuccess && <p className="text-sm" role="status">Décision enregistrée.</p>}
  </form>;
}

export function Dossier({ threadId, team = false, withLink = false }: { threadId: string; team?: boolean; withLink?: boolean }) {
  const cache = useQueryClient();
  const path = team ? `/api/team/agenda/dossiers/${threadId}` : `/api/agenda/my/${threadId}`;
  const query = useQuery({ queryKey: [path], queryFn: () => supportApi<DossierDetail>(path), staleTime: 0, refetchInterval: 30_000 });
  const refresh = () => {
    query.refetch();
    cache.invalidateQueries({ predicate: q => String(q.queryKey[0]).includes("/agenda/") || String(q.queryKey[0]).startsWith("support-") });
  };
  if (!query.data || query.isError) return query.isError ? <ErrorText error={query.error} /> : <p role="status">Chargement du dossier…</p>;
  const data = query.data;
  return <section className="space-y-4 rounded-lg border bg-card p-4">
    <h2 className="font-serif text-xl font-bold">Demande : {lookup(names, data.status)}</h2>
    {team && <p className="break-words text-sm">{data.name} · {data.email} · {data.phone} · {data.reference}</p>}
    <QuoteDisplay data={data.snapshot} />
    {(data.session || data.current) && <div>
      <h3 className="font-medium">Créneaux actuellement au dossier</h3>
      {data.session?.status === "cancelled" && <p className="text-sm">Session annulée.</p>}
      {data.session ? <DayList slots={data.session.slots} /> : <SlotList slots={data.current ? [data.current] : []} />}
      {data.session && <p className="text-sm">{data.session.location}</p>}
    </div>}
    {data.validatedPrice != null && data.status !== "proposed" && <p className="text-sm">Montant validé : <strong>{priceEUR(data.validatedPrice)}</strong></p>}
    {(data.kind === "rental" || data.kind === "training") && ["confirmed", "completed"].includes(data.status) && !team && <SettlementPanel threadId={data.threadId} kind={data.kind} />}
    {data.funding && <p className="text-sm">Financement : {lookup(fundingModes, data.funding)} · {lookup(fundingStates, data.fundingStatus)}. La demande n’est pas une garantie de prise en charge.</p>}
    {data.form.situation && <p className="text-sm">Situation : {lookup(situations, String(data.form.situation))}</p>}
    {data.form.organisation && <p className="text-sm">Structure : {data.form.organisation}</p>}
    {data.kind === "rental" && <p className="text-sm">{data.form.use} · {data.form.guests} personne(s){data.form.offer && " · Offre de lancement demandée"}{data.form.needs && ` · ${data.form.needs}`}</p>}
    {data.status === "payment" && !team && <PayPanel threadId={data.threadId} />}
    {data.status === "payment" && team && <p className="text-sm" data-testid="payment-hold">Acceptée sous réserve du paiement en ligne : le créneau est bloqué (option) jusqu’au paiement ou à l’échéance. Suivi et retrait de l’option : Administration › Paiements.</p>}
    {data.status === "proposed" && (team ? data.proposalQuote && <QuoteDisplay data={data.proposalQuote} /> : <ProposalAnswer data={data} refresh={refresh} />)}
    {data.status === "confirmed" && data.proposalQuote && !team && <ProposalAnswer data={data} refresh={refresh} move />}
    {team && <Decision key={data.threadId} data={data} refresh={refresh} />}
    {withLink && <Button size="sm" variant="outline" asChild><Link href={`/admin?vue=messagerie&dossier=${data.threadId}`}>Conversation, attribution et notes internes</Link></Button>}
    <details className="rounded-lg border p-3 text-sm">
      <summary className="font-medium">Historique des décisions</summary>
      <ul className="mt-2 space-y-2">{data.events.map(e => <li key={e.id}>{formatParis(e.at)} · {e.field === "funding" ? "Financement : " : e.field === "payment" ? (e.to === "paid" ? "Réservation réglée" : "Règlement partiel") : e.field === "slot" ? "Créneau déplacé" : e.field === "reschedule" ? `Déplacement ${e.to === "proposed" ? "proposé" : e.to === "refused" ? "refusé" : e.to === "conflict" ? "impossible (créneau pris)" : "retiré"}` : ""}{["status", "funding"].includes(e.field) ? lookup(names, e.to) : ""}{e.reason && ` · ${e.reason}`}</li>)}</ul>
    </details>
  </section>;
}
