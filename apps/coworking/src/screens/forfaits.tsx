import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { endpoints } from "../api";
import { dayLong, dayOfIso, durationLabel, timeParis, useMe } from "../lib";
import { ErrorBox, Notice, PageHead, Shell, Skeleton, SessionError } from "../ui";
import { LoginPrompt } from "./account";
import { useCatalog } from "./home";
import { PackPurchase } from "./payment";

const hours = (minutes: number) => minutes % 60 ? durationLabel(minutes) : `${minutes / 60} h`;
const day = (iso: string) => dayLong(iso);
export function Forfaits() {
  const me = useMe();
  const list = useQuery({ queryKey: ["forfaits"], queryFn: endpoints.forfaits, enabled: Boolean(me.data) });
  const catalog = useCatalog();
  if (me.isLoading) return <Shell><PageHead title="Forfaits" /><Skeleton height={160} /></Shell>;
  if (me.error) return <SessionError title="Forfaits" error={me.error} retry={() => me.refetch()} />;
  if (!me.data) return <Shell><PageHead title="Forfaits" /><LoginPrompt reason="Connectez-vous pour consulter vos forfaits d’heures et leur solde." retour="/forfaits" /></Shell>;
  const rows = list.data?.rows ?? [];
  return <Shell><PageHead title="Forfaits" />
    <div className="stack" style={{ maxWidth: 720 }}>
      {list.isLoading ? <Skeleton height={160} count={2} /> : list.error ? <ErrorBox error={list.error} retry={() => list.refetch()} />
        : rows.length === 0 ? <Notice tone="neutral">Vous n’avez pas encore de forfait d’heures. Les packs de 10, 30, 60 ou 90 heures ont un prix qui dépend de l’espace (voir <Link href="/espaces">les fiches des espaces</Link>).</Notice>
        : rows.map(f => {
          const v = f.validity;
          const used = Math.min(100, Math.round(f.usedMinutes / Math.max(f.totalMinutes, 1) * 100));
          return <article key={f.id} className="panel" style={{ padding: 18 }} aria-labelledby={`f${f.id}`}>
            <div className="row between"><h2 id={`f${f.id}`} className="h2" style={{ fontSize: "1.15rem" }}>Forfait {f.hours} h{f.space ? ` · ${f.space}` : ""}</h2>
              <span className={`badge ${f.state ? (f.state === "Actif" ? "ok" : f.state === "Expiré" ? "bad" : "neutral") : !f.active ? "neutral" : v.status === "expired" ? "bad" : "ok"}`} data-testid={`pack-state-${f.id}`}>{f.state ?? (!f.active ? "Non actif" : v.status === "expired" ? "Expiré" : "Actif")}</span></div>
            <p style={{ margin: "10px 0 6px" }}><strong style={{ fontSize: "1.4rem", color: "var(--primary-strong)" }}>{hours(Math.max(f.remainingMinutes, 0))}</strong> restantes sur {f.hours} h</p>
            <div className="progress" role="img" aria-label={`${used} % utilisé`}><span style={{ width: `${used}%` }} /></div>
            <p className="small muted" style={{ marginTop: 8 }}>
              {v.status === "unknown" ? "Date d’achat validée non enregistrée : aucune échéance appliquée pour le moment."
                : v.status === "expired" ? `Expiré depuis le ${day(v.expiresOn)} : les heures restantes ne sont plus utilisables.`
                : `Valable jusqu’au ${day(v.validUntil)} inclus (achat validé du ${day(v.purchasedOn)}).`}
              {f.active && f.availableMinutes < f.remainingMinutes && v.status !== "expired" ? " Une partie du solde n’est pas disponible." : ""}
            </p>
            <p className="small" style={{ margin: "4px 0" }}>Consommées : {hours(f.usedMinutes)} sur {f.hours} h{f.createdAt ? ` · achat le ${dayLong(dayOfIso(f.createdAt))}` : ""}</p>
            {f.payment && <p className="small muted">Justificatif : paiement en ligne {f.payment.reference} · {(f.payment.amountCents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" })}{f.payment.paidAt ? ` le ${dayLong(dayOfIso(f.payment.paidAt))}` : ""}{f.payment.refund === "succeeded" ? " · remboursé" : ""}</p>}
            {f.state === "Actif" && f.availableMinutes >= 60 && (() => { const slug = (catalog.data ?? []).find(s => s.id === f.spaceId)?.slug;
              return slug ? <Link href={`/espaces/${slug}`} className="btn btn-primary btn-sm" style={{ marginTop: 8 }} data-testid={`book-with-pack-${f.id}`}>Réserver avec mon pack</Link> : null; })()}
            {f.uses.length > 0 && <details style={{ marginTop: 8 }}><summary style={{ cursor: "pointer", fontWeight: 600, minHeight: 44, display: "flex", alignItems: "center" }}>Mouvements ({f.uses.length})</summary>
              <ul className="list" style={{ marginTop: 8 }}>{f.uses.map(u => <li key={u.threadId} className="row between small" style={{ borderBottom: "1px solid var(--line)", paddingBottom: 8 }}>
                <span>{dayLong(dayOfIso(u.startsAt))} {timeParis(u.startsAt)} · {u.space ?? "Espace"}</span>
                <span>{u.status === "active" ? `− ${hours(u.minutes)}` : `${hours(u.minutes)} restituées`}</span></li>)}</ul></details>}
          </article>;
        })}
      <PackPurchase spaces={catalog.data ?? []} />
      <p className="help">Les heures sont débitées uniquement lorsqu’une réservation réglée par forfait est confirmée par l’équipe. Une annulation validée restitue les heures selon les règles de la Maison Beaux Lieux.</p>
    </div></Shell>;
}
