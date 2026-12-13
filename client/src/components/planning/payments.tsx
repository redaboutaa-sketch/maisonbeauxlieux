// Administration › Paiements : suivi des commandes (location sous option, packs), états distincts du paiement, de la
// réalisation et du remboursement, liens Dashboard, reprise contrôlée et retrait d'option. Aucun secret n'est affiché.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supportApi, supportError } from "@/lib/support-api";
import { formatParis } from "@shared/agenda";
import { centsText } from "@/components/payment";

type Row = {
  id: string; reference: string; kind: "rental" | "pack" | "settlement"; label: string; amountCents: number; payment: string; fulfillment: string; refund: string; refundedCents: number;
  threadId: string | null; threadReference: string | null; bookingId: number | null; holdUntil: string | null; test: boolean; createdAt: string; paidAt: string | null;
  client: { name: string; email: string }; exception: string | null; tarifVersion: string | null;
  attempt: { status: string; expiresAt: string } | null; stripe: { session: string | null; paymentIntent: string | null; livemode: boolean };
  journal: { action: string; source: string; at: string; reason: string | null }[];
};
type Diagnostic = { env: string; requested: boolean; enabled: boolean; receiving: boolean; secretKey: string; webhookSecret: string; paymentMethodConfiguration: string; apiVersion: string; problems: string[]; checkoutMinutes: number; holdHours: number };

const paymentLabels: Record<string, string> = { due: "À payer", succeeded: "Payé", expired: "Expiré", cancelled: "Option retirée", exception: "Incohérent (à vérifier)" };
const fulfillmentLabels: Record<string, string> = { pending: "En attente", done: "Réalisé", released: "Option libérée", exception: "À reprendre" };
const refundLabels: Record<string, string> = { none: "—", pending: "Remboursement en cours", succeeded: "Remboursé", failed: "Remboursement en échec" };
const filters = [["tous", "Toutes"], ["attente", "En attente de paiement"], ["payes", "Payées"], ["reprendre", "À reprendre"], ["remboursement", "Remboursements"], ["expirees", "Expirées ou retirées"]] as const;
const dashboard = (r: Row) => r.stripe.paymentIntent ? `https://dashboard.stripe.com/${r.stripe.livemode ? "" : "test/"}payments/${r.stripe.paymentIntent}` : null;

export function Payments() {
  const [filter, setFilter] = useState<string>("tous");
  const cache = useQueryClient();
  const query = useQuery({ queryKey: ["/api/team/payments", filter], queryFn: () => supportApi<{ diagnostic: Diagnostic; orders: Row[] }>(`/api/team/payments?filtre=${filter}`), refetchInterval: 60_000 });
  const refresh = () => cache.invalidateQueries({ predicate: q => String(q.queryKey[0]).startsWith("/api/team/payments") });
  const reconcile = useMutation({ mutationFn: () => supportApi("/api/team/payments/reconcile", "POST", {}), onSuccess: refresh });
  const d = query.data?.diagnostic;
  return <section className="space-y-4" aria-labelledby="paiements-titre">
    <h1 id="paiements-titre" className="pl-title">Paiements en ligne</h1>
    {d && <div className="pl-card space-y-1 text-sm" data-testid="payments-diagnostic">
      <p><strong>{d.env === "test" ? "Mode test" : "Mode réel (live)"}</strong> · nouveaux paiements {d.enabled ? "ouverts" : "fermés"} · réception des événements {d.receiving ? "active" : "inactive"}</p>
      <p>Clé secrète : {d.secretKey} · secret du webhook : {d.webhookSecret} · moyens de paiement : {d.paymentMethodConfiguration} · version d’API : {d.apiVersion}</p>
      <p>Session de paiement : {d.checkoutMinutes} min · option sur créneau : {d.holdHours} h maximum</p>
      {d.problems.length > 0 && <p className="pl-alert">À compléter : {d.problems.join(" · ")}</p>}
    </div>}
    <div className="flex flex-wrap items-center gap-2">
      {filters.map(([k, v]) => <button key={k} type="button" className="pl-btn" aria-pressed={filter === k} onClick={() => setFilter(k)}>{v}</button>)}
      <button type="button" className="pl-btn" disabled={reconcile.isPending} onClick={() => reconcile.mutate()}>Relire Stripe (réconciliation)</button>
    </div>
    {reconcile.error && <p className="pl-alert" role="alert">{supportError(reconcile.error)}</p>}
    {query.isLoading ? <p role="status">Chargement…</p> : query.error ? <p className="pl-alert" role="alert">{supportError(query.error)}</p>
      : !query.data?.orders.length ? <p className="pl-note">Aucune commande pour ce filtre.</p>
      : <ul className="space-y-3">{query.data.orders.map(r => <PaymentRow key={r.id} row={r} refresh={refresh} />)}</ul>}
  </section>;
}

function PaymentRow({ row: r, refresh }: { row: Row; refresh: () => void }) {
  const [mode, setMode] = useState<null | "withdraw" | "retry">(null);
  const [reason, setReason] = useState("");
  const [next, setNext] = useState<"review" | "refused" | "cancelled">("review");
  const sync = useMutation({ mutationFn: () => supportApi(`/api/team/payments/${r.id}/sync`, "POST", {}), onSuccess: refresh });
  const act = useMutation({
    mutationFn: () => mode === "retry" ? supportApi(`/api/team/payments/${r.id}/retry`, "POST", { reason })
      : supportApi(`/api/team/payments/${r.id}/withdraw`, "POST", { next, reason }),
    onSuccess: () => { setMode(null); setReason(""); refresh(); },
  });
  const link = dashboard(r);
  return <li className="pl-card space-y-2" data-testid={`payment-${r.reference}`}>
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <p className="font-medium">{r.label} · <strong>{centsText(r.amountCents)}</strong> TTC{r.test && <span className="pl-chip ml-2">test</span>}</p>
      <p className="text-xs">{r.reference}{r.threadReference ? ` · dossier ${r.threadReference}` : ""}</p>
    </div>
    <p className="text-sm">{r.client.name} · {r.client.email}</p>
    <p className="flex flex-wrap gap-2 text-sm">
      <span className="pl-chip" data-tone={r.payment === "succeeded" ? "ok" : r.payment === "due" ? "warn" : undefined}>Paiement : {r.kind === "settlement" && r.payment === "cancelled" ? "Annulé (montant ou réservation modifiés)" : paymentLabels[r.payment] ?? r.payment}</span>
      <span className="pl-chip" data-tone={r.fulfillment === "done" ? "ok" : r.fulfillment === "exception" ? "warn" : undefined}>{r.kind === "pack" ? "Pack" : r.kind === "settlement" ? "Règlement d’une réservation confirmée" : "Réservation"} : {r.kind === "settlement" ? ({ pending: "En attente", done: "Enregistré", released: "—", exception: "À traiter" } as Record<string, string>)[r.fulfillment] ?? r.fulfillment : fulfillmentLabels[r.fulfillment] ?? r.fulfillment}</span>
      {r.refund !== "none" && <span className="pl-chip" data-tone="warn">{refundLabels[r.refund]}{r.refundedCents ? ` (${centsText(r.refundedCents)})` : ""}</span>}
    </p>
    <p className="text-xs text-[color:var(--pl-muted)]">Créée le {formatParis(r.createdAt)}{r.paidAt ? ` · payée le ${formatParis(r.paidAt)}` : ""}{r.holdUntil && r.payment === "due" ? ` · option jusqu’au ${formatParis(r.holdUntil)}` : ""}
      {r.attempt ? ` · session ${r.attempt.status} (échéance ${formatParis(r.attempt.expiresAt)})` : " · aucune session ouverte"} · grille {r.tarifVersion ?? "—"}</p>
    {r.exception && <p className="pl-alert">{r.exception}</p>}
    <div className="flex flex-wrap gap-2">
      {link && <a className="pl-btn" href={link} target="_blank" rel="noreferrer noopener">Voir dans Stripe</a>}
      {r.stripe.session && <span className="text-xs">Session {r.stripe.session.slice(0, 14)}… {r.stripe.paymentIntent ? `· ${r.stripe.paymentIntent.slice(0, 14)}…` : ""}</span>}
      <button type="button" className="pl-btn" disabled={sync.isPending} onClick={() => sync.mutate()}>Relire l’état Stripe</button>
      {r.payment === "succeeded" && r.fulfillment === "exception" && <button type="button" className="pl-btn" onClick={() => setMode("retry")}>Reprendre la finalisation</button>}
      {r.payment === "due" && r.kind === "rental" && <button type="button" className="pl-btn pl-btn-danger" onClick={() => setMode("withdraw")}>Retirer l’option</button>}
    </div>
    {sync.error && <p className="pl-alert" role="alert">{supportError(sync.error)}</p>}
    {mode && <form className="space-y-2 rounded-lg border p-2" onSubmit={e => { e.preventDefault(); act.mutate(); }}>
      {mode === "withdraw" && <><p className="pl-note">La session Stripe est d’abord fermée ; si un paiement est arrivé entre-temps, il prévaut et l’option est conservée.</p>
        <label className="pl-field"><span>Suite de la demande</span><select value={next} onChange={e => setNext(e.target.value as typeof next)}>
          <option value="review">Repasser en étude</option><option value="refused">Refuser</option><option value="cancelled">Annuler</option></select></label></>}
      <label className="pl-field"><span>{mode === "withdraw" ? "Message visible par le client *" : "Motif interne de la reprise *"}</span>
        <input value={reason} onChange={e => setReason(e.target.value)} minLength={4} maxLength={700} required /></label>
      {act.error && <p className="pl-alert" role="alert">{supportError(act.error)}</p>}
      <div className="flex gap-2"><button type="submit" className="pl-btn pl-btn-primary" disabled={act.isPending || reason.trim().length < 4}>Valider</button>
        <button type="button" className="pl-btn" onClick={() => setMode(null)}>Annuler</button></div>
    </form>}
    {r.journal.length > 0 && <details className="text-xs"><summary>Journal ({r.journal.length})</summary>
      <ul className="mt-1 space-y-0.5">{r.journal.map((j, i) => <li key={i}>{formatParis(j.at)} · {j.action.replace(/_/g, " ")} · {j.source}{j.reason ? ` · ${j.reason}` : ""}</li>)}</ul></details>}
  </li>;
}
