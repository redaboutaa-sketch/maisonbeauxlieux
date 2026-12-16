import { useState } from "react";
import { Link, useParams } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, MessageCircle, RotateCcw } from "lucide-react";
import { api, endpoints, origin, type AppReservation } from "../api";
import { dayLong, dayOfIso, euro, formulaNames, timeParis, useMe, uuid } from "../lib";
import { ErrorBox, Notice, PageHead, photo, Shell, Skeleton, StatusBadge, statusInfo, SessionError } from "../ui";
import { useCatalog } from "./home";
import { LoginPrompt } from "./account";
import { amountText, PayPanel, SettleButton, SettlementPanel } from "./payment";
import type { ClientPayment } from "@shared/coworking";
import { amountLines } from "@shared/vat";

/** Statut de paiement d'une ligne (libellé et montants fournis par le serveur, identiques au site). */
function PaymentLine({ p }: { p: ClientPayment }) {
  const amounts = p.remainingCents > 0 ? ` · reste ${amountText(p.remainingCents)}`
    : p.paidCents > 0 && !p.refundedCents ? ` · ${amountText(p.paidCents)}${p.paidAt ? ` le ${dayLong(dayOfIso(p.paidAt))}` : ""}`
    : p.refundedCents > 0 ? ` · ${amountText(p.refundedCents)} remboursé${p.refundedCents > 0 ? "s" : ""}` : "";
  return <div className="small" data-testid="reservation-payment"><strong>Paiement :</strong> {p.label}{p.dueCents > 0 && p.key !== "awaiting_confirmation" ? ` · validé ${amountText(p.dueCents)}` : ""}{amounts}</div>;
}

const when = (slot: { start: string; end: string } | null) => slot ? `${dayLong(dayOfIso(slot.start))} · ${timeParis(slot.start)} – ${timeParis(slot.end)}` : "Créneau à préciser";
const pending = (r: AppReservation) => ["received", "review", "proposed", "payment"].includes(r.status);
const upcoming = (r: AppReservation) => r.status === "confirmed" && r.slot && Date.parse(r.slot.end) >= Date.now();

export function Reservations() {
  const me = useMe();
  const catalog = useCatalog();
  const [tab, setTab] = useState<"upcoming" | "pending" | "history">("upcoming");
  const list = useQuery({ queryKey: ["reservations"], queryFn: endpoints.reservations, enabled: Boolean(me.data), refetchInterval: 60_000 });
  if (me.isLoading) return <Shell><PageHead title="Réservations" /><Skeleton height={120} count={2} /></Shell>;
  if (me.error) return <SessionError title="Réservations" error={me.error} retry={() => me.refetch()} />;
  if (!me.data) return <Shell><PageHead title="Réservations" /><LoginPrompt reason="Connectez-vous pour retrouver vos demandes et réservations." retour="/reservations" /></Shell>;
  const rows = list.data?.rows ?? [];
  const groups = {
    upcoming: rows.filter(upcoming).sort((a, b) => a.slot!.start.localeCompare(b.slot!.start)),
    pending: rows.filter(pending),
    history: rows.filter(r => !pending(r) && !upcoming(r)),
  };
  const shown = groups[tab];
  const images = new Map((catalog.data ?? []).map(s => [s.id, photo(s)]));
  return <Shell>
    <PageHead title="Réservations" />
    <div className="segmented" role="tablist" aria-label="Filtrer les réservations">
      {([["upcoming", "À venir"], ["pending", "En attente"], ["history", "Historique"]] as const).map(([k, label]) =>
        <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{label}{groups[k].length ? ` (${groups[k].length})` : ""}</button>)}
    </div>
    <div style={{ marginTop: 16 }}>
      {list.isLoading ? <Skeleton height={100} count={3} /> : list.error ? <ErrorBox error={list.error} retry={() => list.refetch()} />
        : shown.length === 0 ? <Notice tone="neutral">{tab === "upcoming" ? "Aucune réservation confirmée à venir." : tab === "pending" ? "Aucune demande en attente." : "Aucun historique pour le moment."}{" "}
          <Link href="/espaces">Réserver un espace</Link>{tab !== "upcoming" ? null : <> · <Link href="/compte/rattacher">Rattacher une demande faite sur le site</Link></>}</Notice>
        : <ul className="list">{shown.map(r => <li key={r.threadId}><Link href={`/reservations/${r.threadId}`} className="item">
          {r.spaceId && images.get(r.spaceId) ? <img src={images.get(r.spaceId)} alt="" /> : null}
          <div className="grow">
            <div className="row between" style={{ alignItems: "flex-start" }}><strong>{r.spaceName ?? "Espace"}</strong><StatusBadge status={r.status} end={r.slot?.end} /></div>
            <div className="small muted">{when(r.slot)}</div>
            <div className="small">{r.formula ? formulaNames[r.formula] : ""}{r.price ? ` · ${euro(r.price)}` : ""}{r.unread ? ` · ${r.unread} nouveau${r.unread > 1 ? "x" : ""} message${r.unread > 1 ? "s" : ""}` : ""}</div>
            {r.payment && <PaymentLine p={r.payment} />}
          </div></Link>
          {r.payment?.eligible && r.payment.key !== "awaiting_payment" && r.payment.remainingCents > 0 &&
            <div style={{ padding: "0 14px 12px" }}><SettleButton threadId={r.threadId} cents={r.payment.remainingCents} resume={r.payment.key === "pending"} /></div>}
          {r.payment?.key === "awaiting_payment" && r.payment.eligible &&
            <div style={{ padding: "0 14px 12px" }}><Link href={`/reservations/${r.threadId}`} className="btn btn-primary btn-sm">Payer et confirmer — {amountText(r.payment.remainingCents)}</Link></div>}
        </li>)}</ul>}
    </div>
  </Shell>;
}

type Thread = { messages: { id: number; author: string; body: string; createdAt: string; authorName: string | null }[] };
export function ReservationScreen() {
  const { id } = useParams<{ id: string }>();
  const me = useMe();
  const client = useQueryClient();
  const detail = useQuery({ queryKey: ["reservation", id], queryFn: () => endpoints.reservation(id), enabled: Boolean(me.data) });
  const thread = useQuery({ queryKey: ["thread", id], queryFn: () => api<Thread>(`/api/support/threads/${id}`), enabled: Boolean(me.data) });
  const [message, setMessage] = useState("");
  const [key, setKey] = useState(uuid);
  const refresh = () => { client.invalidateQueries({ queryKey: ["reservation", id] }); client.invalidateQueries({ queryKey: ["thread", id] }); client.invalidateQueries({ queryKey: ["reservations"] }); };
  const reply = useMutation({
    mutationFn: (body: string) => api(`/api/support/threads/${id}/reply`, "POST", { key, message: body }),
    onSuccess: () => { setMessage(""); setKey(uuid()); refresh(); },
  });
  const d = detail.data;
  const proposalEvent = d?.events.filter(e => e.to === "proposed" && (e.field === "status" || e.field === "reschedule"))[0];
  const answer = useMutation({
    mutationFn: (accept: boolean) => api(`/api/agenda/my/${id}/proposal`, "POST", { version: String(proposalEvent?.id), accept }),
    onSuccess: refresh,
  });
  if (me.error) return <SessionError title="Réservation" error={me.error} retry={() => me.refetch()} />;
  if (!me.data && !me.isLoading) return <Shell><PageHead title="Réservation" back="/reservations" /><LoginPrompt reason="Connectez-vous pour consulter cette réservation." retour={`/reservations/${id}`} /></Shell>;
  if (detail.isLoading || me.isLoading) return <Shell><PageHead title="Réservation" back="/reservations" /><Skeleton height={240} /></Shell>;
  if (detail.error || !d) return <Shell><PageHead title="Réservation" back="/reservations" /><ErrorBox error={detail.error ?? new Error("Réservation introuvable.")} retry={() => detail.refetch()} /></Shell>;
  const info = statusInfo(d.status, d.current?.end);
  const proposal = d.proposalQuote && proposalEvent && (d.status === "proposed" || d.status === "confirmed") ? d.proposalQuote : null;
  const price = d.validatedPrice ?? d.snapshot?.price ?? null;
  const active = ["received", "review", "proposed", "payment", "confirmed"].includes(d.status) && !(d.current && Date.parse(d.current.end) < Date.now());
  return <Shell>
    <PageHead title={d.space?.name ?? d.snapshot?.title ?? "Réservation"} back="/reservations" />
    <div className="stack" style={{ maxWidth: 680 }}>
      <Notice tone={info.tone === "ok" ? "ok" : info.tone === "bad" ? "error" : info.tone === "wait" ? "warn" : "neutral"}><strong>{info.label}</strong> · {info.help}</Notice>
      <div className="summary"><dl>
        <div className="line"><dt>Référence</dt><dd>{d.reference}</dd></div>
        <div className="line"><dt>Créneau</dt><dd>{when(d.current)}</dd></div>
        <div className="line"><dt>Format</dt><dd>{formulaNames[String(d.form.formula)] ?? "—"} · {d.snapshot?.duration}</dd></div>
        {/* Ventilation HT / TVA / TTC du devis accepté (tarif horaire HT), seulement si le montant validé est ce TTC. */}
        {price && d.snapshot?.tax && (d.validatedPrice == null || d.validatedPrice === d.snapshot.price)
          ? amountLines(d.snapshot)!.map(line => <div className="line" key={line.key} data-testid={`reservation-${line.key}`}><dt>{line.label}</dt><dd>{line.value}</dd></div>)
          : <div className="line"><dt>Montant</dt><dd>{price ? `${euro(price)} TTC` : "À confirmer par l’équipe"}</dd></div>}
        {d.form.forfaitWish ? <div className="line"><dt>Règlement souhaité</dt><dd>Forfait d’heures</dd></div> : null}
        <div className="line"><dt>Adresse</dt><dd>21 Bis Rue de Faches, 59175 Vendeville</dd></div>
      </dl></div>
      {d.status === "payment" && <PayPanel threadId={d.threadId} />}
      {(d.status === "confirmed" || d.status === "completed") && <SettlementPanel threadId={d.threadId} />}
      {proposal && <section className="panel" style={{ padding: 18 }} aria-labelledby="prop">
        <h2 id="prop" className="h2" style={{ fontSize: "1.1rem" }}>{d.status === "confirmed" ? "Déplacement proposé par l’équipe" : "Créneau proposé par l’équipe"}</h2>
        <p>{proposal.dateSlots?.[0] ? when(proposal.dateSlots[0]) : ""}{proposal.price ? ` · ${euro(proposal.price)}` : ""}</p>
        {proposalEvent?.reason && <p className="muted">« {proposalEvent.reason} »</p>}
        <p className="small">Proposition valable jusqu’au {dayLong(dayOfIso(new Date(Date.parse(proposalEvent!.at) + 72 * 3600_000).toISOString()))} à {timeParis(new Date(Date.parse(proposalEvent!.at) + 72 * 3600_000).toISOString())}.
          {d.status === "confirmed" ? " Votre réservation actuelle reste valable tant que vous n’avez pas accepté." : ""}</p>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <button type="button" className="btn btn-primary btn-sm" disabled={answer.isPending} onClick={() => answer.mutate(true)}>Accepter ce créneau</button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={answer.isPending} onClick={() => answer.mutate(false)}>Refuser</button>
        </div>
        <ErrorBox error={answer.error} />
      </section>}
      <div className="row" style={{ flexWrap: "wrap" }}>
        {d.status === "confirmed" && d.current && Date.parse(d.current.end) >= Date.now() &&
          <a className="btn btn-ghost btn-sm" href={`${origin}/api/coworking/reservations/${d.threadId}/calendar.ics`} download><CalendarPlus size={18} aria-hidden /> Ajouter à mon agenda</a>}
        {d.space?.active && <Link href={`/espaces/${d.space.slug}`} className="btn btn-ghost btn-sm"><RotateCcw size={18} aria-hidden /> Réserver à nouveau</Link>}
      </div>
      <section aria-labelledby="echanges">
        <h2 id="echanges" className="h2" style={{ fontSize: "1.1rem", margin: "8px 0 10px" }}><MessageCircle size={20} aria-hidden style={{ verticalAlign: "-3px" }} /> Échanges avec l’équipe</h2>
        {thread.isLoading ? <Skeleton height={80} /> : thread.error ? <ErrorBox error={thread.error} retry={() => thread.refetch()} /> :
          <ul className="list">{(thread.data?.messages ?? []).map(m => <li key={m.id} className="panel" style={{ padding: 12, background: m.author === "client" ? "var(--surface)" : "var(--surface-2)" }}>
            <div className="small muted">{m.author === "client" ? "Vous" : m.authorName ?? "L’équipe"} · {dayLong(dayOfIso(m.createdAt))} {timeParis(m.createdAt)}</div>
            <p style={{ margin: "4px 0 0", whiteSpace: "pre-line" }}>{m.body}</p></li>)}</ul>}
        {active && <form className="stack" style={{ marginTop: 14 }} onSubmit={e => { e.preventDefault(); if (message.trim()) reply.mutate(message.trim()); }}>
          <div className="field"><label htmlFor="msg">Écrire à l’équipe</label>
            <textarea id="msg" className="input" value={message} maxLength={4000} onChange={e => setMessage(e.target.value)} placeholder="Question, demande de modification ou d’annulation…" /></div>
          <p className="help">Modification ou annulation : écrivez-le ici. {d.status === "confirmed" ? "Votre réservation reste confirmée tant que l’équipe n’a pas validé le changement." : ""} Les conditions d’annulation sont précisées par l’équipe.</p>
          <ErrorBox error={reply.error} />
          <button type="submit" className="btn btn-primary btn-sm" disabled={!message.trim() || reply.isPending}>Envoyer</button>
        </form>}
      </section>
    </div>
  </Shell>;
}
