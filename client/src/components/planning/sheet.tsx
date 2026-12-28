import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { amountLines } from "@shared/vat";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, X } from "lucide-react";
import { formulas, parisLocal, rentalStates, trainingStates, fundingStates, type PublicSession } from "@shared/agenda";
import { supportApi, supportDate, supportError } from "@/lib/support-api";
import { usePaymentConfig } from "@/components/payment";
import { Conversation, type Thread } from "@/components/support/conversation";
import { MailRow } from "@/components/support/team-inbox";
import {
  T, addDays, conversationLabels, dayLabel, entryLabels, hhmm, kindLabels, longDay, newKey, paris,
  type Entry, type Fiche, type FicheEvent, type Permissions,
  roomShort,
} from "./api";
import { SettlementCard } from "./settlement";
import { retroActions, retroMotives, retroNotice, retroSettlementModes, type RetroAction, type RetroMotive, type RetroSettlementMode } from "@shared/retro";

const manualMethodLabels = { especes: "Espèces", carte: "Carte bancaire sur place", cheque: "Chèque", virement: "Virement", autre: "Autre" } as const;

export type SheetTarget = { type: "thread"; id: string } | { type: "entry"; entry: Entry };
const demandeLabels: Record<string, string> = { ...trainingStates, ...rentalStates };
const teamBase = "/api/team/support/threads";
const euro = (v: string | null | undefined) => v == null ? "—" : Number(v).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const slotText = (s: { start: string; end: string }) => `${longDay(parisLocal(s.start).slice(0, 10))}, ${hhmm(s.start)}–${hhmm(s.end)}`;
const minutesText = (m: number) => `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, "0")}` : ""}`;
const channelLabels = { phone: "Téléphone", email: "E-mail", onsite: "Sur place", other: "Autre" } as const;

function useInvalidate() {
  const cache = useQueryClient();
  return () => cache.invalidateQueries({ predicate: q => /\/api\/team\/(planning|agenda|support)|support-team/.test(String(q.queryKey[0])) });
}

/** Une clé par panneau d'action : double clic et nouvelle tentative réutilisent la même décision. */
function useDecision<T>(run: (key: string) => Promise<T>, done: (result: T) => void) {
  const key = useRef(newKey());
  const mutation = useMutation({ mutationFn: () => run(key.current), onSuccess: result => { done(result); key.current = newKey(); } });
  return { ...mutation, submit: () => { if (!mutation.isPending) mutation.mutate(); } };
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return <label htmlFor={id} className="pl-field"><span>{label}</span>{children}</label>;
}
function Err({ error }: { error: unknown }) {
  if (!error) return null;
  return <p role="alert" className="pl-alert">{supportError(error)}</p>;
}

function Chips({ fiche }: { fiche: Fiche }) {
  const d = fiche.dossier;
  return <p className="mt-1 flex flex-wrap gap-1">
    {d && <span className="pl-chip" data-tone={["confirmed"].includes(d.status) ? "ok" : ["received", "review"].includes(d.status) ? "warn" : undefined}>Demande : {demandeLabels[d.status] ?? d.status}</span>}
    <span className="pl-chip">Conversation : {conversationLabels[fiche.thread.status] ?? fiche.thread.status}</span>
    <span className="pl-chip">{kindLabels[d?.kind ?? "question"]}</span>
    {d?.proposal && d.status === "confirmed" && <span className="pl-chip" data-tone="warn">Déplacement proposé</span>}
    {fiche.alerts.length > 0 && <span className="pl-chip" data-tone="err"><AlertTriangle aria-hidden className="h-3 w-3" />Alerte</span>}
  </p>;
}

// D1 · Dimanche sur rendez-vous : accord daté, canal et plage convenue (couvrant le créneau et ses marges).
type AppointmentValue = { date: string; channel: string; note: string; start: string; end: string };
const blankAppointment = (): AppointmentValue => ({ date: parisLocal(new Date()).slice(0, 10), channel: "phone", note: "", start: "", end: "" });
const appointmentReady = (a: AppointmentValue) => a.note.trim().length >= 4 && /^\d\d:\d\d$/.test(a.start) && /^\d\d:\d\d$/.test(a.end) && a.start < a.end;
function AppointmentFields({ id, value, change }: { id: string; value: AppointmentValue; change: (v: AppointmentValue) => void }) {
  return <fieldset className="space-y-2 rounded-lg border p-2" data-testid="appointment-fields">
    <legend className="text-sm font-medium">Dimanche sur rendez-vous : accord du client</legend>
    <p className="text-xs text-[color:var(--pl-muted)]">La plage convenue doit couvrir le créneau client et ses marges (15 min avant, 15 min après) ; le reste de la journée reste fermé.</p>
    <div className="grid gap-2 sm:grid-cols-2">
      <Field id={`${id}-date`} label="Accord du client le"><input id={`${id}-date`} type="date" value={value.date} onChange={e => change({ ...value, date: e.target.value })} /></Field>
      <Field id={`${id}-channel`} label="Par"><select id={`${id}-channel`} value={value.channel} onChange={e => change({ ...value, channel: e.target.value })}>
        {Object.entries(channelLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field id={`${id}-start`} label="Plage convenue : de"><input id={`${id}-start`} type="time" step={900} value={value.start} onChange={e => change({ ...value, start: e.target.value })} /></Field>
      <Field id={`${id}-end`} label="à"><input id={`${id}-end`} type="time" step={900} value={value.end} onChange={e => change({ ...value, end: e.target.value })} /></Field>
    </div>
    <Field id={`${id}-note`} label="Précision (qui, comment) *"><input id={`${id}-note`} value={value.note} onChange={e => change({ ...value, note: e.target.value })} maxLength={300} /></Field>
  </fieldset>;
}

// ——— Panneaux d'action ———

function Confirm({ fiche, done }: { fiche: Fiche; done: (m: string) => void }) {
  const d = fiche.dossier!;
  const p = fiche.permissions;
  const [price, setPrice] = useState("");
  const [priceReason, setPriceReason] = useState("");
  const [scheduleReason, setScheduleReason] = useState("");
  const [appointment, setAppointment] = useState(blankAppointment);
  // Pack choisi par le client à la demande : présélectionné s'il est encore utilisable (le serveur revérifie tout au débit).
  const wished = typeof d.form?.forfaitPack === "number" ? String(d.form.forfaitPack) : "";
  const [forfait, setForfait] = useState(() => wished && d.forfait?.options.some(o => String(o.bookingId) === wished && o.availableMinutes > 0) ? wished : "");
  const [agreement, setAgreement] = useState({ date: parisLocal(new Date()).slice(0, 10), channel: "phone", note: "" });
  const withPrice = p.priceException && price !== "";
  const rules = d.kind === "rental" ? d.rules : null;
  const derogation = Boolean(rules?.derogation && p.manualPrice && rules && ["incomplete", "outside"].includes(rules.state));
  const blocked = Boolean(rules && ["incomplete", "outside", "lead", "step", "past"].includes(rules.state) && !derogation);
  const action = useDecision(key => supportApi(`/api/team/agenda/dossiers/${fiche.thread.id}`, "PATCH", {
    status: "confirmed", key, version: d.version,
    ...(price && { price, priceReason }), ...(derogation && scheduleReason && { scheduleReason }), ...(rules?.state === "appointment" && { appointment }), ...(withPrice && !forfait && { agreement }), ...(forfait && { forfait: Number(forfait) }),
  }), () => done("Réservation confirmée : elle apparaît dans le planning."));
  const payments = usePaymentConfig();
  const payable = d.kind === "rental" && Boolean(payments.data?.enabled) && ["received", "review"].includes(d.status) && !forfait && !price && d.snapshot.price != null && !d.form?.retro;
  const hold = useDecision(key => supportApi(`/api/team/agenda/dossiers/${fiche.thread.id}`, "PATCH", {
    status: "payment", key, version: d.version, ...(rules?.state === "appointment" && { appointment }),
  }), () => done("Demande acceptée sous réserve du paiement : le créneau est en option, le client peut payer en ligne."));
  return <form className="space-y-2" onSubmit={e => { e.preventDefault(); action.submit(); }}>
    {d.kind === "rental" && d.current && <p className="text-sm">Créneau : <strong>{slotText(d.current)}</strong> · {fiche.thread.spaceName}</p>}
    {rules?.state === "incomplete" && <p className="pl-alert" data-testid="rules-blocked">Règles de l’espace à compléter ({rules.gaps.join(", ")}) : confirmation impossible. Un motif ne remplace pas ces règles ; {fiche.permissions.rules ? "renseignez-les dans « Règles des espaces »" : "le responsable planning doit d’abord les renseigner"}.</p>}
    {rules?.state === "outside" && <p className="pl-alert" data-testid="rules-blocked">Créneau hors des plages d’ouverture : proposez un autre créneau au client.</p>}
    {rules?.state === "lead" && <p className="pl-alert" data-testid="rules-blocked">Délai minimum de réservation non respecté : proposez un autre créneau.</p>}
    {rules?.state === "past" && (d.retro?.allowed
      ? <p className="pl-note" data-testid="rules-retro">{retroNotice} Utilisez « Régulariser » dans la barre d’actions.</p>
      : <p className="pl-alert" data-testid="rules-blocked">{d.form?.retro ? "Saisie rétroactive au-delà de la limite autorisée." : "Créneau passé : proposez un autre créneau."}{d.retro?.reason ? ` ${d.retro.reason}` : ""}</p>)}
    {d.form?.retro && <p className="pl-chip" data-testid="retro-notice">Saisie rétroactive (suivi) : aucun e-mail au client.</p>}
    {rules?.state === "step" && <p className="pl-alert" data-testid="rules-blocked">Heure de début non alignée (pas de 15 minutes) : proposez un autre créneau.</p>}
    {rules?.state === "appointment" && <AppointmentFields id="c-appointment" value={appointment} change={setAppointment} />}
    {d.forfait && d.forfait.options.length > 0 && !blocked && <Field id="c-forfait" label="Régler avec un forfait du client (débit à la confirmation)">
      <select id="c-forfait" value={forfait} onChange={e => setForfait(e.target.value)}>
        <option value="">Non : tarif de la demande</option>
        {d.forfait.options.map(o => <option key={o.bookingId} value={o.bookingId} disabled={o.availableMinutes <= 0 || Boolean(o.spaceLocked && o.spaceId !== d.spaceId)}>
          {o.spaceId != null && o.spaceId !== d.spaceId ? (o.spaceLocked ? "(acheté pour un autre espace) " : "(autre espace) ") : ""}{String(o.bookingId) === wished ? "★ choisi par le client · " : ""}
          {o.type.replace("forfait_", "Forfait ").replace("h", " h")} · {minutesText(o.availableMinutes)} disponibles{o.validity.status === "valid" && o.validity.validUntil ? ` · valable jusqu’au ${o.validity.validUntil.split("-").reverse().join("/")}` : o.validity.status === "expired" ? " · expiré" : ""}</option>)}
      </select></Field>}
    {p.amounts && <p className="text-sm">Montant de la demande : <strong>{euro(d.snapshot.price)}</strong>{d.snapshot.price == null && " (tarif à confirmer)"}{d.snapshot.price != null && " TTC"}
      {d.snapshot.tax && <span className="block text-xs" data-testid="sheet-tax">{amountLines(d.snapshot)!.filter(l => l.key !== "ttc").map(l => `${l.label} ${l.value}`).join(" · ")}</span>}</p>}
    {p.manualPrice && d.kind === "rental" && !blocked && !forfait && <>
      {derogation && <Field id="c-schedule" label="Dérogation aux règles (activée par la direction) : motif interne *"><input id="c-schedule" value={scheduleReason} onChange={e => setScheduleReason(e.target.value)} maxLength={400} /></Field>}
      {p.priceException && <fieldset className="space-y-2 rounded-lg border p-2"><legend className="text-sm font-medium">Montant différent avec accord du client (D3)</legend>
        <Field id="c-price" label="Montant validé TTC (EUR)"><input id="c-price" inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} maxLength={11} /></Field>
        {price && <>
          <Field id="c-price-reason" label="Motif du montant (interne)"><input id="c-price-reason" value={priceReason} onChange={e => setPriceReason(e.target.value)} maxLength={400} /></Field>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field id="c-agree-date" label="Accord du client le"><input id="c-agree-date" type="date" value={agreement.date} onChange={e => setAgreement({ ...agreement, date: e.target.value })} /></Field>
            <Field id="c-agree-channel" label="Par"><select id="c-agree-channel" value={agreement.channel} onChange={e => setAgreement({ ...agreement, channel: e.target.value })}>
              {Object.entries(channelLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          </div>
          <Field id="c-agree-note" label="Précision (qui, quoi)"><input id="c-agree-note" value={agreement.note} onChange={e => setAgreement({ ...agreement, note: e.target.value })} maxLength={300} required /></Field>
        </>}
      </fieldset>}
    </>}
    <Err error={action.error} />
    <button type="submit" className="pl-btn pl-btn-primary" disabled={action.isPending || blocked || (rules?.state === "appointment" && !appointmentReady(appointment))}>{action.isPending ? "Confirmation…" : "Confirmer la réservation"}</button>
    {payable && <>
      <p className="pl-note" data-testid="payment-accept-help">Ou acceptez sous réserve du paiement en ligne : le créneau est bloqué (option), le client paie depuis son compte et la réservation est confirmée automatiquement à réception du paiement.{payments.data?.test ? " Mode test : aucun paiement réel." : ""}</p>
      <Err error={hold.error} />
      <button type="button" className="pl-btn" data-testid="button-accept-payment" disabled={hold.isPending || blocked || (rules?.state === "appointment" && !appointmentReady(appointment))} onClick={hold.submit}>{hold.isPending ? "Enregistrement…" : "Accepter sous réserve du paiement en ligne"}</button>
    </>}
  </form>;
}

function Propose({ fiche, done }: { fiche: Fiche; done: (m: string) => void }) {
  const d = fiche.dossier!;
  const p = fiche.permissions;
  const [slot, setSlot] = useState({ start: d.current ? parisLocal(d.current.start) : "", end: d.current ? parisLocal(d.current.end) : "" });
  const [message, setMessage] = useState("Nous vous proposons le créneau ci-dessous. Merci de l’accepter depuis votre espace client.");
  const [internal, setInternal] = useState("");
  const [price, setPrice] = useState("");
  const [priceReason, setPriceReason] = useState("");
  const [appointment, setAppointment] = useState(blankAppointment);
  const [payOnline, setPayOnline] = useState(false);
  const payments = usePaymentConfig();
  const sunday = slot.start ? new Date(`${slot.start.slice(0, 10)}T12:00:00Z`).getUTCDay() === 0 : false;
  const action = useDecision(key => supportApi(`/api/team/agenda/dossiers/${fiche.thread.id}`, "PATCH", {
    status: "proposed", key, version: d.version, proposal: slot, reason: message, ...(internal && { internalReason: internal }),
    ...(price && { price, priceReason }), ...(sunday && { appointment }), ...(payOnline && { payOnline: true }),
  }), (r: { unchanged?: boolean }) => done(r?.unchanged ? "Proposition identique déjà envoyée : aucun nouvel envoi." : "Proposition envoyée : elle apparaît en pointillés et ne bloque pas la salle."));
  return <form className="space-y-2" onSubmit={e => { e.preventDefault(); action.submit(); }}>
    <p className="pl-note">Une proposition ne bloque pas la salle. Si le créneau est pris avant l’acceptation, le dossier repasse « En étude » et une alerte apparaît.</p>
    <div className="grid gap-2 sm:grid-cols-2">
      <Field id="p-start" label="Début (heure de Paris)"><input id="p-start" type="datetime-local" required value={slot.start} onChange={e => setSlot({ ...slot, start: e.target.value })} /></Field>
      <Field id="p-end" label="Fin"><input id="p-end" type="datetime-local" required value={slot.end} onChange={e => setSlot({ ...slot, end: e.target.value })} /></Field>
    </div>
    {sunday && <AppointmentFields id="p-appointment" value={appointment} change={setAppointment} />}
    {p.manualPrice && <div className="grid gap-2 sm:grid-cols-2">
      <Field id="p-price" label="Montant TTC (EUR), s’il diffère ou manque"><input id="p-price" value={price} onChange={e => setPrice(e.target.value)} maxLength={11} /></Field>
      <Field id="p-price-reason" label="Motif du montant (interne)"><input id="p-price-reason" value={priceReason} onChange={e => setPriceReason(e.target.value)} maxLength={400} /></Field>
    </div>}
    {d.kind === "rental" && payments.data?.enabled && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={payOnline} onChange={e => setPayOnline(e.target.checked)} /> À régler en ligne : à l’acceptation, option sur le créneau et paiement pour confirmer</label>}
    <Field id="p-message" label="Message au client *"><textarea id="p-message" rows={3} required value={message} onChange={e => setMessage(e.target.value)} maxLength={700} /></Field>
    <Field id="p-internal" label="Motif interne (jamais montré au client)"><input id="p-internal" value={internal} onChange={e => setInternal(e.target.value)} maxLength={700} /></Field>
    <Err error={action.error} />
    <button type="submit" className="pl-btn pl-btn-primary" disabled={action.isPending}>Envoyer la proposition</button>
  </form>;
}

function Close({ fiche, done, mode }: { fiche: Fiche; done: (m: string) => void; mode: "cancelled" | "refused" }) {
  const d = fiche.dossier!;
  const cancel = mode === "cancelled";
  const slot = d.current;
  const [internal, setInternal] = useState("");
  const [message, setMessage] = useState(cancel && slot
    ? `Nous devons annuler votre réservation du ${longDay(parisLocal(slot.start).slice(0, 10))} (${hhmm(slot.start)}–${hhmm(slot.end)}). Toutes nos excuses ; nous revenons vers vous pour une solution.`
    : "Nous ne pouvons pas donner suite à votre demande. Nous restons à votre disposition.");
  const action = useDecision(key => supportApi(`/api/team/agenda/dossiers/${fiche.thread.id}`, "PATCH", {
    status: mode, key, version: d.version, reason: message, internalReason: internal,
  }), () => done(cancel ? "Réservation annulée : la salle est libérée et la trace enregistrée." : "Demande refusée et tracée."));
  return <form className="space-y-2" onSubmit={e => { e.preventDefault(); action.submit(); }}>
    {cancel && slot && d.kind === "rental" && <p className="pl-note">La salle <strong>{fiche.thread.spaceName}</strong> sera libérée le {slotText(slot)} (marges comprises).
      Aucun remboursement automatique : le paiement en ligne est désactivé.</p>}
    {cancel && d.kind === "training" && <p className="pl-note">Une place sera libérée dans la session ; la salle reste occupée par la session.</p>}
    <Field id="x-internal" label="Motif interne * (jamais montré au client)"><input id="x-internal" required minLength={4} value={internal} onChange={e => setInternal(e.target.value)} maxLength={700} /></Field>
    <Field id="x-message" label="Message au client *"><textarea id="x-message" rows={4} required minLength={4} value={message} onChange={e => setMessage(e.target.value)} maxLength={700} /></Field>
    <Err error={action.error} />
    <button type="submit" className="pl-btn pl-btn-danger" disabled={action.isPending}>{action.isPending ? "Enregistrement…" : cancel ? "Valider l’annulation" : "Valider le refus"}</button>
  </form>;
}

type Preview = {
  version: string; old: { spaceId: number; slot: { start: string; end: string }; minutes: number }; next: { spaceId: number; room: string; slot: { start: string; end: string }; minutes: number };
  availability: "checked" | "unknown" | "outside" | "conflict" | "appointment"; capacity: number | null; guests: number; gaps?: string[];
  price: { current?: string | null; next?: string | null; changed?: boolean; text?: string | null; hidden?: boolean };
  conflicts: { label: string; explanation: string }[]; blocker: string | null; rulesMissing: boolean;
  suggestions: { spaceId: number; room: string; start: string; end: string; why: string }[];
};
const quarter = Array.from({ length: 4 * 15 }, (_, i) => `${String(7 + Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`);

function Move({ fiche, done, rooms }: { fiche: Fiche; done: (m: string) => void; rooms: { id: number; name: string }[] }) {
  const d = fiche.dossier!;
  const p = fiche.permissions;
  const cur = d.current!;
  const minutesNow = (Date.parse(cur.end) - Date.parse(cur.start)) / 60_000;
  const [space, setSpace] = useState(String(d.spaceId));
  const [day, setDay] = useState(parisLocal(cur.start).slice(0, 10));
  const [start, setStart] = useState(parisLocal(cur.start).slice(11));
  const [duration, setDuration] = useState(String(minutesNow));
  const [agree, setAgree] = useState(false);
  const [agreement, setAgreement] = useState({ date: parisLocal(new Date()).slice(0, 10), channel: "phone", note: "" });
  const [message, setMessage] = useState("Votre réservation est déplacée au créneau indiqué. Merci de votre compréhension.");
  const [internal, setInternal] = useState("");
  const [appointment, setAppointment] = useState(blankAppointment);
  const end = useMemo(() => {
    const [h, m] = start.split(":").map(Number);
    const total = h * 60 + m + Number(duration || 0);
    return total >= 24 * 60 ? null : `${day}T${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
  }, [day, start, duration]);
  const body = end ? { spaceId: Number(space), slot: { start: `${day}T${start}`, end } } : null;
  const preview = useQuery<Preview>({ queryKey: [`${T}/move-preview`, fiche.thread.id, body], enabled: Boolean(body), staleTime: 0, retry: false,
    queryFn: () => supportApi(`${T}/dossiers/${fiche.thread.id}/move/preview`, "POST", body) });
  const run = (mode: "now" | "propose") => (key: string) => supportApi(`${T}/dossiers/${fiche.thread.id}/move`, "POST", {
    ...body, mode, key, version: d.version, clientMessage: mode === "propose" ? message.replace("est déplacée au", "pourrait être déplacée au") : message,
    ...(internal && { internalReason: internal }), ...(mode === "now" && { agreement }), ...(pv?.availability === "appointment" && { appointment }) });
  const now = useDecision(run("now"), () => done("Déplacement effectué : l’ancien créneau est libéré, le nouveau est réservé."));
  const propose = useDecision(run("propose"), () => done("Déplacement proposé : la réservation actuelle reste réservée, le nouveau créneau apparaît en pointillés."));
  const pv = preview.data;
  const err = now.error || propose.error;
  const errData = (() => { try { const e = err as Error; return e ? JSON.parse(e.message.slice(e.message.indexOf(": ") + 2)) : null; } catch { return null; } })();
  const suggestions = errData?.suggestions ?? pv?.suggestions ?? [];
  const apply = (s: { spaceId: number; start: string; end: string }) => {
    setSpace(String(s.spaceId)); setDay(parisLocal(s.start).slice(0, 10)); setStart(parisLocal(s.start).slice(11));
    setDuration(String((Date.parse(s.end) - Date.parse(s.start)) / 60_000)); now.reset(); propose.reset();
  };
  return <div className="space-y-3">
    <div className="pl-compare">
      <div><strong>Créneau actuel</strong><br />{fiche.thread.spaceName}<br />{slotText(cur)}<br />{minutesNow} min</div>
      <div><strong>Nouveau créneau</strong><br />{roomShort(rooms.find(r => String(r.id) === space)?.name ?? "")}<br />{end ? `${dayLabel(day)}, ${start}–${end.slice(11)}` : "Durée invalide"}<br />{duration} min</div>
    </div>
    <div className="grid gap-2 sm:grid-cols-2">
      <Field id="m-space" label="Espace"><select id="m-space" value={space} onChange={e => setSpace(e.target.value)}>{rooms.map(r => <option key={r.id} value={r.id}>{roomShort(r.name)}</option>)}</select></Field>
      <Field id="m-day" label="Jour"><input id="m-day" type="date" value={day} min={parisLocal(new Date()).slice(0, 10)} onChange={e => e.target.value && setDay(e.target.value)} /></Field>
      <Field id="m-start" label="Heure de début (pas de 15 min)"><select id="m-start" value={start} onChange={e => setStart(e.target.value)}>{quarter.map(q => <option key={q} value={q}>{q}</option>)}</select></Field>
      <Field id="m-duration" label="Durée (min)"><select id="m-duration" value={duration} onChange={e => setDuration(e.target.value)}>
        {Array.from(new Set([minutesNow, 60, 90, 120, 150, 180, 240, 300, 360, 480])).sort((a, b) => a - b).map(m => <option key={m} value={m}>{m} min{m === minutesNow ? " (actuelle)" : ""}</option>)}</select></Field>
    </div>
    <div aria-live="polite" className="space-y-2">
      {preview.isFetching && <p className="text-sm" role="status">Vérification de la disponibilité…</p>}
      {pv && pv.availability === "checked" && <p className="pl-success">Disponible · capacité validée {pv.capacity} personne(s), {pv.guests} prévue(s).</p>}
      {pv && pv.rulesMissing && <p className="pl-alert" data-testid="rules-blocked">Règles de cet espace à compléter{pv.gaps?.length ? ` (${pv.gaps.join(", ")})` : ""} : déplacement impossible vers cet espace tant qu’elles ne sont pas renseignées. Un motif ne les remplace pas.</p>}
      {pv && pv.availability === "appointment" && !pv.rulesMissing && <>
        <p className="pl-note">Jour sur rendez-vous : jamais réservé automatiquement. Indiquez l’accord du client et la plage convenue.</p>
        <AppointmentFields id="m-appointment" value={appointment} change={setAppointment} />
      </>}
      {pv && pv.availability === "outside" && <p className="pl-note">Hors des plages d’ouverture validées.</p>}
      {pv?.conflicts.map(c => <p key={c.explanation} className="pl-alert"><AlertTriangle aria-hidden className="mr-1 inline h-4 w-4" />{c.explanation} Le créneau actuel reste intact.</p>)}
      {pv?.blocker && !pv.conflicts.length && <p className="pl-alert">{pv.blocker}</p>}
      {pv && !pv.price.hidden && pv.price.text && <p className="text-sm">Incidence tarifaire : {pv.price.text}</p>}
      {suggestions.length > 0 && <div><p className="text-sm font-medium">Plages libres proches :</p>
        <ul className="mt-1 flex flex-wrap gap-2">{suggestions.map((s: Preview["suggestions"][number]) => <li key={s.spaceId + s.start}>
          <button type="button" className="pl-btn" onClick={() => apply(s)}>{s.room} · {dayLabel(parisLocal(s.start).slice(0, 10))} {hhmm(s.start)}–{hhmm(s.end)}<span className="sr-only"> ({s.why})</span></button>
        </li>)}</ul></div>}
      {pv && pv.conflicts.length > 0 && suggestions.length === 0 && <p className="text-sm">Aucune plage libre trouvée automatiquement{pv.rulesMissing ? " (horaires non renseignés)" : ""}.</p>}
    </div>
    <Field id="m-message" label="Message au client *"><textarea id="m-message" rows={3} value={message} onChange={e => setMessage(e.target.value)} maxLength={700} /></Field>
    <Field id="m-internal" label="Motif interne (jamais montré au client)"><input id="m-internal" value={internal} onChange={e => setInternal(e.target.value)} maxLength={700} /></Field>
    {p.moveNow ? <fieldset className="space-y-2 rounded-lg border p-2">
      <legend className="text-sm font-medium">Déplacer maintenant</legend>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} /> Accord du client obtenu (obligatoire)</label>
      {agree && <div className="grid gap-2 sm:grid-cols-3">
        <Field id="m-agree-date" label="Le"><input id="m-agree-date" type="date" value={agreement.date} onChange={e => setAgreement({ ...agreement, date: e.target.value })} /></Field>
        <Field id="m-agree-channel" label="Par"><select id="m-agree-channel" value={agreement.channel} onChange={e => setAgreement({ ...agreement, channel: e.target.value })}>
          {Object.entries(channelLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field id="m-agree-note" label="Précision"><input id="m-agree-note" value={agreement.note} onChange={e => setAgreement({ ...agreement, note: e.target.value })} maxLength={300} placeholder="ex. appel de 10 h" /></Field>
      </div>}
      <button type="button" className="pl-btn pl-btn-primary" disabled={!agree || agreement.note.trim().length < 4 || !body || now.isPending} onClick={now.submit}>Déplacer maintenant</button>
    </fieldset> : <p className="pl-note">« Déplacer maintenant » est réservé au responsable planning et à la direction. Vous pouvez proposer le déplacement au client.</p>}
    <button type="button" className="pl-btn" disabled={!body || propose.isPending} onClick={propose.submit}>Proposer ce déplacement</button>
    {err && <p role="alert" className="pl-alert">{supportError(err)}{errData?.kept ? " La réservation actuelle est conservée." : ""}</p>}
  </div>;
}

function Convert({ fiche, done, rooms }: { fiche: Fiche; done: (m: string) => void; rooms: { id: number; name: string }[] }) {
  const [space, setSpace] = useState(String(rooms[0]?.id ?? ""));
  const [slot, setSlot] = useState({ start: "", end: "" });
  const [formula, setFormula] = useState("hour");
  const [guests, setGuests] = useState("1");
  const [use, setUse] = useState("");
  const action = useDecision(key => supportApi(`${T}/threads/${fiche.thread.id}/convert`, "POST", { key, spaceId: Number(space), slot, formula, guests: Number(guests), use }),
    () => done("Question convertie en demande de location sur le même fil (même référence, conversation conservée)."));
  return <form className="space-y-2" onSubmit={e => { e.preventDefault(); action.submit(); }}>
    <p className="text-sm">La demande reste « Reçue » et n’occupe aucune salle tant qu’elle n’est pas confirmée.</p>
    <div className="grid gap-2 sm:grid-cols-2">
      <Field id="v-space" label="Espace"><select id="v-space" value={space} onChange={e => setSpace(e.target.value)}>{rooms.map(r => <option key={r.id} value={r.id}>{roomShort(r.name)}</option>)}</select></Field>
      <Field id="v-formula" label="Formule"><select id="v-formula" value={formula} onChange={e => setFormula(e.target.value)}>{Object.entries(formulas).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field id="v-start" label="Début souhaité"><input id="v-start" type="datetime-local" required value={slot.start} onChange={e => setSlot({ ...slot, start: e.target.value })} /></Field>
      <Field id="v-end" label="Fin"><input id="v-end" type="datetime-local" required value={slot.end} onChange={e => setSlot({ ...slot, end: e.target.value })} /></Field>
      <Field id="v-guests" label="Personnes"><input id="v-guests" type="number" min={1} max={200} value={guests} onChange={e => setGuests(e.target.value)} /></Field>
      <Field id="v-use" label="Usage *"><input id="v-use" required minLength={3} value={use} onChange={e => setUse(e.target.value)} maxLength={240} /></Field>
    </div>
    <Err error={action.error} />
    <button type="submit" className="pl-btn pl-btn-primary" disabled={action.isPending}>Convertir en demande de location</button>
  </form>;
}

function Attach({ fiche, done }: { fiche: Fiche; done: (m: string) => void }) {
  const d = fiche.dossier!;
  const sessions = useQuery<PublicSession[]>({ queryKey: [`/api/agenda/training/${d.trainingId}`], enabled: Boolean(d.trainingId) });
  const [session, setSession] = useState("");
  const action = useDecision(key => supportApi(`${T}/dossiers/${fiche.thread.id}/attach`, "POST", { key, sessionId: session, version: d.version }),
    () => done("Demande rattachée à la session : elle devient une inscription sur le même fil."));
  const open = (sessions.data ?? []).filter(s => s.availability === "open" || s.availability === "waitlist");
  return <form className="space-y-2" onSubmit={e => { e.preventDefault(); action.submit(); }}>
    {open.length === 0 ? <p className="text-sm">Aucune session publiée pour cette formation. Publiez d’abord une session (Formations).</p> :
      <Field id="a-session" label="Session publiée"><select id="a-session" required value={session} onChange={e => setSession(e.target.value)}>
        <option value="">Choisir</option>{open.map(s => <option key={s.id} value={s.id}>{s.title} · {slotText(s.slots[0])}{s.availability === "waitlist" ? " · liste d’attente" : ` · ${s.seats} place(s)`}</option>)}</select></Field>}
    <Err error={action.error} />
    <button type="submit" className="pl-btn pl-btn-primary" disabled={!session || action.isPending}>Rattacher à cette session</button>
  </form>;
}

function Withdraw({ fiche, done }: { fiche: Fiche; done: (m: string) => void }) {
  const action = useDecision(key => supportApi(`${T}/dossiers/${fiche.thread.id}/move/withdraw`, "POST", { key, clientMessage: "La proposition de déplacement est retirée : votre réservation actuelle est maintenue." }),
    () => done("Proposition de déplacement retirée ; la réservation actuelle est inchangée."));
  return <><button type="button" className="pl-btn" disabled={action.isPending} onClick={action.submit}>Retirer la proposition de déplacement</button><Err error={action.error} /></>;
}

// ——— Onglets ———

function Summary({ fiche }: { fiche: Fiche }) {
  const d = fiche.dossier;
  const t = fiche.thread;
  const p = fiche.permissions;
  return <div className="space-y-3 text-sm">
    {fiche.alerts.map(a => <p key={a.id} className="pl-alert">{a.message}</p>)}
    <dl className="grid grid-cols-[8rem_minmax(0,1fr)] gap-x-2 gap-y-1">
      <dt className="text-[color:var(--pl-muted)]">Référence</dt><dd className="break-all">{t.reference}</dd>
      <dt className="text-[color:var(--pl-muted)]">Client</dt><dd className="break-words">{t.name}<br />{t.email}{t.phone && <><br />{t.phone}</>}{!t.clientLinked && <><br /><span className="text-[color:var(--pl-muted)]">Pas encore rattaché à un compte client</span></>}</dd>
      <dt className="text-[color:var(--pl-muted)]">Responsable</dt><dd>{t.assignee ?? "Non attribuée"}</dd>
      {d?.snapshot && <><dt className="text-[color:var(--pl-muted)]">Objet</dt><dd>{d.kind === "rental" ? roomShort(d.snapshot.title) : d.snapshot.title}{d.snapshot.variant ? ` · ${d.snapshot.variant}` : ""}</dd></>}
      {d?.current && <><dt className="text-[color:var(--pl-muted)]">Créneau</dt><dd>{slotText(d.current)} · {t.spaceName}</dd></>}
      {d?.proposal && <><dt className="text-[color:var(--pl-muted)]">{d.status === "confirmed" ? "Déplacement proposé" : "Créneau proposé"}</dt><dd>{slotText(d.proposal)} · ne bloque pas</dd></>}
      {d?.proposal && d.proposalDeadlines && <><dt className="text-[color:var(--pl-muted)]">Validité (D4)</dt><dd data-testid="proposal-deadline">Rappel le {supportDate(d.proposalDeadlines.remindAt)} · expire le {supportDate(d.proposalDeadlines.expiresAt)}</dd></>}
      {d?.session && <><dt className="text-[color:var(--pl-muted)]">Session</dt><dd>{d.session.title} · {d.session.slots.map(s => slotText(s)).join(" ; ")}</dd></>}
      {d?.kind === "rental" && <><dt className="text-[color:var(--pl-muted)]">Usage</dt><dd>{String(d.form.use ?? "—")} · {String(d.form.guests ?? "?")} personne(s) au total{typeof d.form.seats === "number" ? ` · ${d.form.seats} poste(s)` : d.snapshot?.wholeRoom ? " · salle entière" : ""}</dd></>}
      {d?.form?.channel === "app" && <><dt className="text-[color:var(--pl-muted)]">Provenance</dt><dd data-testid="app-origin">Application coworking (compte client connecté){d.form.forfaitWish ? " · souhaite régler avec son forfait (aucun débit avant confirmation)" : ""}</dd></>}
      {d && (d.forfait?.use?.status === "active" ? <><dt className="text-[color:var(--pl-muted)]">Montant</dt><dd>Aucun : réglée par forfait</dd></> : p.amounts ? <><dt className="text-[color:var(--pl-muted)]">Montant</dt><dd>{d.validatedPrice != null ? `${euro(d.validatedPrice)} validé${d.snapshot.price != null && d.snapshot.price !== d.validatedPrice ? ` · catalogue ${euro(d.snapshot.price)}` : ""}` : d.snapshot.price != null ? `${euro(d.snapshot.price)} (demande)` : "Tarif à confirmer"}</dd></>
        : <><dt className="text-[color:var(--pl-muted)]">Montant</dt><dd>{d.validatedPrice !== undefined && d.status === "confirmed" ? "Tarif validé" : "Visible par le responsable planning"}</dd></>)}
      {d?.forfait?.use && <><dt className="text-[color:var(--pl-muted)]">Forfait</dt><dd data-testid="forfait-use">{d.forfait.use.status === "active" ? `Réglée par forfait · ${minutesText(d.forfait.use.minutes)} débitées` : `Forfait : ${minutesText(d.forfait.use.minutes)} rendues au solde`}{d.forfait.use.balance ? ` · solde ${minutesText(d.forfait.use.balance.remainingMinutes)}` : ""}</dd></>}
      {d?.funding && <><dt className="text-[color:var(--pl-muted)]">Financement</dt><dd>{fundingStates[d.fundingStatus as keyof typeof fundingStates] ?? d.fundingStatus}</dd></>}
      {fiche.documents.length > 0 && <><dt className="text-[color:var(--pl-muted)]">Documents</dt><dd>{fiche.documents.map(doc => doc.name).join(", ")}</dd></>}
    </dl>
  </div>;
}

const fieldLabel = (e: FicheEvent) => e.field === "slot" ? "Créneau déplacé" : e.field === "reschedule" ? `Déplacement ${({ proposed: "proposé", refused: "refusé par le client", conflict: "impossible (créneau pris)", withdrawn: "retiré", expired: "expiré (72 h sans réponse)" } as Record<string, string>)[e.to ?? ""] ?? e.to}`
  : e.field === "proposal_reminder" ? "Rappel envoyé au client (48 h)" : e.field === "proposal_expired" ? "Proposition expirée (72 h)"
  : e.field === "forfait_restitution" ? "Crédit de forfait restitué"
  : e.field === "payment" ? (e.to === "paid" ? "Paiement : réservation réglée" : "Paiement : règlement partiel")
  : e.field === "payment_admin" ? `Paiement : ${({ exempt: "aucun paiement requis", open: "ouverte au paiement en ligne", link_sent: "lien de paiement envoyé", voided: "saisie neutralisée", forfait: "couverte par un forfait (régularisation)" } as Record<string, string>)[e.to ?? ""] ?? e.to}`
  : e.field === "forfait_kept" ? "Forfait : consommation conservée (créneau commencé)" : e.field === "funding" ? `Financement : ${fundingStates[e.to as keyof typeof fundingStates] ?? e.to}` : e.field === "status" ? `Demande : ${demandeLabels[e.to ?? ""] ?? e.to}` : e.field;

function History({ fiche, thread }: { fiche: Fiche; thread?: Thread }) {
  const events = fiche.dossier?.events ?? [];
  return <div className="space-y-3 text-sm">
    <ol className="space-y-2">{events.map(e => {
      const data = (e.data ?? {}) as { catalogPrice?: string | null; agreedPrice?: string; priceReason?: string; internalReason?: string; agreement?: { date: string; channel: keyof typeof channelLabels; note: string }; mode?: string; previous?: { start: string; end: string }; next?: { start: string; end: string };
        retro?: { actionLabel: string; role: string; at: string; notified: boolean; before?: { status: string; slot: { start: string; end: string } | null; price: string | null }; after?: { status: string; slot: { start: string; end: string } | null; price: string | null };
          payment?: Record<string, unknown> | null; forfait?: Record<string, unknown> | null; conflictOverride?: { reason: string } } };
      const retro = data.retro;
      return <li key={e.id} className="rounded-lg border p-2" data-retro={retro ? "1" : undefined}>
        <p><strong>{fieldLabel(e)}</strong> · {supportDate(e.at)}{e.actor ? ` · ${e.actor}` : ""}{retro && <span className="pl-chip ml-1" data-tone="warn">Régularisation rétroactive</span>}</p>
        {retro?.after && <p data-testid="retro-trace">{retro.actionLabel} ({retro.role === "direction" ? "direction" : "responsable planning"}) · opération du {supportDate(retro.at)}
          {retro.before && ` · avant : ${demandeLabels[retro.before.status] ?? retro.before.status}${retro.before.slot ? `, ${slotText(retro.before.slot)}` : ""}${retro.before.price != null && fiche.permissions.amounts ? `, ${euro(retro.before.price)}` : ""}`}
          {` · après : ${demandeLabels[retro.after.status] ?? retro.after.status}${retro.after.slot ? `, ${slotText(retro.after.slot)}` : ""}${retro.after.price != null && fiche.permissions.amounts ? `, ${euro(retro.after.price)}` : ""}`}
          {retro.payment?.mode ? ` · règlement : ${retroSettlementModes[retro.payment.mode as RetroSettlementMode] ?? String(retro.payment.mode)}` : ""}
          {retro.forfait ? " · forfait mis à jour" : ""}{retro.conflictOverride ? ` · conflit accepté : ${retro.conflictOverride.reason}` : ""} · {retro.notified ? "client informé" : "client non informé"}</p>}
        {data.previous && data.next && <p>{slotText(data.previous)} → {slotText(data.next)}{data.mode ? ` (${data.mode === "now" ? "déplacé maintenant" : data.mode === "retro" ? "correction rétroactive" : "sur proposition"})` : ""}</p>}
        {e.reason && <p>Message client : « {e.reason} »</p>}
        {data.internalReason && <p className="text-[color:var(--pl-warn)]">Motif interne : {data.internalReason}</p>}
        {data.agreedPrice && <p>Montant convenu : <strong>{euro(data.agreedPrice)}</strong> · tarif catalogue : {data.catalogPrice != null ? euro(data.catalogPrice) : "non défini"}</p>}
        {data.priceReason && <p className="text-[color:var(--pl-warn)]">Motif du montant (interne) : {data.priceReason}</p>}
        {data.agreement && <p>Accord client : {data.agreement.date} · {channelLabels[data.agreement.channel]} · {data.agreement.note}</p>}
      </li>;
    })}</ol>
    {events.length === 0 && <p>Aucune décision enregistrée.</p>}
    {thread?.mail && <section><h4 className="font-medium">E-mails</h4>
      <ul className="mt-1 space-y-2">{thread.mail.length === 0 && <li>Aucun e-mail associé.</li>}
        {thread.mail.map(job => <MailRow key={job.id} job={job} admin={fiche.permissions.role === "direction"} refresh={() => undefined} />)}</ul></section>}
  </div>;
}


// ——— Gestion rétroactive (créneau passé) : motif, confirmation explicite, contrôles refaits par le serveur ———

type RetroPreview = { past: boolean; room: string; rules: { state: string; gaps: string[]; derogation: boolean }; blocker: string | null;
  price: { catalog: string | null; validated: string | null; requested: string | null } | { hidden: true };
  conflicts: { label: string; start: string; end: string; explanation: string }[]; canOverrideConflict: boolean; gaps: string[] };
const localOf = (iso?: string | null) => iso ? parisLocal(iso).slice(0, 16) : "";

function Retro({ fiche, done, rooms }: { fiche: Fiche; done: (m: string) => void; rooms: { id: number; name: string }[] }) {
  const d = fiche.dossier!;
  const p = fiche.permissions;
  const r = d.retro!;
  const [action, setAction] = useState<RetroAction>(r.actions[0] ?? "confirm");
  const [motive, setMotive] = useState<RetroMotive | "">("");
  const [comment, setComment] = useState("");
  const [slot, setSlot] = useState({ start: localOf(d.current?.start), end: localOf(d.current?.end) });
  const [spaceId, setSpaceId] = useState(String(d.spaceId ?? ""));
  const [price, setPrice] = useState("");
  const [priceReason, setPriceReason] = useState("");
  const [agreement, setAgreement] = useState({ date: parisLocal(new Date()).slice(0, 10), channel: "phone", note: "" });
  const [scheduleReason, setScheduleReason] = useState("");
  const [conflictReason, setConflictReason] = useState("");
  const [completed, setCompleted] = useState(false);
  const [mode, setMode] = useState<RetroSettlementMode>("unpaid");
  const [received, setReceived] = useState({ amount: "", method: "especes", receivedOn: parisLocal(new Date()).slice(0, 10) });
  const [justification, setJustification] = useState("");
  const [forfait, setForfait] = useState("");
  const [restoreForfait, setRestoreForfait] = useState(false);
  const [clientMessage, setClientMessage] = useState("");
  const [notify, setNotify] = useState(false);
  const [sure, setSure] = useState(false);
  const editsSlot = action === "confirm" || action === "move";
  const slotReady = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(slot.start) && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(slot.end);
  const preview = useQuery<RetroPreview>({ queryKey: [`${T}/dossiers/${fiche.thread.id}/retro/preview`, spaceId, slot.start, slot.end],
    queryFn: () => supportApi(`${T}/dossiers/${fiche.thread.id}/retro/preview`, "POST", { spaceId: Number(spaceId), slot }), enabled: editsSlot && slotReady && Boolean(spaceId), staleTime: 0, retry: false });
  const pv = preview.data;
  const catalog = pv && "catalog" in pv.price ? pv.price.catalog : null;
  const forfaitPicked = (action === "confirm" && mode === "forfait") || action === "forfait";
  const settlement = action === "forfait" || (action === "confirm" && mode === "forfait") ? { mode: "forfait", bookingId: Number(forfait) }
    : action !== "confirm" ? undefined : mode === "received" ? { mode, ...received } : mode === "none" ? { mode, justification } : { mode };
  const submit = useDecision(key => supportApi<{ warnings?: string[]; notified?: boolean }>(`${T}/dossiers/${fiche.thread.id}/retro`, "POST", {
    key, version: d.version, action, motive, ...(comment && { comment }), confirmed: true, notify,
    ...(editsSlot && { slot, spaceId: Number(spaceId) }),
    ...(editsSlot && !forfaitPicked && price && { price, ...(priceReason && { priceReason }) }),
    ...(action === "confirm" && !forfaitPicked && price && price !== d.snapshot.price && { agreement }),
    ...(editsSlot && scheduleReason && { scheduleReason }), ...(editsSlot && conflictReason && { conflictReason }),
    ...(action === "confirm" && completed && { completed: true }), ...(settlement && { settlement }),
    ...(action === "cancel" && restoreForfait && { restoreForfait: true }), ...((action === "cancel" || action === "close") && clientMessage && { clientMessage }),
  }), res => done(`${retroActions[action]} : opération enregistrée et tracée${res?.notified ? ", client informé" : ", aucun message envoyé au client"}.${res?.warnings?.length ? ` ${res.warnings.join(" ")}` : ""}`));
  const ready = motive !== "" && (motive !== "other" || comment.trim().length >= 4) && sure
    && (!editsSlot || slotReady) && (!forfaitPicked || forfait !== "")
    && (action !== "confirm" || mode !== "received" || Number(received.amount) > 0) && (action !== "confirm" || mode !== "none" || justification.trim().length >= 4)
    && (!pv?.conflicts.length || conflictReason.trim().length >= 4)
    // Aucun tarif connu (demande « à confirmer » et pas de tarif catalogue pour ce créneau) : le montant est à saisir.
    && (action !== "confirm" || forfaitPicked || price !== "" || catalog != null || d.snapshot.price != null || Boolean(pv && "hidden" in pv.price));
  const field = (id: string, label: string, el: JSX.Element) => <Field id={id} label={label}>{el}</Field>;
  return <form className="space-y-2" onSubmit={e => { e.preventDefault(); if (ready) submit.submit(); }} data-testid="retro-panel">
    <p className="pl-note" data-testid="retro-notice">{retroNotice}</p>
    <p className="text-xs text-[color:var(--pl-muted)]">Demande reçue le {supportDate(fiche.thread.createdAt)} · prestation {d.current ? slotText(d.current) : "sans créneau"}. La date de l’opération sera la date réelle d’aujourd’hui ; la prestation garde sa date.</p>
    {field("r-action", "Opération", <select id="r-action" value={action} onChange={e => { setAction(e.target.value as RetroAction); setSure(false); }}>
      {r.actions.map(a => <option key={a} value={a}>{retroActions[a]}</option>)}</select>)}
    {editsSlot && <fieldset className="space-y-2 rounded-lg border p-2"><legend className="text-sm font-medium">Créneau de la prestation (heure de Paris)</legend>
      <div className="grid gap-2 sm:grid-cols-3">
        {field("r-space", "Espace", <select id="r-space" value={spaceId} onChange={e => setSpaceId(e.target.value)}>{rooms.map(room => <option key={room.id} value={room.id}>{roomShort(room.name)}</option>)}</select>)}
        {field("r-start", "Début", <input id="r-start" type="datetime-local" value={slot.start} onChange={e => setSlot({ ...slot, start: e.target.value })} />)}
        {field("r-end", "Fin", <input id="r-end" type="datetime-local" value={slot.end} onChange={e => setSlot({ ...slot, end: e.target.value })} />)}
      </div>
      {preview.isError && <Err error={preview.error} />}
      {pv && !pv.past && <p className="pl-alert">Ce créneau est à venir : utilisez les actions habituelles.</p>}
      {pv?.blocker && <p className="pl-alert" data-testid="retro-blocker">{pv.blocker}</p>}
      {pv?.rules.state === "outside" && <p className="pl-alert">Créneau hors des plages d’ouverture{pv.rules.derogation ? " : une dérogation motivée est possible (réglage de la direction)." : "."}</p>}
      {pv?.rules.state === "step" && <p className="pl-alert">Heure de début non alignée sur le pas de l’espace : corrigez l’horaire.</p>}
      {pv && pv.conflicts.length > 0 && <div className="pl-alert space-y-1" data-testid="retro-conflicts"><p><strong>Conflit historique</strong> : aucune autre réservation ne sera déplacée ni annulée.</p>
        <ul className="list-disc pl-5">{pv.conflicts.map((c, i) => <li key={i}>{c.explanation}</li>)}</ul>
        {pv.canOverrideConflict ? field("r-conflict", "Passer outre (direction) : justification *", <input id="r-conflict" value={conflictReason} onChange={e => setConflictReason(e.target.value)} maxLength={400} />)
          : <p>Seule la direction peut passer outre, avec justification.</p>}</div>}
      {pv && pv.conflicts.length === 0 && !pv.blocker && pv.past && <p className="text-xs" data-testid="retro-free">Aucun conflit avec les réservations, formations ou fermetures enregistrées.</p>}
      {pv?.rules.derogation && pv.rules.state === "outside" && p.manualPrice && field("r-derog", "Dérogation aux règles : motif interne *", <input id="r-derog" value={scheduleReason} onChange={e => setScheduleReason(e.target.value)} maxLength={400} />)}
    </fieldset>}
    {action === "confirm" && <fieldset className="space-y-2 rounded-lg border p-2"><legend className="text-sm font-medium">Montant et règlement</legend>
      {p.amounts && <p className="text-sm">Demande : <strong>{euro(d.snapshot.price)}</strong>{d.snapshot.price == null && " (tarif à confirmer)"} · catalogue pour ce créneau : <strong>{euro(catalog)}</strong></p>}
      {field("r-mode", "Situation du règlement", <select id="r-mode" value={mode} onChange={e => setMode(e.target.value as RetroSettlementMode)}>
        {Object.entries(retroSettlementModes).map(([k, v]) => <option key={k} value={k} disabled={k === "forfait" && !(d.forfait?.options.length)}>{v}</option>)}</select>)}
      {!forfaitPicked && p.manualPrice && <>
        {field("r-price", "Montant validé TTC (EUR) — vide : tarif de la demande ou du catalogue", <input id="r-price" inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} maxLength={11} />)}
        {price && <>{field("r-price-reason", "Motif du montant (interne)", <input id="r-price-reason" value={priceReason} onChange={e => setPriceReason(e.target.value)} maxLength={400} />)}
          {price !== d.snapshot.price && <div className="grid gap-2 sm:grid-cols-3">
            {field("r-agree-date", "Accord du client le (D3)", <input id="r-agree-date" type="date" value={agreement.date} onChange={e => setAgreement({ ...agreement, date: e.target.value })} />)}
            {field("r-agree-channel", "Par", <select id="r-agree-channel" value={agreement.channel} onChange={e => setAgreement({ ...agreement, channel: e.target.value })}>{Object.entries(channelLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>)}
            {field("r-agree-note", "Précision", <input id="r-agree-note" value={agreement.note} onChange={e => setAgreement({ ...agreement, note: e.target.value })} maxLength={300} />)}
          </div>}</>}
      </>}
      {mode === "received" && <div className="grid gap-2 sm:grid-cols-3">
        {field("r-amount", "Montant reçu (EUR) *", <input id="r-amount" inputMode="decimal" value={received.amount} onChange={e => setReceived({ ...received, amount: e.target.value })} maxLength={11} />)}
        {field("r-method", "Moyen de paiement", <select id="r-method" value={received.method} onChange={e => setReceived({ ...received, method: e.target.value })}>{Object.entries(manualMethodLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>)}
        {field("r-received", "Reçu le (date réelle)", <input id="r-received" type="date" max={parisLocal(new Date()).slice(0, 10)} value={received.receivedOn} onChange={e => setReceived({ ...received, receivedOn: e.target.value })} />)}
      </div>}
      {mode === "none" && field("r-justif", "Justification (aucun règlement requis) *", <input id="r-justif" value={justification} onChange={e => setJustification(e.target.value)} maxLength={400} />)}
      {!forfaitPicked && !price && catalog == null && d.snapshot.price == null && pv && <p className="pl-alert" data-testid="retro-price-needed">Aucun tarif connu pour ce créneau : indiquez le montant de la prestation.</p>}
      {mode === "unpaid" && <p className="text-xs">La réservation sera « confirmée, non réglée » : aucun paiement n’est demandé automatiquement au client.</p>}
      {mode === "verify" && <p className="text-xs">La réservation sera « à vérifier » : l’équipe enregistrera ensuite le règlement constaté.</p>}
      {r.ended && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={completed} onChange={e => setCompleted(e.target.checked)} />Marquer aussi la prestation comme réalisée</label>}
    </fieldset>}
    {action === "move" && p.manualPrice && d.forfait?.use?.status !== "active" && <>
      {field("r-mprice", `Montant validé corrigé (EUR) — vide : ${euro(d.validatedPrice)} conservé`, <input id="r-mprice" inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} maxLength={11} />)}
      {price && field("r-mprice-reason", "Motif de la correction *", <input id="r-mprice-reason" value={priceReason} onChange={e => setPriceReason(e.target.value)} maxLength={400} />)}
    </>}
    {forfaitPicked && field("r-forfait", "Forfait du client (éligibilité à la date de la prestation)", <select id="r-forfait" value={forfait} onChange={e => setForfait(e.target.value)}>
      <option value="">Choisir</option>{(d.forfait?.options ?? []).map(o => <option key={o.bookingId} value={o.bookingId}>{o.type.replace("forfait_", "Forfait ").replace("h", " h")} · {minutesText(o.remainingMinutes)} restantes</option>)}</select>)}
    {(action === "cancel" || action === "close") && field("r-client", "Message visible dans l’espace du client (facultatif)", <input id="r-client" value={clientMessage} onChange={e => setClientMessage(e.target.value)} maxLength={700} />)}
    {action === "cancel" && d.forfait?.use?.status === "active" && p.role === "direction" && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={restoreForfait} onChange={e => setRestoreForfait(e.target.checked)} />Restituer les heures du forfait (correction de la direction)</label>}
    <fieldset className="space-y-2 rounded-lg border p-2"><legend className="text-sm font-medium">Motif (obligatoire, tracé)</legend>
      {field("r-motive", "Motif *", <select id="r-motive" value={motive} onChange={e => setMotive(e.target.value as RetroMotive)} required><option value="">Choisir</option>
        {Object.entries(retroMotives).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>)}
      {field("r-comment", motive === "other" ? "Commentaire *" : "Commentaire (facultatif)", <input id="r-comment" value={comment} onChange={e => setComment(e.target.value)} maxLength={700} />)}
    </fieldset>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={notify} onChange={e => setNotify(e.target.checked)} data-testid="retro-notify" />Informer le client de cette régularisation (message adapté à une prestation passée)</label>
    <label className="flex items-start gap-2 text-sm font-medium"><input type="checkbox" checked={sure} onChange={e => setSure(e.target.checked)} data-testid="retro-sure" />
      Je confirme : {retroActions[action].toLowerCase()} pour un créneau antérieur à la date actuelle. L’opération sera tracée à mon nom avec son motif.</label>
    <Err error={submit.error} />
    <button type="submit" className="pl-btn pl-btn-primary" disabled={!ready || submit.isPending} data-testid="retro-submit">{submit.isPending ? "Enregistrement…" : `Enregistrer : ${retroActions[action]}`}</button>
  </form>;
}

type Panel = "confirm" | "propose" | "refuse" | "cancel" | "move" | "convert" | "attach" | "retro";

function ThreadSheet({ id, rooms, onDone }: { id: string; rooms: { id: number; name: string }[]; onDone: (msg: string, threadId: string) => void }) {
  const invalidate = useInvalidate();
  const fiche = useQuery<Fiche>({ queryKey: [`${T}/fiche/${id}`], staleTime: 0 });
  const thread = useQuery<Thread>({ queryKey: [teamBase, id], queryFn: () => supportApi(`${teamBase}/${id}`), staleTime: 0 });
  const [tab, setTab] = useState<"summary" | "conversation" | "history">("summary");
  const [panel, setPanel] = useState<Panel | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const take = useMutation({ mutationFn: () => supportApi(`${T}/threads/${id}/take`, "POST", {}), onSuccess: () => { invalidate(); setMessage("Demande prise en charge."); } });
  const status = useMutation({ mutationFn: (s: string) => supportApi(`${teamBase}/${id}`, "PATCH", { status: s }), onSuccess: () => invalidate() });
  const done = (m: string) => { setPanel(null); setMessage(m); invalidate(); onDone(m, id); };
  // Une réponse envoyée depuis l'onglet Conversation peut changer le statut : on relit la fiche.
  const messages = thread.data?.messages.length;
  useEffect(() => { if (messages !== undefined) fiche.refetch(); }, [messages]); // eslint-disable-line react-hooks/exhaustive-deps
  const loaded = Boolean(fiche.data);
  useEffect(() => {
    if (!loaded) return;
    const dialog = document.querySelector<HTMLElement>(".pl-sheet");
    if (dialog && (document.activeElement === dialog || !dialog.contains(document.activeElement))) dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
  }, [loaded]);
  if (fiche.isError) return <Err error={fiche.error} />;
  if (!fiche.data) return <p role="status">Chargement de la fiche…</p>;
  const f = fiche.data;
  const a = f.actions;
  const button = (name: Panel, label: string, action = a[name as keyof typeof a], danger = false) => action && <button key={name} type="button"
    className={`pl-btn ${danger ? "" : ""}`} aria-pressed={panel === name} disabled={!action.allowed} title={action.reason}
    aria-describedby={!action.allowed ? `why-${name}` : undefined} onClick={() => { setPanel(panel === name ? null : name); setMessage(null); setTab("summary"); }}>{label}</button>;
  const denied = Object.entries(a).filter(([, v]) => v && !v.allowed && v.reason);
  return <>
    <header>
      <p className="text-xs text-[color:var(--pl-muted)]">{f.thread.reference}</p>
      <h2 className="pl-h2 break-words" tabIndex={-1} data-autofocus>{f.dossier?.kind === "rental" ? roomShort(f.dossier.snapshot.title) : f.dossier?.snapshot.title ?? f.thread.subject} · {f.thread.name}</h2>
      <Chips fiche={f} />
      <div className="mt-2 flex flex-wrap gap-2" role="toolbar" aria-label="Actions sur le dossier">
        {a.take?.allowed && <button type="button" className="pl-btn" disabled={take.isPending} onClick={() => take.mutate()}>Prendre en charge</button>}
        {button("confirm", "Confirmer")}{button("propose", "Proposer un créneau")}{button("move", "Déplacer")}{button("refuse", "Refuser")}
        {button("cancel", "Annuler", a.cancel, true)}{button("convert", "Convertir en location")}{button("attach", "Rattacher à une session")}
        {f.dossier?.retro && f.dossier.retro.actions.length > 0 && button("retro", "Régulariser", { allowed: true })}
        <button type="button" className="pl-btn" onClick={() => setTab("conversation")}>Contacter</button>
      </div>
      {denied.map(([k, v]) => <p key={k} id={`why-${k}`} className="mt-1 text-xs text-[color:var(--pl-muted)]">{v!.reason}</p>)}
      <div className="pl-tabs" role="tablist">
        {(["summary", "conversation", "history"] as const).map(t => <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
          {{ summary: "Résumé", conversation: "Conversation", history: "Historique" }[t]}</button>)}
      </div>
    </header>
    <div className="pl-sheet-body space-y-3" role="tabpanel">
      {message && <p role="status" className="pl-success">{message}</p>}
      <Err error={take.error || status.error} />
      {panel && f.dossier && tab === "summary" && <section className="pl-card space-y-2 p-3" aria-label="Action en cours">
        {panel === "confirm" && <Confirm fiche={f} done={done} />}
        {panel === "propose" && <Propose fiche={f} done={done} />}
        {panel === "refuse" && <Close fiche={f} done={done} mode="refused" />}
        {panel === "cancel" && <Close fiche={f} done={done} mode="cancelled" />}
        {panel === "move" && <Move fiche={f} done={done} rooms={rooms} />}
        {panel === "attach" && <Attach fiche={f} done={done} />}
        {panel === "retro" && f.dossier.retro && <Retro fiche={f} done={done} rooms={rooms} />}
      </section>}
      {panel === "convert" && !f.dossier && <section className="pl-card p-3"><Convert fiche={f} done={done} rooms={rooms} /></section>}
      {f.dossier?.status === "confirmed" && f.dossier.proposal && a.move?.allowed && <Withdraw fiche={f} done={done} />}
      {tab === "summary" && <Summary fiche={f} />}
      {tab === "summary" && (f.dossier?.kind === "rental" || f.dossier?.kind === "training") && ["confirmed", "completed"].includes(f.dossier.status) && f.permissions.amounts && ["direction", "planning"].includes(f.permissions.role)
        && <SettlementCard threadId={f.thread.id} />}
      {tab === "summary" && thread.data && <section className="pl-card p-3 text-sm"><h3 className="font-medium">Dernier message</h3>
        {(() => { const last = [...thread.data.messages].reverse().find(m => m.author !== "note"); return last ? <p className="mt-1 whitespace-pre-wrap">{last.author === "client" ? "Client" : "Équipe"} · {supportDate(last.createdAt)}<br />{last.body}</p> : <p>Aucun message.</p>; })()}
        <button type="button" className="pl-more mt-1" onClick={() => setTab("conversation")}>Répondre</button></section>}
      {tab === "conversation" && <>
        <label className="pl-field max-w-xs"><span>Statut de la conversation</span>
          <select value={f.thread.status} disabled={status.isPending} onChange={e => status.mutate(e.target.value)}>
            {Object.entries(conversationLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        {thread.data ? <Conversation thread={thread.data} base={teamBase} team listKey={["support-team"]} compact /> : <p role="status">Chargement de la conversation…</p>}
      </>}
      {tab === "history" && <History fiche={f} thread={thread.data} />}
    </div>
  </>;
}

function EntrySheet({ entry, permissions, rooms }: { entry: Entry; permissions: Permissions; rooms: { id: number; name: string }[] }) {
  const invalidate = useInvalidate();
  const impact = useQuery<{ count: number; confirmed: number; message: string }>({ queryKey: [`${T}/sessions/${entry.sessionId}/impact`], enabled: Boolean(entry.sessionId) });
  const [reason, setReason] = useState("");
  const release = useMutation({ mutationFn: () => supportApi(`/api/admin/agenda/blocks/${entry.occupationId}/release`, "POST", { reason }), onSuccess: () => invalidate() });
  const room = rooms.find(r => r.id === entry.spaceId)?.name; const roomLabel = room ? roomShort(room) : room;
  const slotId = entry.kind === "legacy" && entry.provenance === "forfait" ? Number(entry.id.replace(/^slot-/, "")) : null;
  const sent = useRef(false); // un seul envoi même sur double clic (le serveur reste la garantie)
  const restitute = useMutation({ mutationFn: () => supportApi<{ restored: number; unchanged: boolean }>(`${T}/forfait-slots/${slotId}/cancel`, "POST", { reason }), onSuccess: () => invalidate() });
  return <>
    <header><p className="text-xs text-[color:var(--pl-muted)]">{entryLabels[entry.kind]}</p>
      <h2 className="pl-h2" tabIndex={-1} data-autofocus>{entry.label}</h2>
      <p className="text-sm">{roomLabel} · {entry.fullDay ? `${longDay(parisLocal(entry.start).slice(0, 10))}, journée entière` : slotText(entry)}</p></header>
    <div className="pl-sheet-body space-y-3 text-sm">
      {entry.kind === "training" && <>
        <p>{entry.seats ?? 0} place(s) confirmée(s) sur {entry.capacity}{entry.dayCount && entry.dayCount > 1 ? ` · jour ${entry.dayIndex}/${entry.dayCount}` : ""}.</p>
        {impact.data && <p className="pl-note">Avant tout déplacement de la session : {impact.data.count} inscrit(s) actif(s), dont {impact.data.confirmed} confirmé(s). {impact.data.message}</p>}
        <p>La session se modifie dans <a className="underline" href="/admin?section=formations">Formations</a>.</p>
      </>}
      {(entry.kind === "block" || entry.kind === "closure") && <>
        {entry.note && <p>Motif interne : {entry.note}</p>}
        {permissions.rules ? <form className="space-y-2" onSubmit={e => { e.preventDefault(); if (!release.isPending) release.mutate(); }}>
          <label className="pl-field"><span>Motif de la libération *</span><input required minLength={4} value={reason} onChange={e => setReason(e.target.value)} /></label>
          <button className="pl-btn" type="submit" disabled={release.isPending}>Libérer le {entry.kind === "block" ? "blocage" : "créneau fermé"}</button>
          {release.isSuccess && <p className="pl-success" role="status">Créneau libéré.</p>}<Err error={release.error} />
        </form> : <p>Seuls le responsable planning et la direction modifient les blocages.</p>}
      </>}
      {(entry.kind === "legacy" || entry.kind === "history") && <>
        <p className="pl-note">Donnée de l’ancien système{slotId && permissions.cancelConfirmed ? "" : ", en lecture seule"}. Provenance : {entry.provenance === "forfait" ? "créneau de forfait" : "ancienne réservation"}{entry.legacyStatus ? ` (${entry.legacyStatus})` : ""}.</p>
        <p>{entry.kind === "history" ? "Cet élément n’occupe pas la salle et n’entre dans aucun indicateur." : entry.fullDay ? "Horaire inconnu : la journée entière reste bloquée par précaution." : "Cet ancien créneau confirmé bloque la salle."}</p>
        <p>Pour recréer une demande à partir de cette réservation, utilisez « Nouvelle demande ».</p>
        {slotId && permissions.cancelConfirmed && <form className="space-y-2 rounded-lg border p-2" onSubmit={e => { e.preventDefault(); if (!sent.current) { sent.current = true; restitute.mutate(undefined, { onError: () => { sent.current = false; } }); } }}>
          <p className="font-medium">Annuler ce créneau de forfait (D7)</p>
          <p>Le crédit débité pour ce créneau est restitué au forfait, une seule fois, sans pénalité. Aucun remboursement d’argent.</p>
          <label className="pl-field"><span>Motif interne *</span><input required minLength={4} value={reason} onChange={e => setReason(e.target.value)} /></label>
          <button className="pl-btn pl-btn-danger" type="submit" disabled={restitute.isPending || restitute.isSuccess}>Annuler et restituer le crédit</button>
          {restitute.data && <p className="pl-success" role="status">{restitute.data.unchanged ? "Aucun crédit à restituer (déjà restitué ou aucun débit actif)." : `${restitute.data.restored} h restituée(s) au forfait.`}</p>}<Err error={restitute.error} />
        </form>}
      </>}
    </div>
  </>;
}

/** Fiche latérale : s'ouvre depuis une carte, une alerte, une demande ou une recherche ; Échap ferme et rend le focus. */
export function Sheet({ target, onClose, permissions, rooms, onDone }: {
  target: SheetTarget; onClose: () => void; permissions: Permissions; rooms: { id: number; name: string }[]; onDone: (msg: string, threadId: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Focus immédiat dans la fiche (le titre prend le relais dès que la fiche est chargée).
    ref.current?.focus();
    const focus = () => ref.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const timer = window.setTimeout(focus, 30);
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); onClose(); } };
    document.addEventListener("keydown", key);
    return () => { window.clearTimeout(timer); document.removeEventListener("keydown", key); };
  }, [target, onClose]);
  return <>
    <div className="pl-sheet-backdrop" onClick={onClose} aria-hidden />
    <div ref={ref} className="pl-sheet" role="dialog" aria-modal="true" aria-label="Fiche" tabIndex={-1}>
      <button type="button" className="pl-btn absolute right-3 top-3" onClick={onClose} aria-label="Fermer la fiche (Échap)"><X aria-hidden className="h-4 w-4" /></button>
      {target.type === "thread" ? <ThreadSheet key={target.id} id={target.id} rooms={rooms} onDone={onDone} /> : <EntrySheet entry={target.entry} permissions={permissions} rooms={rooms} />}
    </div>
  </>;
}
export { addDays, paris };
