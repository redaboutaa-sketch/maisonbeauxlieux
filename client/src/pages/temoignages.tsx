import { useQuery } from "@tanstack/react-query";
import { Link, useSearch } from "wouter";
import { reviewApiKey, reviewPageLocation, type PublicReviews } from "@shared/reviews";
import { ErrorText, RequestShell } from "@/components/agenda/forms";
import { ReviewCard } from "@/components/reviews/public-reviews";

export default function Temoignages() {
  const search = new URLSearchParams(useSearch());
  const { kind, page } = reviewPageLocation(search);
  const query = useQuery<PublicReviews>({ queryKey: [reviewApiKey(kind, undefined, page)], staleTime: 0 });
  const scope = kind === "training" ? "les formations" : kind === "rental" ? "les locations" : "les formations et les locations";
  const pageLink = (n: number) => `/temoignages?${new URLSearchParams({ ...(kind ? { type: kind } : {}), page: String(n + 1) })}`;
  return <RequestShell heading="Témoignages" paragraph="Des retours après une formation terminée ou une location effectuée à Maison Beaux Lieux. Seuls les avis dont la publication a été autorisée apparaissent ici.">
    <nav aria-label="Filtrer les témoignages" className="flex flex-wrap gap-2">
      {([["Tous", undefined], ["Formations", "training"], ["Locations", "rental"]] as const).map(([label, value]) =>
        <Link key={label} href={value ? `/temoignages?type=${value}` : "/temoignages"} aria-current={kind === value ? "page" : undefined}
          className={`rounded-md border px-3 py-2 text-sm font-medium ${kind === value ? "bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}>{label}</Link>)}
    </nav>
    {query.isPending && <p role="status" className="text-sm">Chargement des témoignages…</p>}
    <ErrorText error={query.error} />
    {query.data && query.data.count === 0 && <p className="rounded-lg border bg-card p-5 text-muted-foreground">Aucun témoignage publié pour le moment{kind ? ` sur ${scope}` : ""}.</p>}
    {query.data && query.data.count > 0 && <>
      <p className="text-sm">Moyenne de <strong>{query.data.average?.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} sur 5</strong> pour {scope}, calculée sur <strong>{query.data.count} avis publié{query.data.count > 1 ? "s" : ""}</strong> dans ce périmètre.</p>
      <div className="grid gap-4 sm:grid-cols-2">{query.data.rows.map(review => <ReviewCard key={review.id} review={review} />)}</div>
      <nav aria-label="Pages de témoignages" className="flex justify-between gap-4 text-sm font-medium">
        <span>{page > 0 && <Link className="text-primary underline" href={pageLink(page - 1)}>Page précédente</Link>}</span>
        {query.data.count > (page + 1) * 12 && <Link className="text-primary underline" href={pageLink(page + 1)}>Page suivante</Link>}
      </nav>
    </>}
  </RequestShell>;
}
