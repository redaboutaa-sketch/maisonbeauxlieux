import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { z } from "zod";
import type { Space, Training } from "@shared/schema";
import { trainingPriceOptions } from "@shared/training-pricing";
import { parisLocal, sessionStates, shortSpaceName, type Slot, type sessionInput } from "@shared/agenda";
import { supportApi } from "@/lib/support-api";
import { Button } from "@/components/ui/button";
import { Choice, Dates, ErrorText, Field, SlotList } from "./forms";

type Values = z.infer<typeof sessionInput>;
type SessionRow = Omit<Values, "deadline"> & { id: string; title: string; confirmed: number; deadline: string | null;
  pending?: number; remaining?: number; dueCents?: number; paidCents?: number; firstAt?: string; lastAt?: string };
const money = (c = 0) => (c / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 0 });
const dayOf = (iso: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short" }).format(new Date(iso));
export const agendaAdmin = "/api/admin/agenda";
export const agendaTeam = "/api/team/agenda";
export function invalidateAgenda(cache: ReturnType<typeof useQueryClient>) {
  return cache.invalidateQueries({ predicate: q => String(q.queryKey[0]).includes("/agenda") });
}
const blank = (): Omit<Values, "capacity"> & { capacity: string } => ({
  trainingId: 0, variant: null, spaceId: null, capacity: "", slots: [{ start: "", end: "" }], location: "", trainer: "",
  deadline: null, status: "draft", priceOverride: null, overrideReason: "", scheduleReason: "", staff: 1,
});

function SessionEditor({ initial, trainings, spaces, close }: { initial?: SessionRow; trainings: Training[]; spaces: Space[]; close: () => void }) {
  const cache = useQueryClient();
  const [values, setValues] = useState(() => initial ? {
    ...initial, capacity: String(initial.capacity), slots: initial.slots.map(s => ({ start: parisLocal(s.start), end: parisLocal(s.end) })),
    deadline: initial.deadline ? parisLocal(initial.deadline) : null,
  } : blank());
  const changes = (fields: Partial<typeof values>) => setValues({ ...values, ...fields });
  const save = useMutation({
    mutationFn: () => supportApi(`${agendaAdmin}/sessions${initial ? `/${initial.id}` : ""}`, initial ? "PATCH" : "POST", {
      trainingId: values.trainingId, variant: values.variant, spaceId: values.spaceId, slots: values.slots, capacity: Number(values.capacity),
      location: values.location, trainer: values.trainer || "", deadline: values.deadline, status: values.status,
      priceOverride: values.priceOverride, overrideReason: values.overrideReason || "", staff: values.staff ? Number(values.staff) : null,
    }),
    onSuccess: () => { invalidateAgenda(cache); close(); },
  });
  const training = trainings.find(t => t.id === values.trainingId);
  const statuses = Object.entries(sessionStates).filter(([key]) => initial ? (initial.status === "published" ? key !== "draft" : key !== "completed") : key === "draft" || key === "published");
  return <form className="space-y-4 rounded-xl border bg-card p-4" onSubmit={e => { e.preventDefault(); if (!save.isPending) save.mutate(); }}>
    <h3 className="font-serif text-lg font-bold">{initial ? "Modifier la session" : "Créer une session"}</h3>
    <p className="text-sm text-muted-foreground">Publiez uniquement des dates, un lieu et une capacité validés. Un brouillon n’occupe pas de salle et n’est pas public.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <Choice id="admin-session-training" label="Formation *" value={values.trainingId ? String(values.trainingId) : ""} change={v => changes({ trainingId: Number(v), variant: null })}
        items={trainings.map(t => [String(t.id), t.title])} placeholder="Sélectionner" required />
      <Choice id="admin-session-variant" label="Variante" value={values.variant ?? ""} change={v => changes({ variant: v || null })}
        items={(training ? trainingPriceOptions(training) : []).map(t => [t.label, t.label])} placeholder="Toutes les variantes compatibles" />
      <Field id="admin-session-location" label="Lieu publié *" value={values.location} change={v => changes({ location: v })} maxLength={220} required />
      <Choice id="admin-session-room" label="Salle du planning" value={values.spaceId ? String(values.spaceId) : ""} change={v => changes({ spaceId: v ? Number(v) : null })}
        items={spaces.map(s => [String(s.id), shortSpaceName(s.name)])} placeholder="Aucune salle interne (lieu externe)" />
      <Field id="admin-session-staff" label="Intervenant·e·s présent·e·s (formateur·rice, assistant·e·s) *" value={values.staff ?? ""} change={v => changes({ staff: v ? Number(v) : null })} type="number" min={1} max={20} required />
      <Field id="admin-session-capacity" label="Places apprenant (plafond formations de la salle, sinon capacité − intervenant·e·s) *" value={values.capacity} change={v => changes({ capacity: v })} type="number" min={initial?.confirmed || 1} max={200} required />
      <Field id="admin-session-deadline" label="Clôture, heure de Paris (par défaut au début)" value={values.deadline ?? ""} change={v => changes({ deadline: v || null })} type="datetime-local" />
      <Field id="admin-session-trainer" label="Formateur ou formatrice (publié si renseigné)" value={values.trainer ?? ""} change={v => changes({ trainer: v })} maxLength={140} />
      <Choice id="admin-session-status" label="État" value={values.status} change={v => changes({ status: v as Values["status"] })} items={statuses} />
    </div>
    <fieldset className="space-y-3">
      <legend className="font-semibold">Créneaux pédagogiques et occupation de salle</legend>
      {values.slots.map((slot, i) => <div key={i} className="space-y-2 rounded-md border p-3">
        <p className="text-sm font-medium">Créneau {i + 1}</p>
        <Dates slot={slot} prefix={`session-slot-${i}`} setSlot={(updated: Slot) => changes({ slots: values.slots.map((s, j) => i === j ? updated : s) })} />
        {values.slots.length > 1 && <Button variant="outline" type="button" size="sm" onClick={() => changes({ slots: values.slots.filter((_s, j) => i !== j) })}>Retirer ce créneau</Button>}
      </div>)}
      <Button variant="outline" size="sm" type="button" disabled={values.slots.length >= 40} onClick={() => changes({ slots: [...values.slots, { start: "", end: "" }] })}>Ajouter un créneau</Button>
    </fieldset>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field id="admin-session-price" label="Tarif dérogatoire validé (EUR, facultatif)" value={values.priceOverride ?? ""} change={v => changes({ priceOverride: v || null })} maxLength={11} />
      <Field id="admin-session-price-reason" label="Motif du tarif dérogatoire (interne)" value={values.overrideReason ?? ""} change={v => changes({ overrideReason: v })} maxLength={400} />
    </div>
    <p className="text-sm text-muted-foreground">Chaque séance respecte les règles de la salle (horaires, préparation et nettoyage, conflits) : aucune dérogation par motif. La capacité de la salle compte toutes les personnes présentes.</p>
    <ErrorText error={save.error} />
    <div className="flex flex-wrap gap-2"><Button type="submit" disabled={save.isPending}>Enregistrer la session</Button><Button type="button" variant="outline" onClick={close}>Fermer</Button></div>
  </form>;
}

export function SessionsAdmin() {
  const sessions = useQuery<SessionRow[]>({ queryKey: [`${agendaAdmin}/sessions`], staleTime: 0 });
  const trainings = useQuery<Training[]>({ queryKey: ["/api/trainings"] });
  const spaces = useQuery<Space[]>({ queryKey: ["/api/spaces"] });
  const [edit, setEdit] = useState<string | null>(null);
  const row = sessions.data?.find(s => s.id === edit);
  return <section className="space-y-4">
    <header className="flex flex-wrap items-start justify-between gap-3"><div>
      <h2 className="font-serif text-xl font-bold">Sessions de formation</h2>
      <p className="text-sm text-muted-foreground">Les places sont calculées sur les dossiers confirmés, pas sur les demandes ni la liste d’attente.</p>
    </div><Button size="sm" onClick={() => setEdit("new")} disabled={!trainings.data || !spaces.data}>Créer une session</Button></header>
    <ErrorText error={sessions.error || trainings.error || spaces.error} />
    {edit && (row || edit === "new") && trainings.data && spaces.data && <SessionEditor key={edit} initial={row} trainings={trainings.data} spaces={spaces.data} close={() => setEdit(null)} />}
    {sessions.isPending && <p role="status">Chargement…</p>}
    {sessions.data?.length === 0 && <p>Aucune session validée. Créez un brouillon à partir de dates confirmées.</p>}
    {(() => {
      const upcoming = (sessions.data ?? []).filter(s => s.status === "published" && s.lastAt && Date.parse(s.lastAt) > Date.now()).sort((a, b) => (a.firstAt ?? "").localeCompare(b.firstAt ?? "")).slice(0, 24);
      return upcoming.length > 0 && <div className="overflow-x-auto rounded-lg border" data-testid="sessions-overview">
        <table className="w-full text-sm"><caption className="p-2 text-left font-medium">Prochaines sessions publiées</caption>
          <thead><tr className="text-left text-muted-foreground"><th className="p-2">Dates</th><th className="p-2">Formation</th><th className="p-2 text-right">Confirmées</th><th className="p-2 text-right">En attente</th><th className="p-2 text-right">Places restantes</th><th className="p-2 text-right">Réglé / dû</th></tr></thead>
          <tbody>{upcoming.map(s => <tr key={s.id} className="border-t">
            <td className="whitespace-nowrap p-2">{s.firstAt && s.lastAt ? (dayOf(s.firstAt) === dayOf(s.lastAt) ? dayOf(s.firstAt) : `${dayOf(s.firstAt)} → ${dayOf(s.lastAt)}`) : "—"}</td>
            <td className="p-2">{s.title}</td><td className="p-2 text-right">{s.confirmed} / {s.capacity}</td><td className="p-2 text-right">{s.pending ?? 0}</td>
            <td className="p-2 text-right">{(s.remaining ?? 0) === 0 ? <strong>Complet</strong> : s.remaining}</td>
            <td className="p-2 text-right">{money(s.paidCents)} / {money(s.dueCents)}</td></tr>)}</tbody></table></div>;
    })()}
    <ul className="space-y-3">{sessions.data?.map(s => <li key={s.id} className="space-y-2 rounded-lg border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h3 className="font-semibold">{s.title} · {sessionStates[s.status]}</h3><p className="text-sm text-muted-foreground">{s.confirmed} / {s.capacity} confirmés · {s.pending ?? 0} en attente · {(s.remaining ?? 0) === 0 ? "complet" : `${s.remaining} place(s) restante(s)`} · {s.location}</p></div>
        {!["cancelled", "completed"].includes(s.status) && <Button size="sm" variant="outline" onClick={() => setEdit(s.id)}>Modifier</Button>}
      </div><SlotList slots={s.slots} />
    </li>)}</ul>
  </section>;
}
