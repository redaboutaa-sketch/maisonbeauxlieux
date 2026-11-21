import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fundingModes, rentalStates, trainingStates } from "@shared/agenda";
import { statuses } from "@shared/support";
import { indicatorKinds, type IndicatorOptions, type IndicatorResult, type IndicatorKind } from "@shared/indicators";
import { measureNames } from "@shared/measurement";
import { ErrorText } from "./agenda/forms";

const labels: Record<string, string> = { ...trainingStates, ...rentalStates, ...statuses };
const fundingLabels: Record<string, string> = fundingModes;
const formats = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const rate = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1, style: "percent" });
const parisDay = new Intl.DateTimeFormat("fr-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Europe/Paris" });
const input = "block min-h-10 w-full min-w-0 rounded-md border bg-background p-2 text-sm focus-visible:outline focus-visible:outline-primary";
const defaults = () => {
  const today = Object.fromEntries(parisDay.formatToParts(new Date()).map(part => [part.type, part.value]));
  const end = `${today.year}-${today.month}-${today.day}`;
  const start = new Date(Date.parse(`${end}T12:00:00Z`) - 29 * 86400_000).toISOString().slice(0, 10);
  return { start, end, training: "", space: "" };
};

function Figures({ rows, empty = "Aucune donnée dans ce périmètre." }: { rows: [string, number | string][]; empty?: string }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return <dl className="divide-y rounded-lg border">
    {rows.map(([label, value]) => <div key={label} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
      <dt className="min-w-0 break-words">{label}</dt><dd className="shrink-0 text-right font-medium tabular-nums">{typeof value === "number" ? formats.format(value) : value}</dd>
    </div>)}
  </dl>;
}

export function AdminIndicators() {
  const [filters, setFilters] = useState(defaults);
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value)).toString();
  const valid = filters.start && filters.end && filters.start <= filters.end;
  const options = useQuery<IndicatorOptions>({ queryKey: ["/api/admin/indicateurs/options"], staleTime: 0 });
  const totals = useQuery<IndicatorResult>({ queryKey: [`/api/admin/indicateurs?${query}`], enabled: !!valid, staleTime: 0 });
  const totalsData = totals.data;

  return <section className="space-y-6 pb-8">
    <header className="space-y-2">
      <h2 className="font-serif text-2xl font-bold">Indicateurs métier</h2>
      <p className="max-w-3xl text-sm text-muted-foreground">Les données viennent des demandes enregistrées, même lorsque la mesure d’audience est refusée. Un dossier compte une fois, pas une personne unique. Les anciens formulaires et réservations sans historique de transitions sont exclus.</p>
    </header>
    <fieldset className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-4">
      <legend className="px-1 font-medium">Filtres · dates incluses, heure de Paris</legend>
      <label className="min-w-0 text-sm">Du <input className={input} type="date" value={filters.start} max={filters.end} onChange={e => setFilters({ ...filters, start: e.target.value })} /></label>
      <label className="min-w-0 text-sm">Au <input className={input} type="date" value={filters.end} min={filters.start} onChange={e => setFilters({ ...filters, end: e.target.value })} /></label>
      <label className="min-w-0 text-sm">Formation <select className={input} value={filters.training} onChange={e => setFilters({ ...filters, training: e.target.value })}>
        <option value="">Toutes les formations</option>{options.data?.trainings.map(item => <option value={item.id} key={item.id}>{item.title}</option>)}
      </select></label>
      <label className="min-w-0 text-sm">Espace <select className={input} value={filters.space} onChange={e => setFilters({ ...filters, space: e.target.value })}>
        <option value="">Tous les espaces</option>{options.data?.spaces.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
      </select></label>
    </fieldset>
    <ErrorText error={options.error || totals.error} />
    {!valid && <p role="status">Choisissez des dates dans l’ordre chronologique.</p>}
    {valid && totals.isPending && <p role="status">Calcul des indicateurs…</p>}
    {valid && totalsData && <>
      <a href={`/api/admin/indicateurs.csv?${query}`} className="inline-block font-medium underline" data-testid="download-indicators">Télécharger le CSV agrégé</a>
      <div className="grid gap-4 md:grid-cols-2">
        <Metric title="Nouveaux dossiers" definition="Dossiers reçus sur la période, sans compter séparément le premier message.">
          <Figures rows={Object.entries(indicatorKinds).map(([key, name]) => [name, totalsData.created.find(group => group.kind === key)?.count ?? 0])} />
        </Metric>
        <Metric title="Statuts actuels" definition="Dernier statut des dossiers reçus sur la période, consulté aujourd’hui.">
          <Figures rows={totalsData.statuses.map(row => [`${indicatorKinds[row.kind]} · ${labels[row.status] ?? row.status}`, row.count])} />
        </Metric>
        <Metric title="Confirmations et annulations sur la période" definition="Dossiers distincts par transition enregistrée durant la période, même s’ils ont été reçus avant. Un dossier peut être confirmé puis annulé.">
          <Figures rows={totalsData.transitions.map(row => [`${indicatorKinds[row.kind]} · ${labels[row.status] ?? row.status}`, row.count])} />
        </Metric>
        <Metric title="Taux de confirmation des dossiers reçus" definition="Parmi les inscriptions en session et demandes de location reçues sur la période, part confirmée au moins une fois à ce jour, même si annulée ensuite. Contacts et demandes de prochaines dates exclus.">
          <Figures rows={(["training", "rental"] as const).map((kind: IndicatorKind) => {
            const row = totalsData.cohort.find(item => item.kind === kind);
            return [indicatorKinds[kind], row?.count ? `${row.confirmed} / ${row.count} · ${rate.format(row.confirmed / row.count)}` : "Sans dossier"];
          })} />
        </Metric>
        <Metric title="Financements souhaités" definition="Préférence déclarée à l’envoi du dossier. Ne mesure ni éligibilité ni accord.">
          <Figures rows={totalsData.funding.map(row => [fundingLabels[row.funding] ?? row.funding, row.count])} />
        </Metric>
        <Metric title="Réponses et places" definition="Délai moyen depuis la réception, hors dossiers sans réponse et hors notes internes. Places : dossiers reçus sur la période, encore confirmés sur une session publiée à venir.">
          <Figures rows={[
            ["Premières réponses humaines", totalsData.replies.answered],
            ["Délai moyen", totalsData.replies.averageMinutes === null ? "Non disponible" : `${formats.format(totalsData.replies.averageMinutes)} min`],
            ["Places confirmées à venir", totalsData.upcomingSeats],
          ]} />
        </Metric>
      </div>
      <Metric title="Parcours web mesuré (Google Analytics)" definition="Seules les actions publiques des visiteurs qui ont accepté sont mesurées. Ne comparez pas ces visites à toutes les demandes métier pour en déduire un taux global.">
        <p className="text-sm">{totalsData.webConfigured ? "Envoi configuré sur cet environnement. Les volumes du parcours web se lisent dans la propriété GA4 ; ils ne sont pas importés dans cet écran." : "Mesure non configurée. Aucun événement n’est transmis ; les indicateurs métier restent disponibles."}</p>
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">Événements autorisés</summary>
          <ul className="mt-2 flex flex-wrap gap-2">{measureNames.map(name => <li key={name} className="break-all rounded border p-1 text-xs">{name}</li>)}</ul>
        </details>
      </Metric>
    </>}
  </section>;
}

function Metric({ title, definition, children }: { title: string; definition: string; children: React.ReactNode }) {
  return <section className="min-w-0 space-y-3 rounded-lg border bg-card p-4">
    <h3 className="font-serif text-lg font-bold">{title}</h3><p className="text-sm text-muted-foreground">{definition}</p>{children}
  </section>;
}
