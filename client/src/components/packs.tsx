// Packs d'heures sur le site : vitrine avec achat (Stripe Checkout, montant calculé par le serveur), « Mes packs d'heures »
// et choix du pack dans « Demander un créneau ». Le crédit n'a lieu qu'après paiement vérifié ; le débit qu'à la confirmation.
import { useState } from "react";
import { Link } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CreditCard, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supportApi, supportError } from "@/lib/support-api";
import { useAuth } from "@/lib/auth";
import { formatParis, shortSpaceName } from "@shared/agenda";
import { usePaymentConfig } from "@/components/payment";

export type MyPack = {
  id: number; type: string; hours: number; space: string | null; spaceId: number | null; state: string; createdAt: string; active: boolean;
  totalMinutes: number; usedMinutes: number; remainingMinutes: number; availableMinutes: number;
  validity: { status: "unknown"; note: string } | { status: "valid" | "expired"; purchasedOn: string; expiresOn: string; validUntil: string; daysLeft: number };
  payment: { reference: string; paidAt: string | null; amountCents: number; refund: string; refundedCents: number } | null;
  uses: { threadId: string; minutes: number; startsAt: string; status: string; space: string | null }[];
};
type CatalogSpace = { id: number; name: string; slug?: string; forfaits: { hours: number; price: string }[]; seats?: { perSeat: true } | null };
export const hoursText = (m: number) => `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, "0")}` : ""}`;
const euros = (v: string | number) => Number(v).toLocaleString("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: Number(v) % 1 ? 2 : 0 });
const day = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const Err = ({ error }: { error: unknown }) => error ? <p className="text-sm text-destructive" role="alert">{supportError(error)}</p> : null;

export const useMyPacks = (enabled: boolean) => useQuery({ queryKey: ["/api/coworking/forfaits"], queryFn: () => supportApi<{ rows: MyPack[] }>("/api/coworking/forfaits"), enabled, staleTime: 0 });

function goToCheckout(url: string) {
  if (!/^https:\/\/checkout\.stripe\.com\//.test(url) && !/^http:\/\/127\.0\.0\.1:/.test(url)) throw new Error("Adresse de paiement inattendue.");
  window.location.assign(url);
}

/** Vitrine des packs (page Tarifs, fiche d'un espace) : prix total, heures, prix horaire équivalent, validité, achat. */
export function PackShop({ spaceId, compact = false }: { spaceId?: number; compact?: boolean }) {
  const config = usePaymentConfig();
  const { user } = useAuth();
  const catalog = useQuery({ queryKey: ["/api/coworking/catalog"], queryFn: () => supportApi<CatalogSpace[]>("/api/coworking/catalog"), staleTime: 60_000 });
  const [chosenSpace, setChosenSpace] = useState<number | null>(spaceId ?? null);
  const [picked, setPicked] = useState<number | null>(null);
  const [accepted, setAccepted] = useState(false);
  const buy = useMutation({ mutationFn: () => supportApi<{ url: string }>("/api/payments/packs/checkout", "POST", { spaceId: chosenSpace, hours: picked, accepted: true, surface: "site" }), onSuccess: d => goToCheckout(d.url) });
  const spaces = (catalog.data ?? []).filter(s => s.forfaits.length && (!spaceId || s.id === spaceId));
  const space = spaces.find(s => s.id === chosenSpace) ?? (spaces.length === 1 ? spaces[0] : undefined);
  const packs = config.data?.packs;
  const offer = (hours: number) => packs?.catalog?.find(c => c.hours === hours);
  if (!space && !spaces.length) return null;
  const sid = space?.id ?? null;
  return <section className="space-y-4" data-testid="pack-shop" aria-labelledby="pack-shop-title">
    {!compact && <h3 id="pack-shop-title" className="font-serif text-xl font-bold text-mbl-ink">Acheter un pack d’heures</h3>}
    {!spaceId && <div className="flex flex-wrap gap-2" role="group" aria-label="Espace du pack">
      {spaces.map(s => <button key={s.id} type="button" aria-pressed={s.id === sid} onClick={() => { setChosenSpace(s.id); setPicked(null); setAccepted(false); }}
        className={`min-h-11 rounded-md border px-3 py-1.5 text-sm ${s.id === sid ? "border-primary bg-primary text-primary-foreground" : "bg-background"}`}>{shortSpaceName(s.name)}</button>)}
    </div>}
    {!space ? <p className="text-sm text-muted-foreground">Choisissez un espace : les heures d’un pack s’utilisent dans l’espace choisi.</p>
      : <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{space.forfaits.map(f => {
        const o = offer(f.hours);
        return <article key={f.hours} className={`flex flex-col gap-2 rounded-xl border bg-card p-4 ${picked === f.hours ? "border-primary ring-1 ring-primary" : ""}`} data-testid={`pack-offer-${f.hours}`}>
          <p className="text-xs font-semibold uppercase tracking-[0.15em] text-primary">{o?.name ?? `Pack ${f.hours} h`}</p>
          <p className="font-serif text-2xl font-bold">{f.hours} heures</p>
          <p className="text-xl font-semibold">{euros(f.price)} <span className="text-sm font-normal text-muted-foreground">TTC</span></p>
          <p className="text-sm text-muted-foreground">soit {euros((Number(f.price) / f.hours).toFixed(2))} de l’heure · {shortSpaceName(space.name)}{space.seats ? ", salle entière" : ""}</p>
          <p className="text-sm">{o?.validity ? `Validité : ${o.validity}` : "Validité communiquée par l’équipe"}</p>
          {o?.enabled ? <Button className="mt-auto min-h-11" variant={picked === f.hours ? "default" : "outline"} onClick={() => { setPicked(f.hours); setAccepted(false); buy.reset(); }} data-testid={`button-pack-${f.hours}`}>Acheter ce pack</Button>
            : <p className="mt-auto text-xs text-muted-foreground">{packs?.reason ?? "Vente en ligne de ce pack indisponible pour le moment : l’équipe vous renseigne."}</p>}
        </article>;
      })}</div>}
    {space && picked && offer(picked)?.enabled && <div className="space-y-3 rounded-xl border border-primary/40 bg-card p-4" data-testid="pack-confirm">
      {config.data?.test && <p className="text-sm font-medium">Mode test · aucun paiement réel.</p>}
      <p className="text-sm"><strong>{offer(picked)?.name} · {picked} h</strong> pour l’{shortSpaceName(space.name)} : {euros(space.forfaits.find(f => f.hours === picked)!.price)} TTC.
        Heures utilisables dans cet espace{space.seats ? " (salle entière réservée)" : ""}, sans remise supplémentaire, pendant {offer(picked)?.validity ?? "la durée indiquée"}. Les heures sont créditées sur votre compte après confirmation du paiement.</p>
      {!user ? <Button asChild><Link href="/connexion">Se connecter pour acheter</Link></Button> : <>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={accepted} onChange={e => setAccepted(e.target.checked)} data-testid="pack-accept" />
          J’accepte ces conditions du pack (espace, validité, utilisation sur demande de créneau confirmée par l’équipe).</label>
        <Button onClick={() => buy.mutate()} disabled={!accepted || buy.isPending} data-testid="button-pack-checkout"><CreditCard className="mr-2 h-4 w-4" aria-hidden />Payer {euros(space.forfaits.find(f => f.hours === picked)!.price)}</Button>
        <p className="text-xs text-muted-foreground">Paiement sécurisé par Stripe. Aucune donnée de carte n’est conservée par la Maison Beaux Lieux.</p>
      </>}
      <Err error={buy.error} />
    </div>}
  </section>;
}

/** Mon compte › Mes packs d'heures : solde, consommation, échéance, historique, justificatif et « Réserver avec mon pack ». */
export function MyPacks() {
  const list = useMyPacks(true);
  if (list.isLoading) return <p role="status">Chargement de vos packs…</p>;
  if (list.error) return <Err error={list.error} />;
  const rows = list.data?.rows ?? [];
  return <section className="space-y-4" data-testid="my-packs">
    <h2 className="font-serif text-xl font-bold">Mes packs d’heures</h2>
    {!rows.length && <p className="text-sm text-muted-foreground">Vous n’avez pas encore de pack d’heures.</p>}
    {rows.map(p => {
      const pct = p.totalMinutes ? Math.round((p.usedMinutes / p.totalMinutes) * 100) : 0;
      const canBook = p.state === "Actif" && p.availableMinutes >= 60;
      return <article key={p.id} className="space-y-3 rounded-xl border bg-card p-4" data-testid={`my-pack-${p.id}`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div><h3 className="font-semibold">Pack {p.hours} h · {p.space ?? "tous espaces"}</h3>
            <p className="text-sm text-muted-foreground">Acheté le {p.validity.status !== "unknown" ? day(p.validity.purchasedOn) : day(p.createdAt)}{p.validity.status !== "unknown" ? ` · valable jusqu’au ${day(p.validity.validUntil)}` : ""}</p></div>
          <span className="rounded-full border px-2.5 py-0.5 text-xs font-medium" data-testid={`my-pack-state-${p.id}`}>{p.state}</span>
        </div>
        <dl className="grid grid-cols-3 gap-2 text-sm">
          <div><dt className="text-muted-foreground">Achetées</dt><dd className="font-semibold">{hoursText(p.totalMinutes)}</dd></div>
          <div><dt className="text-muted-foreground">Consommées</dt><dd className="font-semibold">{hoursText(p.usedMinutes)}</dd></div>
          <div><dt className="text-muted-foreground">Solde</dt><dd className="font-semibold" data-testid={`my-pack-balance-${p.id}`}>{hoursText(Math.max(p.remainingMinutes, 0))}</dd></div>
        </dl>
        <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden><div className="h-full bg-primary" style={{ width: `${pct}%` }} /></div>
        {p.validity.status === "unknown" && <p className="text-xs text-muted-foreground">{p.validity.note}</p>}
        {p.payment && <p className="text-xs text-muted-foreground">Justificatif : paiement en ligne {p.payment.reference} · {(p.payment.amountCents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" })}
          {p.payment.paidAt ? ` le ${formatParis(p.payment.paidAt)}` : ""}{p.payment.refund === "succeeded" ? ` · remboursé (${(p.payment.refundedCents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" })})` : ""}</p>}
        {p.uses.length > 0 && <details className="text-sm"><summary className="cursor-pointer font-medium">Historique des consommations ({p.uses.length})</summary>
          <ul className="mt-2 space-y-1">{p.uses.map(u => <li key={u.threadId}>{formatParis(u.startsAt)} · {u.space ?? ""} · {hoursText(u.minutes)} {u.status === "active" ? "débitées" : "rendues au solde"}</li>)}</ul></details>}
        {canBook && p.spaceId && <Button asChild size="sm"><Link href={`/reservation-espace?espace=${p.spaceId}&pack=${p.id}`} data-testid={`button-book-with-pack-${p.id}`}><Clock className="mr-1.5 h-4 w-4" aria-hidden />Réserver avec mon pack</Link></Button>}
      </article>;
    })}
  </section>;
}

/** Formulaire « Demander un créneau » : utiliser un pack actif et compatible (solde, heures nécessaires, solde après). */
export function PackChoice({ spaceId, minutes, value, change }: { spaceId: number; minutes: number; value: number | null; change: (id: number | null) => void }) {
  const { user } = useAuth();
  const list = useMyPacks(Boolean(user));
  const usable = (list.data?.rows ?? []).filter(p => p.state === "Actif" && p.availableMinutes > 0 && (!p.spaceId || p.spaceId === spaceId));
  if (!user || !usable.length) return null;
  const pack = usable.find(p => p.id === value);
  const durationOk = minutes >= 60 && (minutes - 60) % 30 === 0;
  return <fieldset className="space-y-2 rounded-lg border border-primary/40 p-3" data-testid="pack-choice">
    <legend className="px-1 text-sm font-semibold">Utiliser mon pack d’heures</legend>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(pack)} onChange={e => change(e.target.checked ? usable[0].id : null)} data-testid="pack-use" />Régler ce créneau avec mon pack (aucun paiement en ligne)</label>
    {pack && <>
      {usable.length > 1 && <select className="block h-10 w-full rounded-md border bg-background px-2 text-sm" value={pack.id} onChange={e => change(Number(e.target.value))} aria-label="Pack utilisé">
        {usable.map(p => <option key={p.id} value={p.id}>Pack {p.hours} h · {hoursText(p.availableMinutes)} disponibles</option>)}</select>}
      <dl className="grid grid-cols-3 gap-2 text-sm">
        <div><dt className="text-muted-foreground">Solde disponible</dt><dd className="font-semibold">{hoursText(pack.availableMinutes)}</dd></div>
        <div><dt className="text-muted-foreground">Heures nécessaires</dt><dd className="font-semibold">{minutes > 0 ? hoursText(minutes) : "—"}</dd></div>
        <div><dt className="text-muted-foreground">Solde après</dt><dd className="font-semibold" data-testid="pack-after">{minutes > 0 ? hoursText(Math.max(pack.availableMinutes - minutes, 0)) : "—"}</dd></div>
      </dl>
      {minutes > 0 && !durationOk && <p className="text-sm text-destructive" role="alert">Un pack se consomme par 60 minutes au minimum, puis par pas de 30 minutes.</p>}
      {minutes > pack.availableMinutes && <p className="text-sm text-destructive" role="alert">Solde insuffisant pour ce créneau.</p>}
      <p className="text-xs text-muted-foreground">Aucune heure n’est débitée maintenant : elles le sont à la confirmation par l’équipe, et rendues si la réservation est annulée avant son début.</p>
    </>}
  </fieldset>;
}
export const packUsable = (minutes: number, pack: MyPack | undefined) => Boolean(pack && minutes >= 60 && (minutes - 60) % 30 === 0 && minutes <= pack.availableMinutes);
