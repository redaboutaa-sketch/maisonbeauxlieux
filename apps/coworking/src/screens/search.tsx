import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { endpoints } from "../api";
import { durationLabel, euro, formulaNames, hmToLabel, useSearch } from "../lib";
import { searchSummary } from "../pickers";
import { ErrorBox, Notice, PageHead, Shell, Skeleton, SpaceCard } from "../ui";
import { SearchPanel, useCatalog } from "./home";

export function Results() {
  const { search } = useSearch();
  const catalog = useCatalog();
  const ready = Boolean(search.date && search.formula);
  const result = useQuery({
    queryKey: ["availability", search.date, search.formula, search.minutes, search.spaceId],
    queryFn: () => endpoints.availability({ date: search.date!, formula: search.formula!, minutes: search.formula === "hour" ? search.minutes ?? undefined : undefined, space: search.spaceId ?? undefined }),
    enabled: ready, staleTime: 30_000,
  });
  const rows = result.data?.results ?? [];
  const open = rows.filter(r => r.status === "open");
  const others = rows.filter(r => r.status !== "open");
  const byId = new Map((catalog.data ?? []).map(s => [s.id, s]));
  return <Shell>
    <PageHead title="Disponibilités" back="/" />
    <details className="panel" style={{ padding: "4px 14px", marginBottom: 18 }}>
      <summary style={{ minHeight: 48, display: "flex", alignItems: "center", cursor: "pointer", fontWeight: 600 }}>
        {searchSummary.date(search) ?? "Choisir une date"} · {searchSummary.duration(search) ?? "Choisir une durée"}
      </summary>
      <div style={{ padding: "8px 0 14px" }}><SearchPanel onSearch={() => result.refetch()} /></div>
    </details>
    {!ready ? <Notice>Choisissez une date et une durée pour voir les espaces disponibles.</Notice>
      : result.isLoading || catalog.isLoading ? <div className="cards"><Skeleton height={260} count={4} /></div>
      : result.error ? <ErrorBox error={result.error} retry={() => result.refetch()} />
      : <>
        <p className="muted small" aria-live="polite">{open.length ? `${open.length} espace${open.length > 1 ? "s" : ""} disponible${open.length > 1 ? "s" : ""}` : "Aucun espace disponible"} · {formulaNames[search.formula!]}{search.minutes ? ` (${durationLabel(search.minutes)})` : ""}. Disponibilité indicative, vérifiée à nouveau par l’équipe avant confirmation.</p>
        {open.length === 0 && <Notice tone="neutral">
          {others.some(o => o.status === "appointment") ? "Ce jour est sur rendez-vous : envoyez une demande depuis la fiche d’un espace ou contactez l’équipe."
            : others.every(o => o.status === "closed") ? "La Maison Beaux Lieux est fermée ce jour-là. Essayez une autre date."
            : "Aucun espace n’est libre pour cette date et cette durée. Essayez une autre date ou une autre durée."}
        </Notice>}
        <div className="cards" style={{ marginTop: 12 }}>
          {open.map(r => {
            const space = byId.get(r.spaceId);
            if (!space) return null;
            // Tarif unitaire du catalogue (HT ou TTC selon le régime servi) ; le montant du créneau, lui, est le total TTC à régler.
            const format = space.formats.find(f => f.formula === search.formula && f.price != null);
            return <SpaceCard key={r.spaceId} space={space} href={`/espaces/${space.slug}`}
              price={format ? { value: format.price, formula: format.formula, taxes: format.taxes } : null}
              note={<span className="small" style={{ color: "var(--success)", fontWeight: 600 }}>{r.starts.length} début{r.starts.length > 1 ? "s" : ""} possible{r.starts.length > 1 ? "s" : ""} · dès {hmToLabel(r.starts[0])}
                {r.price != null && <span data-testid="search-total" style={{ display: "block", color: "var(--text)", fontWeight: 500 }}>Total {search.formula === "hour" && r.minutes ? durationLabel(r.minutes) : formulaNames[search.formula!].toLowerCase()} : {euro(r.price)} TTC</span>}</span>} />;
          })}
        </div>
        {others.length > 0 && open.length > 0 && <p className="small muted" style={{ marginTop: 18 }}>
          Non disponibles ce jour-là : {others.map(o => byId.get(o.spaceId)?.name).filter(Boolean).join(", ")}. <Link href="/espaces">Voir tous les espaces</Link>
        </p>}
      </>}
  </Shell>;
}
