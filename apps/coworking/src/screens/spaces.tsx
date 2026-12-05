import { useState } from "react";
import { useFavorites } from "../lib";
import { ErrorBox, Notice, PageHead, Shell, Skeleton, SpaceCard } from "../ui";
import { useCatalog } from "./home";

export function Spaces() {
  const catalog = useCatalog();
  const fav = useFavorites();
  const [only, setOnly] = useState(false);
  const rows = (catalog.data ?? []).filter(s => !only || fav.ids.includes(s.id));
  return <Shell><PageHead title="Espaces" />
    <div className="segmented" role="tablist" aria-label="Filtrer les espaces" style={{ maxWidth: 420 }}>
      <button type="button" role="tab" aria-selected={!only} onClick={() => setOnly(false)}>Tous</button>
      <button type="button" role="tab" aria-selected={only} onClick={() => setOnly(true)}>Favoris{fav.ids.length ? ` (${fav.ids.length})` : ""}</button>
    </div>
    {!fav.logged && only && <p className="help" style={{ marginTop: 10 }}>Favoris enregistrés sur cet appareil. Connectez-vous pour les retrouver sur le site, le téléphone et l’ordinateur.</p>}
    <div style={{ marginTop: 16 }}>
      {catalog.isLoading ? <div className="cards"><Skeleton height={250} count={6} /></div>
        : catalog.error ? <ErrorBox error={catalog.error} retry={() => catalog.refetch()} />
        : rows.length === 0 ? <Notice tone="neutral">{only ? "Aucun favori pour le moment : touchez le cœur d’un espace pour l’ajouter." : "Aucun espace n’est proposé pour le moment."}</Notice>
        : <div className="cards">{rows.map(space => <SpaceCard key={space.id} space={space} />)}</div>}
    </div>
  </Shell>;
}
