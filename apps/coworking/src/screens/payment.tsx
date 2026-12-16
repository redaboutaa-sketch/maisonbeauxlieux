// Paiement en ligne dans l'application : même API que le site. Le paiement se fait sur la page Stripe Checkout (navigateur
// système dans l'application installée) ; le retour n'est qu'un affichage : l'état est toujours lu auprès du serveur.
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard } from "lucide-react";
import { api } from "../api";
import type { SettlementMode } from "@shared/payment-text";
import { dayLong, dayOfIso, timeParis, useMe } from "../lib";
import { ErrorBox, Notice, PageHead, Shell, Skeleton } from "../ui";
import { LoginPrompt } from "./account";

export type PaymentConfig = { enabled: boolean; test: boolean; settlement?: { rental: SettlementMode; training: SettlementMode }; packs: { enabled: boolean; reason: string | null; validity: string | null;
  catalog?: { hours: number; name: string; enabled: boolean; validity: string | null }[] } };
export type Order = {
  id: string; reference: string; kind: "rental" | "pack" | "settlement"; label: string; amountCents: number; payment: "due" | "succeeded" | "expired" | "cancelled" | "exception";
  fulfillment: "pending" | "done" | "released" | "exception"; refund: string; threadId: string | null; bookingId: number | null; holdUntil: string | null; test: boolean;
  attempt: { status: string; expiresAt: string; paymentStatus: string | null } | null;
};
export const centsText = (cents: number) => `${(cents / 100).toFixed(2).replace(".", ",").replace(",00", "")} €`;
const at = (iso: string) => `${dayLong(dayOfIso(iso))} à ${timeParis(iso)}`;

export const usePaymentConfig = () => useQuery({ queryKey: ["payment-config"], queryFn: () => api<PaymentConfig>("/api/payments/config"), staleTime: 60_000 });

export function TestBanner() {
  const config = usePaymentConfig();
  return config.data?.test && config.data.enabled ? <Notice tone="warn"><strong>Mode test</strong> · aucun paiement réel n’est encaissé.</Notice> : null;
}

/** Redirection vers Stripe : dans l'application installée, la page s'ouvre dans le navigateur du système. */
export function goToCheckout(url: string) {
  if (!/^https:\/\/checkout\.stripe\.com\//.test(url) && !/^http:\/\/127\.0\.0\.1:/.test(url)) throw new Error("Adresse de paiement inattendue.");
  window.location.assign(url);
}

/** Récapitulatif d'une location acceptée sous réserve du paiement : bouton « Payer et confirmer ». */
export function PayPanel({ threadId }: { threadId: string }) {
  const query = useQuery({ queryKey: ["payment-thread", threadId], queryFn: () => api<{ order: Order | null }>(`/api/payments/thread/${threadId}`), refetchInterval: 30_000 });
  const pay = useMutation({
    mutationFn: () => api<{ url: string }>(`/api/payments/thread/${threadId}/checkout`, "POST", { surface: "app" }),
    onSuccess: data => goToCheckout(data.url),
  });
  const order = query.data?.order;
  if (!order) return query.error ? <ErrorBox error={query.error} retry={() => query.refetch()} /> : null;
  if (order.payment === "succeeded") return <Notice tone="ok">Paiement reçu ({centsText(order.amountCents)}) · référence {order.reference}.{order.fulfillment === "exception" ? " L’équipe finalise votre réservation et revient vers vous." : ""}</Notice>;
  if (order.payment !== "due") return null;
  return <section className="panel" style={{ padding: 18 }} aria-labelledby="payer">
    <h2 id="payer" className="h2" style={{ fontSize: "1.1rem" }}>Paiement attendu</h2>
    {order.test && <p className="small"><strong>Mode test</strong> · aucun paiement réel.</p>}
    <p>L’équipe a accepté votre demande. Le créneau vous est réservé jusqu’au <strong>{order.holdUntil ? at(order.holdUntil) : "—"}</strong> : la réservation est confirmée dès réception du paiement.</p>
    <p style={{ fontSize: "1.3rem", fontWeight: 700, margin: "6px 0 12px" }}>{centsText(order.amountCents)} <span className="small muted">TTC</span></p>
    <button type="button" className="btn btn-primary" disabled={pay.isPending} onClick={() => pay.mutate()}><CreditCard size={18} aria-hidden /> Payer et confirmer</button>
    <p className="help">Paiement sécurisé par carte bancaire sur la page Stripe. Aucune donnée de carte n’est conservée par la Maison Beaux Lieux.</p>
    <ErrorBox error={pay.error} />
  </section>;
}

export type Settlement = {
  state: "none" | "verify" | "unpaid" | "pending" | "partial" | "paid" | "failed" | "expired" | "refund_pending" | "partially_refunded" | "refunded" | "exception";
  label: string; dueCents: number; paidCents: number; remainingCents: number; refundedCents: number; currency: "EUR"; paidAt: string | null;
  eligible: boolean; resume: boolean; message: string | null; test: boolean;
};
export const amountText = (cents: number) => (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2 });
const retryText: Partial<Record<Settlement["state"], string>> = {
  pending: "Un paiement est en cours : vous pouvez reprendre la page de paiement sécurisée.",
  expired: "La session de paiement a expiré sans règlement. Vous pouvez réessayer ; votre réservation reste confirmée.",
  failed: "Le paiement n’a pas abouti. Vous pouvez réessayer ; votre réservation reste confirmée.",
  partial: "Une partie a déjà été réglée. Vous pouvez régler le reste en ligne.",
};

/** Réservation confirmée : statut du règlement et bouton « Payer ma réservation » (montant calculé par le serveur). */
export function SettlementPanel({ threadId }: { threadId: string }) {
  const query = useQuery({ queryKey: ["payment-thread", threadId], queryFn: () => api<{ settlement: Settlement | null }>(`/api/payments/thread/${threadId}`), refetchInterval: 30_000 });
  const pay = useMutation({
    mutationFn: () => api<{ url: string }>(`/api/payments/thread/${threadId}/settle`, "POST", { surface: "app" }),
    onSuccess: data => goToCheckout(data.url),
  });
  const s = query.data?.settlement;
  if (!s) return query.error ? <ErrorBox error={query.error} retry={() => query.refetch()} /> : null;
  const paid = s.state === "paid";
  return <section className="panel" style={{ padding: 18 }} aria-labelledby="regler" data-testid="settlement-panel">
    <h2 id="regler" className="h2" style={{ fontSize: "1.1rem" }}>Paiement</h2>
    {s.test && <p className="small"><strong>Mode test</strong> · aucun paiement réel.</p>}
    <div className="summary" style={{ margin: "8px 0" }}><dl>
      <div className="line"><dt>Réservation</dt><dd>Confirmée</dd></div>
      <div className="line"><dt>Paiement</dt><dd data-testid="settlement-state">{s.label}</dd></div>
      <div className="line"><dt>Montant total validé</dt><dd>{amountText(s.dueCents)} TTC</dd></div>
      {s.paidCents > 0 && <div className="line"><dt>Déjà réglé</dt><dd>{amountText(s.paidCents)}{s.paidAt ? ` · le ${dayLong(dayOfIso(s.paidAt))}` : ""}</dd></div>}
      {s.refundedCents > 0 && <div className="line"><dt>Remboursé</dt><dd>{amountText(s.refundedCents)}</dd></div>}
      {!paid && s.remainingCents > 0 && <div className="line"><dt>Reste à régler</dt><dd><strong>{amountText(s.remainingCents)}</strong></dd></div>}
    </dl></div>
    {paid && <Notice tone="ok"><strong>Réservation réglée</strong> · {amountText(s.paidCents)}{s.paidAt ? ` le ${dayLong(dayOfIso(s.paidAt))}` : ""}</Notice>}
    {s.eligible && <>
      <p>{retryText[s.state] ?? "Votre réservation est confirmée. Vous pouvez la régler dès maintenant en ligne."}</p>
      <button type="button" className="btn btn-primary" style={{ width: "100%" }} disabled={pay.isPending} onClick={() => pay.mutate()} data-testid="button-settle">
        <CreditCard size={18} aria-hidden /> {s.resume ? "Reprendre le paiement" : "Payer ma réservation"} — {amountText(s.remainingCents)}
      </button>
      <p className="help">Paiement sécurisé par Stripe. Aucune donnée de carte n’est conservée par la Maison Beaux Lieux.</p>
    </>}
    {!s.eligible && !paid && s.message && <p className="small muted">{s.message}</p>}
    <ErrorBox error={pay.error} />
  </section>;
}

/** Bouton « Payer ma réservation » d'une ligne de liste : même route serveur que la fiche (montant relu par le serveur). */
export function SettleButton({ threadId, cents, resume = false }: { threadId: string; cents: number; resume?: boolean }) {
  const pay = useMutation({
    mutationFn: () => api<{ url: string }>(`/api/payments/thread/${threadId}/settle`, "POST", { surface: "app" }),
    onSuccess: data => goToCheckout(data.url),
  });
  return <div className="stack" style={{ gap: 4 }}>
    <button type="button" className="btn btn-primary btn-sm" disabled={pay.isPending} onClick={() => pay.mutate()} data-testid={`button-settle-${threadId}`}>
      <CreditCard size={16} aria-hidden /> {resume ? "Reprendre le paiement" : "Payer ma réservation"} — {amountText(cents)}</button>
    <ErrorBox error={pay.error} />
  </div>;
}

/** Retour de Stripe : l'état est vérifié par le serveur (jamais déduit de l'adresse), avec un nombre limité de vérifications. */
export function PaymentReturn() {
  const me = useMe();
  const params = new URLSearchParams(window.location.search);
  const id = params.get("commande") ?? "";
  const abandoned = params.get("abandon") === "1";
  const [tries, setTries] = useState(0);
  const client = useQueryClient();
  const valid = /^[0-9a-f-]{36}$/.test(id);
  const query = useQuery({ queryKey: ["payment-order", id], queryFn: () => api<Order>(`/api/payments/orders/${id}?verifier=1`), enabled: Boolean(me.data) && valid });
  const order = query.data;
  const final = order && (order.fulfillment === "done" || order.payment !== "due" || abandoned);
  useEffect(() => {
    if (!order || final || tries >= 20) return;
    const timer = setTimeout(() => { setTries(t => t + 1); query.refetch(); }, 3000);
    return () => clearTimeout(timer);
  }, [order, final, tries, query]);
  useEffect(() => { if (order?.fulfillment === "done") { client.invalidateQueries({ queryKey: ["reservations"] }); client.invalidateQueries({ queryKey: ["forfaits"] }); } }, [order?.fulfillment, client]);
  if (me.isLoading) return <Shell><PageHead title="Paiement" /><Skeleton height={140} /></Shell>;
  // Page ouverte dans le navigateur du téléphone (retour de Stripe) alors que le client a payé depuis l'application installée :
  // bouton vers l'application (schéma maisonbeauxlieux://), le statut y est relu auprès du serveur.
  const inBrowserOnPhone = !window.Capacitor?.isNativePlatform?.() && /iPhone|iPad|Android/i.test(navigator.userAgent);
  const backToApp = inBrowserOnPhone && valid ? <a className="btn btn-primary btn-block" href={`maisonbeauxlieux://paiement/retour?commande=${id}${abandoned ? "&abandon=1" : ""}`} data-testid="back-to-app">Revenir dans l’application</a> : null;
  if (!me.data) return <Shell><PageHead title="Paiement" />{backToApp}<LoginPrompt reason="Votre paiement est traité par Stripe et enregistré même si cette page ne s’est pas ouverte. Si vous avez payé depuis l’application installée, revenez-y : le statut s’y actualise automatiquement. Sinon, connectez-vous pour le vérifier." retour={`/paiement/retour?commande=${id}`} /></Shell>;
  if (!valid) return <Shell><PageHead title="Paiement" back="/reservations" /><Notice tone="error">Lien de paiement incomplet. Retrouvez vos réservations et forfaits dans votre compte.</Notice></Shell>;
  const link = order?.kind === "pack" ? <Link href="/forfaits">Voir mes forfaits</Link> : order?.threadId ? <Link href={`/reservations/${order.threadId}`}>Voir ma réservation</Link> : <Link href="/reservations">Mes réservations</Link>;
  let content;
  if (query.isLoading) content = <Skeleton height={120} />;
  else if (query.error || !order) content = <ErrorBox error={query.error ?? new Error("Paiement introuvable.")} retry={() => query.refetch()} />;
  else if (order.payment === "succeeded" && order.fulfillment === "done") content = <Notice tone="ok"><strong>Paiement confirmé</strong> · {order.kind === "pack" ? "votre pack d’heures est disponible." : order.kind === "settlement" ? "votre réservation est réglée." : "votre réservation est confirmée."} Référence {order.reference}. {link}</Notice>;
  else if (order.payment === "succeeded" || order.payment === "exception") content = <Notice tone="warn"><strong>Paiement reçu</strong> · l’équipe vérifie et finalise votre {order.kind === "pack" ? "pack" : order.kind === "settlement" ? "règlement" : "réservation"}. Vous serez informé·e dans votre compte. Référence {order.reference}.</Notice>;
  else if (order.payment === "expired" || order.payment === "cancelled") content = <Notice tone="error"><strong>Paiement non effectué</strong> · {order.kind === "rental" ? "le délai de paiement est dépassé et l’option a été libérée. L’équipe revient vers vous." : "cette commande n’est plus ouverte."} {link}</Notice>;
  else if (abandoned) content = <Notice tone="neutral"><strong>Paiement non effectué</strong> · aucun montant n’a été débité. {order.kind === "rental" && order.holdUntil ? `Vous pouvez reprendre le paiement jusqu’au ${at(order.holdUntil)}.` : ""} {link}</Notice>;
  else content = <Notice tone="info"><strong>Vérification en cours</strong> · {tries >= 20 ? "la confirmation de la banque prend plus de temps que prévu. Elle apparaîtra dans votre compte dès réception ; inutile de payer à nouveau." : "nous attendons la confirmation de Stripe…"} {link}</Notice>;
  return <Shell><PageHead title="Paiement" back="/reservations" /><div className="stack" style={{ maxWidth: 620 }}>{order?.test && <Notice tone="warn"><strong>Mode test</strong> · aucun paiement réel.</Notice>}{content}</div></Shell>;
}

/** Achat d'un pack d'heures : prix lus dans le catalogue commun, montant recalculé par le serveur. */
export function PackPurchase({ spaces }: { spaces: { id: number; name: string; forfaits: { hours: number; price: string }[] }[] }) {
  const config = usePaymentConfig();
  const [spaceId, setSpaceId] = useState<number | null>(null);
  const [hours, setHours] = useState<number | null>(null);
  const [accepted, setAccepted] = useState(false);
  const buy = useMutation({
    mutationFn: () => api<{ url: string }>("/api/payments/packs/checkout", "POST", { spaceId, hours, accepted: true, surface: "app" }),
    onSuccess: data => goToCheckout(data.url),
  });
  if (!config.data) return null;
  if (!config.data.packs.enabled) return <Notice tone="neutral">{config.data.packs.reason ?? "Les packs s’achètent auprès de l’équipe."}</Notice>;
  const space = spaces.find(s => s.id === spaceId);
  const pack = space?.forfaits.find(f => f.hours === hours);
  return <section className="panel stack" style={{ padding: 18 }} aria-labelledby="acheter">
    <h2 id="acheter" className="h2" style={{ fontSize: "1.1rem" }}>Acheter un pack d’heures</h2>
    {config.data.test && <p className="small"><strong>Mode test</strong> · aucun paiement réel.</p>}
    <div className="field"><label htmlFor="pack-space">Espace</label>
      <select id="pack-space" className="input" value={spaceId ?? ""} onChange={e => { setSpaceId(Number(e.target.value) || null); setHours(null); }}>
        <option value="">Choisir un espace</option>{spaces.filter(s => s.forfaits.length).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
    {space && <div className="chips" role="radiogroup" aria-label="Volume du pack">{space.forfaits.map(f =>
      <button key={f.hours} type="button" role="radio" aria-checked={hours === f.hours} className="chip" disabled={config.data!.packs.catalog?.find(c => c.hours === f.hours)?.enabled === false}
        onClick={() => setHours(f.hours)}>{config.data!.packs.catalog?.find(c => c.hours === f.hours)?.name ?? "Pack"} {f.hours} h · {f.price.replace(".00", "")} € · {(Number(f.price) / f.hours).toFixed(2).replace(".", ",").replace(",00", "")} €/h</button>)}</div>}
    {pack && <>
      <label className="row" style={{ alignItems: "flex-start", gap: 10 }}><input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} style={{ marginTop: 4 }} />
        <span className="small">Pack {pack.hours} h utilisable dans l’espace {space!.name}, valable {config.data.packs.validity ?? "selon la règle en vigueur"}. Montant {pack.price.replace(".00", "")} € TTC, sans remise supplémentaire. Les heures sont débitées à la confirmation de chaque réservation.</span></label>
      <button type="button" className="btn btn-primary" disabled={!accepted || buy.isPending} onClick={() => buy.mutate()}><CreditCard size={18} aria-hidden /> Payer {pack.price.replace(".00", "")} €</button>
    </>}
    <ErrorBox error={buy.error} />
  </section>;
}
