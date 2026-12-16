// Paiement en ligne sur le site : même API que l'application. Le paiement a lieu sur la page Stripe Checkout ; l'état affiché
// est toujours celui du serveur (une adresse de retour ne prouve rien).
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supportApi, supportError } from "@/lib/support-api";
import { formatParis } from "@shared/agenda";
import type { SettlementMode } from "@shared/payment-text";

export type PaymentConfig = { enabled: boolean; test: boolean; settlement?: { rental: SettlementMode; training: SettlementMode }; packs: { enabled: boolean; reason: string | null; validity: string | null;
  catalog?: { hours: number; name: string; enabled: boolean; validity: string | null }[] } };
export type PaymentOrder = {
  id: string; reference: string; kind: "rental" | "pack" | "settlement"; label: string; amountCents: number; payment: "due" | "succeeded" | "expired" | "cancelled" | "exception";
  fulfillment: "pending" | "done" | "released" | "exception"; refund: string; threadId: string | null; holdUntil: string | null; test: boolean;
};
export const centsText = (cents: number) => `${(cents / 100).toFixed(2).replace(".", ",").replace(",00", "")} €`;
export const usePaymentConfig = () => useQuery({ queryKey: ["/api/payments/config"], queryFn: () => supportApi<PaymentConfig>("/api/payments/config"), staleTime: 60_000 });

function goToCheckout(url: string) {
  if (!/^https:\/\/checkout\.stripe\.com\//.test(url) && !/^http:\/\/127\.0\.0\.1:/.test(url)) throw new Error("Adresse de paiement inattendue.");
  window.location.assign(url);
}
const Err = ({ error }: { error: unknown }) => error ? <p className="text-sm text-destructive" role="alert">{supportError(error)}</p> : null;

/** Location acceptée sous réserve du paiement : « Payer et confirmer ». */
export function PayPanel({ threadId }: { threadId: string }) {
  const query = useQuery({ queryKey: ["/api/payments/thread", threadId], queryFn: () => supportApi<{ order: PaymentOrder | null }>(`/api/payments/thread/${threadId}`), refetchInterval: 30_000 });
  const pay = useMutation({ mutationFn: () => supportApi<{ url: string }>(`/api/payments/thread/${threadId}/checkout`, "POST", { surface: "site" }), onSuccess: d => goToCheckout(d.url) });
  const order = query.data?.order;
  if (!order) return null;
  if (order.payment === "succeeded") return <p className="rounded-lg border border-green-600/40 p-3 text-sm" role="status">Paiement reçu ({centsText(order.amountCents)}) · référence {order.reference}.{order.fulfillment === "exception" ? " L’équipe finalise votre réservation et revient vers vous." : ""}</p>;
  if (order.payment !== "due") return null;
  return <section className="space-y-3 rounded-lg border border-primary/40 p-4" data-testid="payment-panel">
    <h3 className="font-semibold">Paiement attendu</h3>
    {order.test && <p className="text-sm font-medium" data-testid="payment-test-mode">Mode test · aucun paiement réel.</p>}
    <p className="text-sm">L’équipe a accepté votre demande. Le créneau vous est réservé jusqu’au <strong>{order.holdUntil ? formatParis(order.holdUntil) : "—"}</strong> ; la réservation est confirmée dès réception du paiement.</p>
    <p className="text-xl font-semibold">{centsText(order.amountCents)} <span className="text-sm font-normal text-muted-foreground">TTC</span></p>
    <Button onClick={() => pay.mutate()} disabled={pay.isPending} data-testid="button-pay"><CreditCard className="mr-2 h-4 w-4" aria-hidden /> Payer et confirmer</Button>
    <p className="text-xs text-muted-foreground">Paiement sécurisé par carte bancaire sur la page Stripe. Aucune donnée de carte n’est conservée par la Maison Beaux Lieux.</p>
    <Err error={pay.error} />
  </section>;
}

export type Settlement = {
  state: "none" | "verify" | "unpaid" | "pending" | "partial" | "paid" | "failed" | "expired" | "refund_pending" | "partially_refunded" | "refunded" | "exception";
  label: string; dueCents: number; paidCents: number; remainingCents: number; refundedCents: number; currency: "EUR"; paidAt: string | null;
  eligible: boolean; resume: boolean; message: string | null; test: boolean;
};
/** Montant avec centimes (« 12,00 € ») pour le règlement. */
export const amountText = (cents: number) => (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2 });
const retryText: Partial<Record<Settlement["state"], string>> = {
  pending: "Un paiement est en cours : vous pouvez reprendre la page de paiement sécurisée.",
  expired: "La session de paiement a expiré sans règlement. Vous pouvez réessayer ; votre réservation reste confirmée.",
  failed: "Le paiement n’a pas abouti. Vous pouvez réessayer ; votre réservation reste confirmée.",
  partial: "Une partie a déjà été réglée. Vous pouvez régler le reste en ligne.",
};

/** Réservation confirmée : statut du règlement et bouton « Payer ma réservation » (montant calculé par le serveur). */
export function SettlementPanel({ threadId, kind = "rental" }: { threadId: string; kind?: "rental" | "training" }) {
  const noun = kind === "training" ? "inscription" : "réservation";
  const query = useQuery({ queryKey: ["/api/payments/thread", threadId], queryFn: () => supportApi<{ settlement: Settlement | null }>(`/api/payments/thread/${threadId}`), refetchInterval: 30_000 });
  const pay = useMutation({ mutationFn: () => supportApi<{ url: string }>(`/api/payments/thread/${threadId}/settle`, "POST", { surface: "site" }), onSuccess: d => goToCheckout(d.url) });
  const s = query.data?.settlement;
  if (!s) return null;
  const paid = s.state === "paid";
  return <section className="space-y-3 rounded-lg border border-primary/40 p-4" aria-labelledby="settlement-title" data-testid="settlement-panel">
    <h3 id="settlement-title" className="font-semibold">Paiement</h3>
    {s.test && <p className="text-sm font-medium" data-testid="payment-test-mode">Mode test · aucun paiement réel.</p>}
    <dl className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
      <dt className="text-muted-foreground">{kind === "training" ? "Inscription" : "Réservation"}</dt><dd>Confirmée</dd>
      <dt className="text-muted-foreground">Paiement</dt><dd data-testid="settlement-state">{s.label}</dd>
      <dt className="text-muted-foreground">Montant total validé</dt><dd>{amountText(s.dueCents)} TTC</dd>
      {s.paidCents > 0 && <><dt className="text-muted-foreground">Déjà réglé</dt><dd>{amountText(s.paidCents)}{s.paidAt ? ` · le ${formatParis(s.paidAt, "date")}` : ""}</dd></>}
      {s.refundedCents > 0 && <><dt className="text-muted-foreground">Remboursé</dt><dd>{amountText(s.refundedCents)}</dd></>}
      {!paid && s.remainingCents > 0 && <><dt className="text-muted-foreground">Reste à régler</dt><dd className="font-semibold">{amountText(s.remainingCents)}</dd></>}
    </dl>
    {paid && <p className="rounded-md border border-green-600/40 p-3 text-sm font-medium" role="status" data-testid="settlement-paid">{kind === "training" ? "Inscription réglée" : "Réservation réglée"} · {amountText(s.paidCents)}{s.paidAt ? ` le ${formatParis(s.paidAt, "date")}` : ""}</p>}
    {s.eligible && <>
      <p className="text-sm">{retryText[s.state] ?? `Votre ${noun} est confirmée. Vous pouvez la régler dès maintenant en ligne.`}</p>
      <Button onClick={() => pay.mutate()} disabled={pay.isPending} className="w-full sm:w-auto" data-testid="button-settle">
        <CreditCard className="mr-2 h-4 w-4" aria-hidden /> {s.resume ? "Reprendre le paiement" : kind === "training" ? "Payer mon inscription" : "Payer ma réservation"} — {amountText(s.remainingCents)}
      </Button>
      <p className="text-xs text-muted-foreground">Paiement sécurisé par Stripe. Aucune donnée de carte n’est conservée par la Maison Beaux Lieux.</p>
    </>}
    {!s.eligible && !paid && s.message && <p className="text-sm text-muted-foreground">{s.message}</p>}
    <Err error={pay.error} />
  </section>;
}

/** Achat d'un pack d'heures (compte client). */
export function PackPurchase() {
  const config = usePaymentConfig();
  const catalog = useQuery({ queryKey: ["/api/coworking/catalog"], queryFn: () => supportApi<{ id: number; name: string; forfaits: { hours: number; price: string }[] }[]>("/api/coworking/catalog"), staleTime: 60_000 });
  const [spaceId, setSpaceId] = useState<number | null>(null);
  const [hours, setHours] = useState<number | null>(null);
  const [accepted, setAccepted] = useState(false);
  const buy = useMutation({ mutationFn: () => supportApi<{ url: string }>("/api/payments/packs/checkout", "POST", { spaceId, hours, accepted: true, surface: "site" }), onSuccess: d => goToCheckout(d.url) });
  if (!config.data) return null;
  if (!config.data.packs.enabled) return <p className="text-sm text-muted-foreground" data-testid="pack-sales-closed">{config.data.packs.reason}</p>;
  const spaces = (catalog.data ?? []).filter(s => s.forfaits.length);
  const space = spaces.find(s => s.id === spaceId);
  const pack = space?.forfaits.find(f => f.hours === hours);
  const price = (p: string) => p.replace(".00", "");
  return <section className="space-y-3 rounded-lg border p-4" data-testid="pack-purchase">
    <h3 className="font-semibold">Acheter un pack d’heures</h3>
    {config.data.test && <p className="text-sm font-medium">Mode test · aucun paiement réel.</p>}
    <label className="block text-sm font-medium" htmlFor="pack-space">Espace</label>
    <select id="pack-space" className="w-full rounded-md border bg-background p-2" value={spaceId ?? ""} onChange={e => { setSpaceId(Number(e.target.value) || null); setHours(null); }}>
      <option value="">Choisir un espace</option>{spaces.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
    {space && <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Volume du pack">{space.forfaits.map(f =>
      <Button key={f.hours} type="button" size="sm" variant={hours === f.hours ? "default" : "outline"} role="radio" aria-checked={hours === f.hours} onClick={() => setHours(f.hours)}>{f.hours} h · {price(f.price)} €</Button>)}</div>}
    {pack && <>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={accepted} onChange={e => setAccepted(e.target.checked)} />
        <span>Pack {pack.hours} h utilisable dans l’espace {space!.name}, valable {config.data.packs.validity ?? "selon la règle en vigueur"}. Montant {price(pack.price)} € TTC, sans remise supplémentaire. Les heures sont débitées à la confirmation de chaque réservation.</span></label>
      <Button disabled={!accepted || buy.isPending} onClick={() => buy.mutate()}><CreditCard className="mr-2 h-4 w-4" aria-hidden /> Payer {price(pack.price)} €</Button>
    </>}
    <Err error={buy.error} />
  </section>;
}

/** Retour de Stripe : vérification serveur, rafraîchissement limité. */
export function PaymentReturnView({ id, abandoned }: { id: string; abandoned: boolean }) {
  const [tries, setTries] = useState(0);
  const cache = useQueryClient();
  const valid = /^[0-9a-f-]{36}$/.test(id);
  const query = useQuery({ queryKey: ["/api/payments/orders", id], queryFn: () => supportApi<PaymentOrder>(`/api/payments/orders/${id}?verifier=1`), enabled: valid, retry: false });
  const order = query.data;
  const final = order && (order.fulfillment === "done" || order.payment !== "due" || abandoned);
  useEffect(() => {
    if (!order || final || tries >= 20) return;
    const timer = setTimeout(() => { setTries(t => t + 1); query.refetch(); }, 3000);
    return () => clearTimeout(timer);
  }, [order, final, tries, query]);
  useEffect(() => { if (order?.fulfillment === "done") cache.invalidateQueries(); }, [order?.fulfillment, cache]);
  if (!valid) return <p role="alert">Lien de paiement incomplet. Retrouvez vos réservations et forfaits dans votre compte.</p>;
  if (query.isLoading) return <p role="status">Vérification du paiement…</p>;
  if (query.error || !order) return <div className="space-y-2"><Err error={query.error ?? new Error("Paiement introuvable.")} /><Link href="/connexion" className="underline">Se connecter</Link></div>;
  const link = <Link href="/mon-compte" className="underline">Mon compte</Link>;
  const box = (tone: string, title: string, body: React.ReactNode) => <div className={`space-y-2 rounded-lg border p-4 ${tone}`} role="status" data-testid="payment-return"><p className="font-semibold">{title}</p><p className="text-sm">{body}</p></div>;
  return <div className="space-y-3">
    {order.test && <p className="text-sm font-medium" data-testid="payment-test-mode">Mode test · aucun paiement réel.</p>}
    {order.payment === "succeeded" && order.fulfillment === "done" ? box("border-green-600/40", "Paiement confirmé", <>{order.kind === "pack" ? "Votre pack d’heures est disponible." : order.kind === "settlement" ? "Votre réservation est réglée." : "Votre réservation est confirmée."} Référence {order.reference}. {link}</>)
      : order.payment === "succeeded" || order.payment === "exception" ? box("border-amber-500/50", "Paiement reçu", <>L’équipe vérifie et finalise votre {order.kind === "pack" ? "pack" : order.kind === "settlement" ? "règlement" : "réservation"}. Référence {order.reference}. {link}</>)
      : order.payment === "expired" || order.payment === "cancelled" ? box("border-destructive/40", "Paiement non effectué", <>{order.kind === "rental" ? "Le délai de paiement est dépassé et l’option a été libérée. L’équipe revient vers vous." : "Cette commande n’est plus ouverte."} {link}</>)
      : abandoned ? box("", "Paiement non effectué", <>Aucun montant n’a été débité.{order.kind === "rental" && order.holdUntil ? ` Vous pouvez reprendre le paiement jusqu’au ${formatParis(order.holdUntil)} depuis votre demande.` : ""} {link}</>)
      : box("", "Vérification en cours", <>{tries >= 20 ? "La confirmation de la banque prend plus de temps que prévu. Elle apparaîtra dans votre compte dès réception ; inutile de payer à nouveau." : "Nous attendons la confirmation de Stripe…"} {link}</>)}
  </div>;
}
