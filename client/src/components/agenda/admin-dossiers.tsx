import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { DossierDetail } from "@shared/agenda";
import { trainingStates, rentalStates, fundingModes, formatParis, shortSpaceName } from "@shared/agenda";
import type { Training, Space } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Choice, ErrorText } from "./forms";
import { Dossier } from "./dossier";
import { agendaAdmin, agendaTeam } from "./admin-sessions";

type Row = { id: string; snapshot: DossierDetail["snapshot"]; status: string; funding: string | null; createdAt: string; reference: string; name: string };
export function AgendaDossiers({ admin = true }: { admin?: boolean }) {
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");
  const [id, setId] = useState("");
  const [session, setSession] = useState("");
  const [funding, setFunding] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const rentals = kind === "rental";
  const params = new URLSearchParams({ ...(kind && { kind }), page: String(page), ...(status && { status }), ...(id && { id }),
    ...(!rentals && session && { session }), ...(!rentals && funding && { funding }) });
  const rows = useQuery<{ rows: Row[]; more: boolean }>({ queryKey: [`${agendaTeam}/dossiers?${params}`], staleTime: 0, refetchInterval: 30_000 });
  const trainings = useQuery<Training[]>({ queryKey: ["/api/trainings"] });
  const spaces = useQuery<Space[]>({ queryKey: ["/api/spaces"] });
  const sessions = useQuery<{ id: string; title: string; trainingId: number; slots: { start: string }[] }[]>({ queryKey: [`${agendaAdmin}/sessions`], enabled: admin && kind === "training" });
  const statuses: Record<string, string> = rentals ? rentalStates : kind ? trainingStates : { ...trainingStates, ...rentalStates };
  const resetPage = (set: (value: string) => void) => (value: string) => { set(value); setPage(0); setSelected(null); };
  return <section className="space-y-4">
    <h2 className="font-serif text-xl font-bold">Demandes de formation et de location</h2>
    <div className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-3">
      <Choice id="agenda-admin-kind" label="Type de demande" value={kind} change={v => {
        setKind(v); setStatus(""); setId(""); setSession(""); setFunding(""); setPage(0); setSelected(null);
      }} items={[["", "Tous types"], ["training", "Inscriptions"], ["interest", "Intérêt pour les dates"], ["rental", "Locations"]]} />
      <Choice id="agenda-admin-resource" label={rentals ? "Espace" : "Formation"} value={id} change={v => { resetPage(setId)(v); setSession(""); }}
        items={rentals ? (spaces.data ?? []).map(s => [String(s.id), shortSpaceName(s.name)]) : (trainings.data ?? []).map(t => [String(t.id), t.title])} placeholder="Tous" />
      <Choice id="agenda-admin-status" label="État" value={status} change={resetPage(setStatus)} items={Object.entries(statuses)} placeholder="Tous" />
      {kind === "training" && admin && <Choice id="agenda-admin-session" label="Session" value={session} change={resetPage(setSession)}
        items={(sessions.data ?? []).filter(s => !id || String(s.trainingId) === id).map(s => [s.id, `${s.title} · ${formatParis(s.slots[0].start, "date")}`])} placeholder="Toutes" />}
      {!rentals && <Choice id="agenda-admin-funding" label="Financement souhaité" value={funding} change={resetPage(setFunding)}
        items={Object.entries(fundingModes)} placeholder="Tous" />}
    </div>
    <ErrorText error={rows.error || trainings.error || spaces.error || sessions.error} />
    {rows.isPending && <p role="status">Chargement…</p>}
    {rows.data?.rows.length === 0 && <p>Aucune demande ne correspond à ces filtres.</p>}
    <div className="grid gap-4 lg:grid-cols-[minmax(12rem,1fr)_minmax(0,2fr)]">
      <div className="space-y-2">
        {rows.data?.rows.map(row => <button key={row.id} type="button" aria-pressed={selected === row.id}
          className="block w-full rounded-md border bg-card p-3 text-left aria-pressed:border-primary aria-pressed:bg-primary/10" onClick={() => setSelected(row.id)}>
          <strong>{rentals ? shortSpaceName(row.snapshot.title) : row.snapshot.title}</strong><br /><span className="text-sm">{row.name} · Demande : {statuses[row.status]}</span>
          <br /><span className="break-words text-xs text-muted-foreground">{row.reference} · {formatParis(row.createdAt, "date")}</span>
        </button>)}
        <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={page === 0} onClick={() => { setPage(page - 1); setSelected(null); }}>Précédent</Button>
          <Button size="sm" variant="outline" disabled={!rows.data?.more} onClick={() => { setPage(page + 1); setSelected(null); }}>Suivant</Button></div>
      </div>
      {selected && <Dossier key={selected} threadId={selected} team withLink={admin} />}
    </div>
  </section>;
}
