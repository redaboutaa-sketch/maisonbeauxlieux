import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { dateKey, formulas, formatParis, parisLocal, shortSpaceName, type Schedule, type Slot } from "@shared/agenda";
import type { Space } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { supportApi } from "@/lib/support-api";
import { Choice, Dates, ErrorText, Field } from "./forms";
import { agendaAdmin, invalidateAgenda } from "./admin-sessions";

const days = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"].map((d, i) => [String(i), d] as const);
const emptySchedule: Schedule = { capacity: null, before: null, after: null, lead: null, openings: [], appointmentDays: [], rates: [], reason: "" };
const num = (v: string) => v === "" ? null : Number(v);
const emptySlot = { start: "", end: "" };
const addDays = (date: string, count: number) => new Date(Date.parse(`${date}T12:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);
const labels = { training: "Formation", rental: "Location confirmée", block: "Blocage", closure: "Fermeture", legacy: "Occupation historique" } as const;
type Plan = {
  rooms: { id: number; name: string; active: boolean }[];
  entries: { id: string; spaceId: number; type: keyof typeof labels; start: string; end: string; note?: string; before?: number; after?: number }[];
};

export function PolicyEditor({ roomId, init }: { roomId: string; init: Schedule | null }) {
  const cache = useQueryClient();
  const [data, setData] = useState<Schedule>(init ? { ...init, reason: "" } : emptySchedule);
  const update = (patch: Partial<Schedule>) => setData({ ...data, ...patch });
  const save = useMutation({
    mutationFn: () => supportApi(`${agendaAdmin}/rooms/${roomId}`, "PUT", data),
    onSuccess: () => { invalidateAgenda(cache); setData(current => ({ ...current, reason: "" })); },
  });
  return <form className="space-y-4" onSubmit={e => { e.preventDefault(); if (!save.isPending) save.mutate(); }}>
    <p className="text-sm text-muted-foreground">Ne reprenez pas les horaires généraux sans validation de cet espace. Sans plage ni capacité validée, le public voit « Disponibilité à confirmer ». Les prix continuent de venir du catalogue.</p>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Field id="policy-capacity" label="Capacité totale (toutes les personnes présentes)" value={data.capacity ?? ""} change={v => update({ capacity: v ? Number(v) : null })} type="number" min={1} max={200} />
      <Field id="policy-before" label="Préparation (min) · vide = à compléter" value={data.before ?? ""} change={v => update({ before: num(v) })} type="number" min={0} max={10080} />
      <Field id="policy-after" label="Nettoyage (min) · vide = à compléter" value={data.after ?? ""} change={v => update({ after: num(v) })} type="number" min={0} max={10080} />
      <Field id="policy-lead" label="Délai minimum (min) · vide = à compléter" value={data.lead ?? ""} change={v => update({ lead: num(v) })} type="number" min={0} max={10080} />
      <Field id="policy-training-seats" label="Formations : places apprenant max (intervenant·e·s en plus) · vide = capacité totale" value={data.trainingSeats ?? ""} change={v => update({ trainingSeats: v ? Number(v) : undefined })} type="number" min={1} max={50} />
    </div>
    <p className="text-sm text-muted-foreground">Un champ vide reste « à compléter » : il n’est jamais compté comme zéro, et la disponibilité en ligne reste « à confirmer » tant qu’il manque.</p>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={data.edgeMargins === false} onChange={e => update({ edgeMargins: e.target.checked ? false : undefined })} />
      Horaires d’ouverture = temps client : préparation et nettoyage seulement entre deux occupations (pas à l’ouverture ni à la fermeture)</label>
    <fieldset className="space-y-1"><legend className="font-medium">Jours sur rendez-vous uniquement</legend>
      <div className="flex flex-wrap gap-3">{days.map(([value, label]) => <label key={value} className="flex items-center gap-1 text-sm">
        <input type="checkbox" checked={data.appointmentDays?.includes(Number(value)) ?? false}
          onChange={e => update({ appointmentDays: e.target.checked ? [...(data.appointmentDays ?? []), Number(value)].sort() : (data.appointmentDays ?? []).filter(d => d !== Number(value)) })} />{label}</label>)}</div>
      <p className="text-sm text-muted-foreground">Ces jours-là, les demandes sont reçues mais jamais réservées automatiquement : l’équipe propose un créneau validé.</p>
    </fieldset>
    <fieldset className="space-y-2"><legend className="font-medium">Plages hebdomadaires validées</legend>
      {data.openings.map((opening, i) => {
        const edit = (p: Partial<typeof opening>) => update({ openings: data.openings.map((row, j) => j === i ? { ...row, ...p } : row) });
        return <div key={i} className="grid items-end gap-2 rounded border p-2 sm:grid-cols-4">
          <Choice id={`opening-day-${i}`} label="Jour" value={String(opening.day)} change={v => edit({ day: Number(v) })} items={days} />
          <Field id={`opening-start-${i}`} label="Ouverture *" type="time" required value={opening.start} change={v => edit({ start: v })} />
          <Field id={`opening-end-${i}`} label="Fermeture *" type="time" required value={opening.end} change={v => edit({ end: v })} />
          <Button type="button" size="sm" variant="outline" onClick={() => update({ openings: data.openings.filter((_r, j) => j !== i) })}>Retirer</Button>
        </div>;
      })}
      <Button type="button" variant="outline" size="sm" disabled={data.openings.length >= 42}
        onClick={() => update({ openings: [...data.openings, { day: 1, start: "", end: "" }] })}>Ajouter une plage</Button>
    </fieldset>
    <fieldset className="space-y-2" data-testid="policy-seats"><legend className="font-medium">Postes individuels (espace partagé)</legend>
      <p className="text-sm text-muted-foreground">Le tarif horaire du catalogue devient un tarif « par poste ». Indiquez le nombre réel de postes (jamais estimé d’après une photographie). L’ouverture de la réservation par poste exige aussi la décision de la direction « Réservation par poste ».</p>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(data.seats)} onChange={e => update({ seats: e.target.checked ? { unit: "poste", count: null, open: false } : undefined })} />Tarif par poste individuel</label>
      {data.seats && <div className="grid gap-3 sm:grid-cols-2">
        <Field id="policy-seat-count" label="Nombre réel de postes (vide : à confirmer)" type="number" min={1} max={20} value={data.seats.count ?? ""}
          change={v => update({ seats: { ...data.seats!, count: v ? Number(v) : null, open: v ? data.seats!.open : false } })} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={data.seats.count == null} checked={data.seats.open} onChange={e => update({ seats: { ...data.seats!, open: e.target.checked } })} />
          Réservations simultanées par poste ouvertes (dans la limite des postes)</label>
      </div>}
    </fieldset>
    <fieldset className="space-y-2"><legend className="font-medium">Bornes des formules tarifaires validées</legend>
      <p className="text-sm text-muted-foreground">Durées de location (temps client, marges exclues). Aucun prix horaire n’est calculé sans offre horaire publiée : la location à l’heure se règle par forfait ou sur tarif validé. Une offre de lancement est traitée séparément, sans remise automatique.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="policy-start-step" label="Pas des heures de début (min)" type="number" min={1} max={60} value={data.startStep ?? ""} change={v => update({ startStep: v ? Number(v) : undefined })} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(data.hourlyOffer)} onChange={e => update({ hourlyOffer: e.target.checked })} />Offre horaire publiée au catalogue</label>
      </div>
      {data.rates.map((rate, i) => {
        const edit = (p: Partial<typeof rate>) => update({ rates: data.rates.map((row, j) => j === i ? { ...row, ...p } : row) });
        return <div key={i} className="grid items-end gap-2 rounded border p-2 sm:grid-cols-5">
          <Choice id={`rate-formula-${i}`} label="Formule" value={rate.formula} change={v => edit({ formula: v as typeof rate.formula })} items={Object.entries(formulas)} />
          <Field id={`rate-min-${i}`} label="Minimum (min) *" type="number" min={1} max={1440} required value={rate.min || ""} change={v => edit({ min: Number(v) })} />
          <Field id={`rate-max-${i}`} label="Maximum (min) *" type="number" min={1} max={1440} required value={rate.max || ""} change={v => edit({ max: Number(v) })} />
          <Field id={`rate-step-${i}`} label="Pas au-delà du minimum (min)" type="number" min={1} max={1440} value={rate.step ?? ""} change={v => edit({ step: v ? Number(v) : undefined })} />
          <Button type="button" size="sm" variant="outline" onClick={() => update({ rates: data.rates.filter((_r, j) => j !== i) })}>Retirer</Button>
        </div>;
      })}
      <Button type="button" variant="outline" size="sm" disabled={data.rates.length >= 3} onClick={() => {
        const formula = (Object.keys(formulas) as (keyof typeof formulas)[]).find(f => !data.rates.some(r => r.formula === f));
        if (formula) update({ rates: [...data.rates, { formula, min: 0, max: 0 }] });
      }}>Ajouter une règle</Button>
    </fieldset>
    <Field id="policy-reason" label="Validation métier ou motif du changement *" required value={data.reason} change={v => update({ reason: v })} maxLength={400} />
    <ErrorText error={save.error} /><Button type="submit" size="sm" disabled={save.isPending}>Enregistrer les règles</Button>
    {save.isSuccess && <p className="text-sm" role="status">Règles enregistrées.</p>}
  </form>;
}
export function BlockForm({ rooms, open = false }: { rooms: Space[]; open?: boolean }) {
  const cache = useQueryClient();
  const [slot, setSlot] = useState<Slot>(emptySlot);
  const [spaceId, setSpace] = useState("");
  const [type, setType] = useState("block");
  const [reason, setReason] = useState("");
  const save = useMutation({ mutationFn: () => supportApi(`${agendaAdmin}/blocks`, "POST", { spaceId: Number(spaceId), slot, type, reason }),
    onSuccess: () => { invalidateAgenda(cache); setSlot(emptySlot); setReason(""); } });
  return <details className="rounded-lg border bg-card p-4" open={open}>
    <summary className="font-medium">Ajouter un blocage ou une fermeture</summary>
    <form className="mt-3 space-y-3" onSubmit={e => { e.preventDefault(); if (!save.isPending) save.mutate(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Choice id="block-room" label="Espace *" value={spaceId} change={setSpace} items={rooms.map(r => [String(r.id), shortSpaceName(r.name)])} placeholder="Choisir" required />
        <Choice id="block-type" label="Type" value={type} change={setType} items={[["block", "Blocage"], ["closure", "Fermeture"]]} />
      </div>
      <Dates slot={slot} setSlot={setSlot} prefix="block" />
      <Field id="block-reason" label="Motif interne *" required value={reason} change={setReason} maxLength={400} />
      <ErrorText error={save.error} /><Button size="sm" type="submit" disabled={save.isPending}>Enregistrer</Button>
      {save.isSuccess && <p className="text-sm" role="status">Créneau bloqué.</p>}
    </form>
  </details>;
}

function Release({ id }: { id: string }) {
  const cache = useQueryClient();
  const [reason, setReason] = useState("");
  const release = useMutation({ mutationFn: () => supportApi(`${agendaAdmin}/blocks/${id}/release`, "POST", { reason }),
    onSuccess: () => invalidateAgenda(cache) });
  return <details><summary className="text-sm font-medium">Libérer le blocage</summary>
    <form className="mt-2 space-y-2" onSubmit={e => { e.preventDefault(); if (!release.isPending) release.mutate(); }}>
      <Field id={`unblock-${id}`} label="Motif *" value={reason} change={setReason} maxLength={400} required />
      <Button type="submit" size="sm" variant="outline" disabled={release.isPending}>Confirmer la libération</Button><ErrorText error={release.error} />
    </form>
  </details>;
}
export function AgendaPlanning() {
  const [day, setDay] = useState(() => parisLocal(new Date()).slice(0, 10));
  const [length, setLength] = useState("7");
  const [filterRoom, setFilterRoom] = useState("");
  const [policyRoom, setPolicyRoom] = useState("");
  const to = addDays(day, Number(length));
  const search = new URLSearchParams({ from: day, to, ...(filterRoom && { space: filterRoom }) });
  const query = useQuery<Plan>({ queryKey: [`${agendaAdmin}/planning?${search}`], staleTime: 0 });
  const spaces = useQuery<Space[]>({ queryKey: ["/api/spaces"] });
  const policy = useQuery<{ policy: Schedule | null }>({ queryKey: [`${agendaAdmin}/rooms/${policyRoom}`], enabled: Boolean(policyRoom), staleTime: 0 });
  const items = (spaces.data ?? []).map(s => [String(s.id), shortSpaceName(s.name)] as const);
  return <section className="space-y-4">
    <h2 className="font-serif text-xl font-bold">Planning partagé des espaces</h2>
    <p className="text-sm text-muted-foreground">Formations publiées, locations confirmées, blocages, fermetures et occupations historiques. Les demandes en attente ne bloquent pas de place.</p>
    <div className="grid gap-3 rounded-lg border p-4 sm:grid-cols-3">
      <Field id="plan-day" label="Afficher à partir du" type="date" value={day} change={v => { if (dateKey.safeParse(v).success) setDay(v); }} />
      <Choice id="plan-duration" label="Vue" value={length} change={setLength} items={[["1", "Jour"], ["7", "Semaine"]]} />
      <Choice id="plan-space" label="Espace" value={filterRoom} change={setFilterRoom} items={items} placeholder="Tous" />
      <div className="flex flex-wrap gap-2 sm:col-span-3">
        <Button size="sm" variant="outline" onClick={() => setDay(addDays(day, -Number(length)))}>Période précédente</Button>
        <Button size="sm" variant="outline" onClick={() => setDay(addDays(day, Number(length)))}>Période suivante</Button>
      </div>
    </div>
    <ErrorText error={query.error || spaces.error} />
    {query.isPending && <p role="status">Chargement du planning…</p>}
    {query.data?.entries.length === 0 && <p>Aucune occupation enregistrée sur cette période. Cela ne valide pas les plages d’ouverture.</p>}
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{query.data?.entries.map(entry => <li key={entry.id} className="space-y-2 rounded-lg border bg-card p-3">
      <h3 className="font-semibold">{shortSpaceName(query.data?.rooms.find(room => room.id === entry.spaceId)?.name ?? "")} · {labels[entry.type]}</h3>
      <p className="text-sm">{formatParis(entry.start)} → {formatParis(entry.end)}</p>
      {Boolean(entry.before || entry.after) && <p className="text-xs text-muted-foreground">Marges : {entry.before ?? 0} min avant / {entry.after ?? 0} min après</p>}
      {entry.note && <p className="text-sm">{entry.note}</p>}
      {(entry.type === "block" || entry.type === "closure") && <Release id={entry.id} />}
    </li>)}</ul>
    <BlockForm rooms={spaces.data ?? []} />
    <details className="rounded-lg border p-4">
      <summary className="font-medium">Configurer les règles d’un espace</summary>
      <div className="mt-3 space-y-3">
        <Choice id="rules-space" label="Espace à configurer" value={policyRoom} change={setPolicyRoom} items={items} placeholder="Choisir" />
        <ErrorText error={policy.error} />{policyRoom && policy.isPending && <p role="status">Chargement des règles…</p>}
        {policyRoom && policy.data && <PolicyEditor key={policyRoom} roomId={policyRoom} init={policy.data.policy} />}
      </div>
    </details>
  </section>;
}
