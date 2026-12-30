import { useRef, useState, type ReactNode } from "react";
import { amountLines } from "@shared/vat";
import { useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supportApi, supportError } from "@/lib/support-api";
import { emitAudience } from "@/lib/audience";
import { sources } from "@shared/commercial";
import { formatParis, parisLocal, priceEUR, type AgendaQuote, type Slot } from "@shared/agenda";

export const selectClass = "block h-10 w-full min-w-0 rounded-md border bg-background px-2 text-sm focus-visible:outline focus-visible:outline-primary";
export const blankPerson = { firstName: "", lastName: "", email: "", phone: "", organisation: "", message: "", source: "", website: "" };
export type Person = typeof blankPerson;
export type Receipt = { reference: string; created: boolean; emailEnabled: boolean; audienceTicket?: string };
export function Choice({ id, label, value, change, items, placeholder, required }: {
  id: string; label: string; value: string; change: (value: string) => void;
  items: (readonly [string, string])[]; placeholder?: string; required?: boolean;
}) {
  return <div className="space-y-1"><Label htmlFor={id}>{label}</Label>
    <select id={id} required={required} className={selectClass} value={value} onChange={e => change(e.target.value)}>
      {placeholder != null && <option value="">{placeholder}</option>}
      {items.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
    </select></div>;
}
export function Field({ id, label, value, change, type = "text", required, maxLength, min, max, autoComplete }: {
  id: string; label: string; value: string | number; change: (value: string) => void;
  type?: string; required?: boolean; maxLength?: number; min?: string | number; max?: string | number; autoComplete?: string;
}) {
  return <div className="min-w-0 space-y-1"><Label htmlFor={id}>{label}</Label>
    <Input id={id} type={type} required={required} value={value} maxLength={maxLength} min={min} max={max} autoComplete={autoComplete} onChange={e => change(e.target.value)} /></div>;
}
export function Area({ id, label, value, change }: { id: string; label: string; value: string; change: (value: string) => void }) {
  return <div className="space-y-1"><Label htmlFor={id}>{label}</Label><Textarea id={id} maxLength={1400} rows={3} value={value} onChange={e => change(e.target.value)} /></div>;
}
export function Dates({ slot, setSlot, prefix }: { slot: Slot; setSlot: (slot: Slot) => void; prefix: string }) {
  return <div className="grid gap-3 sm:grid-cols-2">
    <Field id={`${prefix}-start`} label="Début (heure de Paris) *" type="datetime-local" value={slot.start} required change={start => setSlot({ ...slot, start })} />
    <Field id={`${prefix}-end`} label="Fin (heure de Paris) *" type="datetime-local" value={slot.end} required change={end => setSlot({ ...slot, end })} />
  </div>;
}
export function Coordinates({ data, setData, children }: { data: Person; setData: (person: Person) => void; children?: ReactNode }) {
  const change = (field: keyof Person) => (input: string) => setData({ ...data, [field]: input });
  return <>
    <p className="text-sm text-muted-foreground">Les champs marqués d’un astérisque sont obligatoires. Le téléphone permet à l’équipe de vous recontacter.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field id="agenda-first" label="Prénom *" value={data.firstName} change={change("firstName")} required maxLength={80} autoComplete="given-name" />
      <Field id="agenda-last" label="Nom *" value={data.lastName} change={change("lastName")} required maxLength={80} autoComplete="family-name" />
      <Field id="agenda-email" label="E-mail *" value={data.email} change={change("email")} type="email" required maxLength={254} autoComplete="email" />
      <Field id="agenda-phone" label="Téléphone *" value={data.phone} change={change("phone")} type="tel" required maxLength={35} autoComplete="tel" />
    </div>
    <Field id="agenda-organisation" label="Structure (facultatif)" value={data.organisation} change={change("organisation")} maxLength={140} autoComplete="organization" />
    {children}
    <Area id="agenda-message" label="Message (facultatif)" value={data.message} change={change("message")} />
    <Choice id="agenda-source" label="Comment nous avez-vous connus ? (facultatif)" value={data.source} change={change("source")} items={Object.entries(sources)} placeholder="Choisir" />
    <input hidden aria-hidden tabIndex={-1} autoComplete="off" value={data.website} onChange={e => change("website")(e.target.value)} />
  </>;
}
export function SlotList({ slots }: { slots: Slot[] }) {
  return <ul className="space-y-1">{slots.map(slot => <li key={slot.start} className="text-sm">
    {formatParis(slot.start)} → {formatParis(slot.end)}
  </li>)}</ul>;
}
/** Formation : dates seules, sans horaire (décision du 13/12/2026). */
export function DayList({ slots }: { slots: Slot[] }) {
  const days = Array.from(new Set(slots.map(slot => parisLocal(slot.start).slice(0, 10)))).sort();
  const f = (d: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${d}T12:00:00Z`));
  return <p className="text-sm">{days.length > 1 ? `Du ${f(days[0])} au ${f(days[days.length - 1])} (${days.length} jours)` : days[0] ? f(days[0]) : "Dates à annoncer"}</p>;
}
export function QuoteDisplay({ data, pack }: { data: Omit<AgendaQuote, "fingerprint">; pack?: boolean }) {
  return <dl className="grid gap-3 rounded-lg border bg-muted/40 p-4 text-sm sm:grid-cols-2">
    <div><dt className="font-medium">Sélection</dt><dd>{data.title}{data.variant && ` · ${data.variant}`}</dd></div>
    <div><dt className="font-medium">Durée</dt><dd>{data.duration}</dd></div>
    <div><dt className="font-medium">{data.location ? "Dates" : "Dates (heure de Paris)"}</dt><dd>{data.dateSlots.length ? (data.location ? <DayList slots={data.dateSlots} /> : <SlotList slots={data.dateSlots} />) : "Prochaines dates à annoncer"}</dd></div>
    {data.location && <div><dt className="font-medium">Lieu</dt><dd>{data.location}</dd></div>}
    {amountLines(data)?.map(line => <div key={line.key} data-testid={`quote-${line.key}`}><dt className="font-medium">{line.label}</dt><dd>{line.value}</dd></div>)
      ?? <>{data.wholeRoom && <div data-testid="quote-seats"><dt className="font-medium">Réservation</dt><dd>Salle entière</dd></div>}
        <div><dt className="font-medium">{pack ? "Règlement" : "Tarif affiché"}</dt><dd>{pack ? "Avec votre pack d’heures" : priceEUR(data.price)}</dd></div></>}
    {data.availability === "unknown" && <div><dt className="font-medium">Disponibilité</dt><dd>Disponibilité à confirmer</dd></div>}
    {data.availability === "waitlist" && <div><dt className="font-medium">Disponibilité</dt><dd>Session complète : demande en liste d’attente</dd></div>}
  </dl>;
}
export function RequestReceipt({ data, children }: { data: Receipt; children: ReactNode }) {
  return <section className="space-y-4 rounded-xl border bg-card p-6" aria-live="polite">
    <CheckCircle2 className="h-8 w-8 text-primary" aria-hidden />
    <h2 className="font-serif text-xl font-bold">Demande enregistrée</h2>
    <p>Votre référence : <strong data-testid="agenda-reference">{data.reference}</strong></p>
    <p>{children}</p><p className="text-sm text-muted-foreground">{data.emailEnabled
      ? "Un code personnel est en attente d’envoi pour rattacher cette demande à votre compte."
      : "Le code de suivi ne peut pas être envoyé pour le moment. Votre demande reste enregistrée auprès de l’équipe."}</p>
    <Button asChild><Link href="/mon-compte?vue=messages">Suivre ma demande</Link></Button>
  </section>;
}
export function PrivacyNotice() {
  return <p className="text-sm text-muted-foreground">Vos informations sont utilisées pour traiter cette demande. Ne transmettez pas de pièce d’identité, de donnée de santé ni d’identifiant de financement. <Link className="underline" href="/confidentialite">Confidentialité</Link>.</p>;
}
export function RequestShell({ heading, paragraph, step, children }: { heading: string; paragraph: string; step?: number; children: ReactNode }) {
  return <section className="mx-auto max-w-3xl space-y-6 px-5 py-10 sm:py-14">
    <header className="space-y-3"><p className="text-sm font-medium uppercase tracking-wider text-primary">Maison Beaux Lieux · Vendeville</p>
      <h1 className="font-serif text-3xl font-bold sm:text-4xl">{heading}</h1><p className="text-muted-foreground">{paragraph}</p></header>
    {step != null && <ol className="flex flex-wrap gap-x-6 gap-y-2 rounded-md border p-3 text-sm">
      {["Sélection", "Coordonnées", "Récapitulatif"].map((text, i) => <li key={text} aria-current={i === step ? "step" : undefined} className={i === step ? "font-bold text-primary" : "text-muted-foreground"}>{i + 1}. {text}</li>)}
    </ol>}
    {children}
  </section>;
}
export function useSendRequest(type: "training" | "rental") {
  const attempt = useRef<{ key: string; signature: string }>();
  const busy = useRef(false);
  const mutation = useMutation({
    mutationFn: (data: { trainingId?: number; spaceId?: number; sessionId?: string | null }) => {
      const signature = JSON.stringify(data);
      if (attempt.current?.signature !== signature) attempt.current = { signature, key: crypto.randomUUID() };
      return supportApi<Receipt>(`/api/agenda/${type}`, "POST", { ...data, key: attempt.current.key });
    },
    onSuccess: (receipt, data) => {
      if (!receipt.created || !receipt.audienceTicket) return;
      const event = type === "rental" ? "submit_space_request" : data.sessionId ? "submit_training_application" : "submit_training_date_interest";
      emitAudience(event, {}, receipt.audienceTicket);
    },
    onSettled: () => { busy.current = false; },
  });
  return { ...mutation, send(data: { trainingId?: number; spaceId?: number; sessionId?: string | null; [key: string]: unknown }) { if (!busy.current) { busy.current = true; mutation.mutate(data); } } };
}
export function ErrorText({ error }: { error: unknown }) {
  return error ? <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm font-medium text-destructive">{supportError(error)}</p> : null;
}
