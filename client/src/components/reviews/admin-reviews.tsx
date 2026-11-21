import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { reviewDate, reviewReasons, type ReviewAdminRow, type ReviewAuditEvent, type ReviewDecision, type ReviewStatus } from "@shared/reviews";
import { Button } from "@/components/ui/button";
import { Area, Choice, ErrorText } from "@/components/agenda/forms";
import { supportApi } from "@/lib/support-api";

const labels: Record<ReviewStatus, string> = {
  pending: "En attente de modération", internal: "Interne, sans autorisation", published: "Publié", hidden: "Masqué", withdrawn: "Autorisation retirée",
};
const root = "/api/admin/avis";
type ReviewAdminList = { rows: ReviewAdminRow[]; hasMore: boolean; invitationsEnabled: boolean };

function Report({ row, close }: { row: ReviewAdminRow; close: () => void }) {
  const cache = useQueryClient();
  const detail = useQuery({ queryKey: [`${root}/${row.id}`], queryFn: () => supportApi<{ row: ReviewAdminRow; events: ReviewAuditEvent[] }>(`${root}/${row.id}`), staleTime: 0 });
  const [action, setAction] = useState<ReviewDecision["action"]>();
  const [reason, setReason] = useState<ReviewDecision["reason"]>();
  const [note, setNote] = useState("");
  const [feedback, setFeedback] = useState("");
  const current = detail.data?.row;
  const change = useMutation({
    mutationFn: (data: ReviewDecision) => supportApi(`${root}/${row.id}`, "PATCH", data),
    onSuccess: async () => {
      setFeedback("Décision enregistrée.");
      setAction(undefined);
      setReason(undefined);
      setNote("");
      await cache.invalidateQueries({ predicate: q => String(q.queryKey[0]).startsWith(root) || /^\/api\/avis(?:\?|$)/.test(String(q.queryKey[0])) });
    },
    onError: async () => { await detail.refetch(); },
  });
  const actions: [ReviewDecision["action"], string][] = current && current.status !== "withdrawn" ? [
    ...(current.consent && current.status !== "published" ? [["publish", "Publier"] as const] : []),
    ...(current.status !== "hidden" && current.status !== "internal" ? [["hide", "Masquer"] as const] : []),
    ...(current.consent ? [["withdraw", "Enregistrer le retrait demandé"] as const] : []),
  ].map(([value, label]) => [value, label]) : [];
  const reasons = Object.entries(reviewReasons).filter(([key]) => action === "publish" ? key === "policy"
    : action === "withdraw" ? key === "withdrawal" : key !== "policy" && key !== "withdrawal");
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!action || !reason || !current || change.isPending) return;
    setFeedback("");
    change.mutate({ action, reason, note, version: current.version });
  }
  return <section className="space-y-4 rounded-lg border bg-card p-4 sm:p-6" aria-label="Détail de l’avis">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-serif text-xl font-bold">Avis original · {row.reference}</h3>
      <Button type="button" variant="outline" size="sm" onClick={close}>Fermer</Button></div>
    {detail.isPending && <p role="status">Chargement de l’avis…</p>}
    <ErrorText error={detail.error} />
    {current && <>
      <p className="text-sm">{current.note}/5 · {current.displayName}{current.profession ? ` · ${current.profession}` : ""} · {reviewDate(current.createdAt)}</p>
      <p className="text-sm">{current.title} · {reviewDate(current.experienceDate)} · {labels[current.status]}</p>
      <p className="whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-4 text-sm">{current.comment}</p>
      <p className="text-sm"><strong>Autorisation initiale :</strong> {current.consent ? "Donnée par la personne" : "Non donnée, ne peut pas être publiée"}</p>
      {actions.length > 0 && <form onSubmit={submit} className="space-y-3">
        <Choice id="review-action" label="Décision" value={action || ""} change={value => {
          setAction((value || undefined) as typeof action); setReason(undefined); setFeedback(""); change.reset();
        }} items={actions} placeholder="Choisir une décision" />
        {action && <>
          <Choice id="review-reason" label="Motif obligatoire" value={reason || ""} change={value => setReason((value || undefined) as typeof reason)}
            items={reasons} placeholder="Choisir le motif" required />
          <Area id="review-admin-note" label="Précision interne (500 caractères maximum)" value={note} change={v => setNote(v.slice(0, 500))} />
          <Button type="submit" disabled={!reason || change.isPending}>Enregistrer la décision</Button>
        </>}
      </form>}
      {feedback && <p role="status" className="text-sm">{feedback}</p>}
      <ErrorText error={change.error} />
      <details>
        <summary className="cursor-pointer font-medium">Historique de modération</summary>
        {detail.data?.events.length ? <ol className="mt-3 space-y-2 text-sm">{detail.data.events.map(event => <li key={event.id} className="break-words">
          {reviewDate(event.createdAt)} · {labels[event.from]} → {labels[event.to]} · {reviewReasons[event.reason]} · Compte n°{event.actorId}
          {event.note && <span className="block text-muted-foreground">{event.note}</span>}
        </li>)}</ol> : <p className="mt-2 text-sm text-muted-foreground">Aucune décision enregistrée.</p>}
      </details>
    </>}
  </section>;
}

export function AdminReviews() {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<ReviewAdminRow>();
  const list = useQuery({ queryKey: [`${root}?${new URLSearchParams({ page: String(page), ...(status ? { status } : {}) })}`],
    queryFn: ({ queryKey }) => supportApi<ReviewAdminList>(queryKey[0]), staleTime: 0 });
  return <div className="space-y-5">
    <h2 className="font-serif text-2xl font-bold">Avis et témoignages</h2>
    {list.data && <p className="rounded-md border bg-card p-4 text-sm">{list.data.invitationsEnabled
      ? "L’envoi automatique est configuré pour chaque dossier réellement terminé."
      : "Envoi des invitations non activé : les expériences éligibles sont mises en attente sans envoyer d’e-mail."}</p>}
    <p className="max-w-3xl text-sm text-muted-foreground">Relisez l’original : publiez uniquement avec autorisation, sans coordonnées ni propos illicites. Ne modifiez pas le texte et n’écartez pas un avis en raison d’une note basse. Un retrait demandé est définitif.</p>
    <Link className="inline-block text-sm font-medium text-primary underline" href="/temoignages">Voir la page des témoignages</Link>
    <div className="max-w-xs"><Choice id="review-status" label="État de l’avis" value={status} change={v => { setStatus(v); setPage(0); setSelected(undefined); }}
      items={Object.entries(labels)} placeholder="Tous les avis" /></div>
    {list.isPending && <p role="status">Chargement des avis…</p>}
    <ErrorText error={list.error} />
    {list.data?.rows.length === 0 && <p className="rounded-lg border p-5 text-sm text-muted-foreground">Aucun avis dans cette liste.</p>}
    {list.data?.rows.map(row => <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
      <span className="min-w-0 break-words text-sm"><strong>{row.displayName}</strong> · {row.note}/5 · {row.title}<br /><span className="text-muted-foreground">{labels[row.status]} · {row.reference}</span></span>
      <Button variant="outline" size="sm" onClick={() => setSelected(row)}>Consulter l’original</Button>
    </div>)}
    {selected && <Report key={selected.id} row={selected} close={() => setSelected(undefined)} />}
    {(page > 0 || list.data?.hasMore) && <div className="flex gap-3">
      {page > 0 && <Button variant="outline" onClick={() => setPage(p => p - 1)}>Page précédente</Button>}
      {list.data?.hasMore && <Button variant="outline" onClick={() => setPage(p => p + 1)}>Page suivante</Button>}
    </div>}
  </div>;
}
