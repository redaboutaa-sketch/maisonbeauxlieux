// Fiche planning › Paiement d'une location confirmée : réglée ou non, montants, tentatives Stripe, remboursements,
// règlements hors ligne, et actions de l'équipe (lien de paiement, règlement reçu, ouverture, dispense). Aucun secret affiché.
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supportApi, supportError } from "@/lib/support-api";
import { formatParis, parisLocal } from "@shared/agenda";

type TeamSettlement = {
  state: string; label: string; status: string; dueCents: number; paidOnlineCents: number; manualCents: number; paidCents: number; remainingCents: number;
  refundedCents: number; overpaid: boolean; method: string | null; paidAt: string | null; historical: boolean; clientLinked: boolean; eligible: boolean;
  block: string | null; payableAfterClaim: boolean; setting: { enabled: boolean; since: string | null };
  orders: { id: string; reference: string; kind: string; amountCents: number; payment: string; fulfillment: string; refund: string; refundedCents: number;
    refunds: Record<string, { status: string; amount: number }>; exception: string | null; livemode: boolean; createdAt: string; paidAt: string | null;
    paymentIntent: string | null; dashboard: string | null;
    attempts: { status: string; createdAt: string; expiresAt: string; session: string | null; paymentStatus: string | null; error: string | null }[];
    journal: { action: string; source: string; at: string; reason: string | null }[] }[];
  entries: { id: string; kind: "manual" | "exempt" | "open"; amountCents: number | null; method: string | null; receivedOn: string | null; reason: string; by: string | null;
    at: string; voidedAt: string | null; voidedBy: string | null; voidReason: string | null }[];
  actions: { manual: boolean; open: boolean; exempt: boolean; link: boolean; void: boolean };
};
const money = (cents: number) => (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2 });
const methods = { especes: "Espèces", carte: "Carte bancaire sur place", cheque: "Chèque", virement: "Virement", autre: "Autre" } as const;
const tone = (state: string) => ["paid", "none"].includes(state) ? "ok" : ["exception", "refund_pending", "verify", "failed"].includes(state) ? "warn" : undefined;
const orderPayment: Record<string, string> = { due: "à payer", succeeded: "payé", expired: "session expirée", cancelled: "annulé", exception: "incohérent" };
const attemptLabels: Record<string, string> = { creating: "création", open: "ouverte", complete: "terminée", expired: "expirée", failed: "échec" };
const newKey = () => crypto.randomUUID();

export function SettlementCard({ threadId }: { threadId: string }) {
  const cache = useQueryClient();
  const path = `/api/team/payments/thread/${threadId}`;
  const query = useQuery({ queryKey: [path], queryFn: () => supportApi<TeamSettlement>(path), staleTime: 0, refetchInterval: 30_000 });
  const [panel, setPanel] = useState<null | "manual" | "open" | "exempt" | "void">(null);
  const [form, setForm] = useState({ amount: "", method: "especes" as keyof typeof methods, receivedOn: parisLocal(new Date()).slice(0, 10), reason: "", target: "" });
  const [notice, setNotice] = useState<string | null>(null);
  const key = useRef(newKey());
  const refresh = () => cache.invalidateQueries({ predicate: q => String(q.queryKey[0]).startsWith("/api/team/") });
  const act = useMutation({
    mutationFn: (kind: "manual" | "open" | "exempt" | "void" | "link") => kind === "link" ? supportApi<{ claim: boolean }>(`${path}/link`, "POST", {})
      : kind === "void" ? supportApi(`/api/team/payments/settlements/${form.target}/void`, "POST", { reason: form.reason })
      : supportApi(`${path}/${kind}`, "POST", kind === "manual" ? { key: key.current, amount: form.amount.replace(",", "."), method: form.method, receivedOn: form.receivedOn, reason: form.reason }
        : { key: key.current, reason: form.reason }),
    onSuccess: (result, kind) => {
      key.current = newKey(); setPanel(null); setForm(f => ({ ...f, reason: "", amount: "" })); refresh();
      setNotice(kind === "link" ? `Lien de paiement envoyé par e-mail${(result as { claim?: boolean })?.claim ? " (avec un code de rattachement : la demande n’est pas encore liée à un compte client)" : ""}.`
        : kind === "manual" ? "Règlement enregistré." : kind === "open" ? "Réservation ouverte au paiement en ligne." : kind === "exempt" ? "Aucun paiement en ligne ne sera demandé." : "Saisie neutralisée.");
    },
  });
  const s = query.data;
  if (query.isLoading) return <p role="status" className="text-sm">Chargement du paiement…</p>;
  if (query.error || !s) return <p className="pl-alert" role="alert">{supportError(query.error)}</p>;
  if (s.state === "not_applicable") return null;
  const open = (p: typeof panel) => { setPanel(panel === p ? null : p); setNotice(null); if (p === "manual") setForm(f => ({ ...f, amount: (s.remainingCents / 100).toFixed(2) })); };
  return <section className="pl-card space-y-2 p-3 text-sm" aria-labelledby={`pay-${threadId}`} data-testid="settlement-card">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 id={`pay-${threadId}`} className="font-medium">Paiement</h3>
      <span className="pl-chip" data-tone={tone(s.state)} data-testid="settlement-team-state">{s.label}</span>
    </div>
    {!s.setting.enabled && <p className="pl-note">Paiement en ligne des réservations confirmées désactivé (réglage de la direction) : aucun bouton n’est proposé au client.</p>}
    {s.state === "verify" && <p className="pl-alert">Réservation confirmée avant l’activation du paiement en ligne : vérifiez si un règlement a déjà été reçu, puis enregistrez-le, ouvrez le paiement en ligne ou indiquez qu’aucun paiement n’est requis.</p>}
    {s.overpaid && <p className="pl-alert">Montant reçu supérieur au montant validé : remboursez l’excédent dans Stripe ou régularisez.</p>}
    <dl className="grid grid-cols-[9rem_minmax(0,1fr)] gap-x-2 gap-y-1">
      <dt className="text-[color:var(--pl-muted)]">Montant validé</dt><dd>{money(s.dueCents)} TTC</dd>
      <dt className="text-[color:var(--pl-muted)]">Encaissé</dt><dd>{money(s.paidCents)}{s.paidCents ? ` (${[s.paidOnlineCents && `${money(s.paidOnlineCents)} en ligne`, s.manualCents && `${money(s.manualCents)} hors ligne`].filter(Boolean).join(" + ")})` : ""}</dd>
      <dt className="text-[color:var(--pl-muted)]">Reste à régler</dt><dd data-testid="settlement-remaining">{money(s.remainingCents)}</dd>
      {s.method && <><dt className="text-[color:var(--pl-muted)]">Mode de règlement</dt><dd>{s.method}</dd></>}
      {s.paidAt && <><dt className="text-[color:var(--pl-muted)]">Date de règlement</dt><dd>{formatParis(s.paidAt)}</dd></>}
      {s.refundedCents > 0 && <><dt className="text-[color:var(--pl-muted)]">Remboursé</dt><dd>{money(s.refundedCents)}</dd></>}
      <dt className="text-[color:var(--pl-muted)]">Paiement en ligne</dt><dd>{s.eligible ? "Proposé au client" : s.block ?? "—"}</dd>
    </dl>
    {notice && <p className="pl-success" role="status">{notice}</p>}
    <div className="flex flex-wrap gap-2">
      {s.actions.link && <button type="button" className="pl-btn" disabled={act.isPending} onClick={() => { setNotice(null); act.mutate("link"); }} data-testid="button-payment-link">Envoyer un lien de paiement</button>}
      {s.actions.manual && <button type="button" className="pl-btn" aria-pressed={panel === "manual"} onClick={() => open("manual")}>Enregistrer un règlement</button>}
      {s.actions.open && <button type="button" className="pl-btn" aria-pressed={panel === "open"} onClick={() => open("open")}>Ouvrir au paiement en ligne</button>}
      {s.actions.exempt && <button type="button" className="pl-btn" aria-pressed={panel === "exempt"} onClick={() => open("exempt")}>Aucun paiement requis</button>}
    </div>
    {panel && <form className="space-y-2 rounded-lg border p-2" onSubmit={e => { e.preventDefault(); act.mutate(panel); }}>
      {panel === "manual" && <>
        <p className="pl-note">Un règlement enregistré empêche un second encaissement en ligne. Une éventuelle session de paiement ouverte est d’abord fermée.</p>
        <label className="pl-field"><span>Montant reçu (€) *</span><input inputMode="decimal" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} required pattern="^\d{1,8}([.,]\d{1,2})?$" /></label>
        <label className="pl-field"><span>Mode *</span><select value={form.method} onChange={e => setForm({ ...form, method: e.target.value as keyof typeof methods })}>
          {Object.entries(methods).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="pl-field"><span>Reçu le *</span><input type="date" value={form.receivedOn} max={parisLocal(new Date()).slice(0, 10)} onChange={e => setForm({ ...form, receivedOn: e.target.value })} required /></label>
      </>}
      {panel === "open" && <p className="pl-note">Confirmez qu’aucun règlement n’a été reçu : le client pourra payer le montant validé en ligne.</p>}
      {panel === "exempt" && <p className="pl-note">Le client ne verra plus de bouton de paiement pour cette réservation.</p>}
      {panel === "void" && <p className="pl-note">La saisie reste visible, barrée, avec votre nom et ce motif.</p>}
      <label className="pl-field"><span>Motif interne *</span><input value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })} minLength={4} maxLength={400} required /></label>
      {act.error && <p className="pl-alert" role="alert">{supportError(act.error)}</p>}
      <div className="flex gap-2"><button type="submit" className="pl-btn pl-btn-primary" disabled={act.isPending || form.reason.trim().length < 4}>Valider</button>
        <button type="button" className="pl-btn" onClick={() => setPanel(null)}>Annuler</button></div>
    </form>}
    {!panel && act.error && <p className="pl-alert" role="alert">{supportError(act.error)}</p>}
    {s.entries.length > 0 && <details className="text-xs" open><summary>Décisions et règlements hors ligne ({s.entries.length})</summary>
      <ul className="mt-1 space-y-1">{s.entries.map(e => <li key={e.id} className={e.voidedAt ? "line-through opacity-70" : ""}>
        {formatParis(e.at)} · {e.kind === "manual" ? `Règlement ${money(e.amountCents ?? 0)} · ${methods[e.method as keyof typeof methods] ?? e.method} · reçu le ${e.receivedOn}` : e.kind === "open" ? "Ouverte au paiement en ligne" : "Aucun paiement requis"}
        {" · "}{e.reason}{e.by ? ` · ${e.by}` : ""}
        {e.voidedAt ? ` · neutralisée le ${formatParis(e.voidedAt)}${e.voidedBy ? ` par ${e.voidedBy}` : ""} (${e.voidReason})` : s.actions.void
          ? <button type="button" className="ml-2 underline" onClick={() => { setForm(f => ({ ...f, target: e.id, reason: "" })); setPanel("void"); }}>Neutraliser</button> : null}
      </li>)}</ul></details>}
    {s.orders.length > 0 && <details className="text-xs"><summary>Paiements en ligne ({s.orders.length})</summary>
      <ul className="mt-1 space-y-2">{s.orders.map(o => <li key={o.id}>
        <p>{o.reference} · {o.kind === "settlement" ? "règlement" : "option sous réserve"} · {money(o.amountCents)} · {orderPayment[o.payment] ?? o.payment}{o.paidAt ? ` le ${formatParis(o.paidAt)}` : ""}{!o.livemode ? " · test" : ""}
          {o.dashboard && <> · <a className="underline" href={o.dashboard} target="_blank" rel="noreferrer noopener">Voir dans Stripe</a></>}</p>
        {o.exception && <p className="pl-alert">{o.exception}</p>}
        {o.attempts.length > 0 && <p>Tentatives : {o.attempts.map(a => `${formatParis(a.createdAt)} ${attemptLabels[a.status] ?? a.status}${a.error ? ` (${a.error})` : ""}`).join(" · ")}</p>}
        {Object.keys(o.refunds ?? {}).length > 0 && <p>Remboursements : {Object.values(o.refunds).map(r => `${money(r.amount)} ${r.status}`).join(" · ")}</p>}
        {o.journal.length > 0 && <p className="text-[color:var(--pl-muted)]">{o.journal.map(j => `${formatParis(j.at)} ${j.action.replace(/_/g, " ")}`).join(" · ")}</p>}
      </li>)}</ul></details>}
  </section>;
}
