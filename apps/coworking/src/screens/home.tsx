import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, ChevronRight, Clock, LayoutGrid, User } from "lucide-react";
import { endpoints } from "../api";
import { useMe, useSearch } from "../lib";
import { DatePicker, DurationPicker, SpacePicker, searchSummary } from "../pickers";
import { ErrorBox, icon, Logo, Shell, Skeleton, SpaceCard } from "../ui";

export function useCatalog() {
  return useQuery({ queryKey: ["catalog"], queryFn: endpoints.catalog, staleTime: 60_000 });
}

export function SearchPanel({ onSearch }: { onSearch: () => void }) {
  const { search, setSearch } = useSearch();
  const catalog = useCatalog();
  const [open, setOpen] = useState<"date" | "space" | "duration" | null>(null);
  const spaces = catalog.data ?? [];
  const spaceName = search.spaceId ? spaces.find(s => s.id === search.spaceId)?.name ?? null : search.date || search.formula ? "Tous les espaces" : null;
  const missing = !search.date ? "date" : !search.formula ? "duration" : null;
  return <>
    <div className="panel" role="group" aria-label="Recherche de disponibilités">
      <button type="button" className="search-row" onClick={() => setOpen("date")} aria-haspopup="dialog" aria-label={`Quelle date ? ${searchSummary.date(search) ?? "non choisie"}`}>
        <CalendarDays {...icon} aria-hidden />{searchSummary.date(search) ? <span className="value">{searchSummary.date(search)}</span> : <span className="label">Quelle date ?</span>}<ChevronRight size={20} aria-hidden />
      </button>
      <button type="button" className="search-row" onClick={() => setOpen("space")} aria-haspopup="dialog" disabled={!spaces.length} aria-label={`Quel espace ? ${spaceName ?? "tous les espaces"}`}>
        <LayoutGrid {...icon} aria-hidden />{spaceName ? <span className="value">{spaceName}</span> : <span className="label">Quel espace ?</span>}<ChevronRight size={20} aria-hidden />
      </button>
      <button type="button" className="search-row" onClick={() => setOpen("duration")} aria-haspopup="dialog" disabled={!spaces.length} aria-label={`Quelle durée ? ${searchSummary.duration(search) ?? "non choisie"}`}>
        <Clock {...icon} aria-hidden />{searchSummary.duration(search) ? <span className="value">{searchSummary.duration(search)}</span> : <span className="label">Quelle durée ?</span>}<ChevronRight size={20} aria-hidden />
      </button>
    </div>
    <button type="button" className="btn btn-primary btn-block" style={{ marginTop: 16 }} onClick={() => missing ? setOpen(missing) : onSearch()}>Rechercher</button>
    {open === "date" && <DatePicker value={search.date} onPick={date => setSearch({ date })} onClose={() => setOpen(null)}
      appointmentDays={(search.spaceId ? spaces.filter(s => s.id === search.spaceId) : spaces).flatMap(s => s.appointmentDays)} />}
    {open === "space" && <SpacePicker spaces={spaces} value={search.spaceId} onPick={spaceId => setSearch({ spaceId })} onClose={() => setOpen(null)} />}
    {open === "duration" && <DurationPicker spaces={spaces} value={search} onPick={v => setSearch(v)} onClose={() => setOpen(null)} />}
  </>;
}

export function Home() {
  const me = useMe();
  const catalog = useCatalog();
  const [, navigate] = useLocation();
  const first = me.data?.firstName?.trim();
  return <Shell>
    <div className="topbar mobile-only">
      <span />
      <Link href="/" className="brand" aria-label="Maison Beaux Lieux, accueil"><Logo height={64} /></Link>
      <Link href="/compte" className="icon-btn" aria-label={me.data ? "Mon compte" : "Se connecter ou créer un compte"}><User {...icon} /></Link>
    </div>
    <div className="home-grid">
      <section className="search-col" aria-labelledby="hello">
        <h1 id="hello" className="h1" style={{ marginTop: 8 }}>{me.data ? `Bonjour${first ? ` ${first}` : ""}` : "Bienvenue"}</h1>
        <p className="lead">Réservez votre espace beauté</p>
        <div style={{ marginTop: 20 }}><SearchPanel onSearch={() => navigate("/recherche")} /></div>
      </section>
      <section aria-labelledby="nos-espaces" className="spaces-col">
        <div className="row between" style={{ margin: "28px 0 12px" }}>
          <h2 id="nos-espaces" className="h2">Nos espaces</h2>
          <Link href="/espaces" className="btn-text">Voir tout</Link>
        </div>
        {catalog.isLoading ? <div className="cards"><Skeleton height={250} count={4} /></div>
          : catalog.error ? <ErrorBox error={catalog.error} retry={() => catalog.refetch()} />
          : catalog.data!.length === 0 ? <p className="muted">Aucun espace n’est proposé pour le moment.</p>
          : <div className="cards">{catalog.data!.map(space => <SpaceCard key={space.id} space={space} />)}</div>}
      </section>
    </div>
  </Shell>;
}
