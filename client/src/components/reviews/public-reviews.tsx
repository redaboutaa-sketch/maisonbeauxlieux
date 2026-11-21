import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { BadgeCheck, Star } from "lucide-react";
import { reviewApiKey, reviewDate, type PublicReview, type PublicReviews, type ReviewKind } from "@shared/reviews";

export function ReviewCard({ review }: { review: PublicReview }) {
  return <article className="min-w-0 space-y-3 rounded-lg border bg-card p-5" data-testid="public-review">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="inline-flex items-center gap-1 font-semibold">
        <Star aria-hidden="true" className="size-4 text-primary" />
        <span>{review.note} sur 5</span>
      </p>
      <p className="inline-flex items-center gap-1 text-sm text-muted-foreground">
        <BadgeCheck aria-hidden="true" className="size-4 text-primary" />Expérience vérifiée
      </p>
    </div>
    <blockquote className="whitespace-pre-wrap break-words text-sm leading-relaxed">« {review.comment} »</blockquote>
    <footer className="space-y-1 text-sm">
      <p className="break-words font-semibold">{review.displayName}{review.profession ? <span className="font-normal text-muted-foreground"> · {review.profession}</span> : null}</p>
      <p className="text-muted-foreground">{review.kind === "training" ? "Formation" : "Location"} · {review.title}</p>
      <p className="text-muted-foreground">Expérience du <time dateTime={review.experienceDate}>{reviewDate(review.experienceDate)}</time></p>
    </footer>
  </article>;
}

export function ReviewExcerpt({ kind, item }: { kind?: ReviewKind; item?: number } = {}) {
  const { data } = useQuery<PublicReviews>({ queryKey: [reviewApiKey(kind, item, 0, true)], staleTime: 0 });
  if (!data?.rows.length) return null;
  return <section className="border-y bg-[#f9f6f2] py-12" aria-label="Extrait des témoignages">
    <div className="mx-auto max-w-5xl space-y-5 px-6">
      <h2 className="font-serif text-2xl font-semibold">Derniers témoignages publiés</h2>
      <p className="text-sm text-muted-foreground">Extrait des avis vérifiés{kind === "training" ? " sur cette formation" : kind === "rental" ? " sur cet espace" : ""}, du plus récent au plus ancien.</p>
      <div className="grid gap-4 md:grid-cols-3">{data.rows.map(review => <ReviewCard key={review.id} review={review} />)}</div>
      <Link className="inline-block font-medium text-primary underline" href="/temoignages">Voir les témoignages</Link>
    </div>
  </section>;
}
