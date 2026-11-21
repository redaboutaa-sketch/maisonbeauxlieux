import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReviewStatus } from "@shared/reviews";
import { supportApi } from "@/lib/support-api";
import { ErrorText } from "@/components/agenda/forms";
import { Button } from "@/components/ui/button";

export function OwnReview({ threadId }: { threadId: string }) {
  const key = `/api/avis/mes-experiences/${threadId}`;
  const cache = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const summary = useQuery({ queryKey: [key], staleTime: 0, queryFn: () => supportApi<{ review: { status: ReviewStatus; consent: boolean } | null }>(key) });
  const change = useMutation({
    mutationFn: () => supportApi(`${key}/retrait`, "POST", {}),
    onSuccess: async () => {
      await cache.invalidateQueries({ predicate: q => q.queryKey[0] === key || /^\/api\/avis(?:\?|$)/.test(String(q.queryKey[0])) });
      setConfirm(false);
    },
  });
  const review = summary.data?.review;
  if (!review && !summary.isError) return null;
  return <section aria-label="Votre avis" className="space-y-3 rounded-lg border bg-card p-4 text-sm">
    <strong>Votre avis sur cette expérience</strong>
    <ErrorText error={summary.error || change.error} />
    {review && (review.status === "withdrawn" ? <p role="status">Votre autorisation a été retirée. L’avis n’est plus public et ne pourra pas être republié.</p>
      : !review.consent ? <p>Cet avis reste interne, sans autorisation de publication.</p>
      : confirm ? <div className="space-y-2">
        <p>Le retrait est définitif. L’avis restera interne.</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={change.isPending} onClick={() => change.mutate()}>Confirmer le retrait</Button>
          <Button size="sm" variant="outline" disabled={change.isPending} onClick={() => setConfirm(false)}>Annuler</Button>
        </div>
      </div> : <div><Button size="sm" variant="outline" onClick={() => setConfirm(true)}>Retirer mon autorisation de publication</Button></div>)}
  </section>;
}
