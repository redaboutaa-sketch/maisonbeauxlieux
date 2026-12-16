import { shortSpaceName } from "@shared/agenda";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { supportApi, supportDate, supportError } from "@/lib/support-api";
import { categories, statuses, type RequestKind, type SupportCategory, type SupportContext, type SupportStatus } from "@shared/support";
import { Dossier } from "@/components/agenda/dossier";
import { OwnReview } from "@/components/reviews/own-review";
import type { ClientPayment } from "@shared/coworking";

const euroCents = (c: number) => (c / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
export type ThreadSummary = {
  id: string; reference: string; kind: RequestKind; category: SupportCategory; status: SupportStatus; subject: string;
  context: SupportContext; createdAt: string; updatedAt: string; unread: number; unreadThrough: number | null;
  name?: string; email?: string; assigneeId?: number | null;
  /** Client : statut de paiement calculé par le serveur (même libellé que l'application). */
  payment?: ClientPayment | null;
};
export type ThreadList = { rows: ThreadSummary[]; hasMore: boolean; unread: number; unreadThreads?: number };
export type Message = { id: number; author: "client" | "team" | "note"; authorName: string | null; body: string; createdAt: string };
export type MailJob = { id: string; kind: string; status: string; errorKind: string | null; createdAt: string; sentAt: string | null; attempts: number };
export type Thread = ThreadSummary & {
  messages: Message[]; older: number | null; phone?: string | null; mail?: MailJob[];
  history: { id: number; action: "created" | "status" | "assignment" | "claimed" | "converted"; from: string | null; to: string | null; at: string; actorName?: string | null; actorLastName?: string | null }[];
};

export function StateText({ loading, error, onRetry }: { loading: boolean; error: unknown; onRetry: () => void }) {
  if (loading) return <p role="status" className="text-sm text-muted-foreground">Chargement…</p>;
  if (!error) return null;
  return <div className="space-y-2"><p role="alert" className="text-sm text-destructive">{supportError(error, "Impossible de charger les données.")}</p>
    <Button variant="outline" size="sm" onClick={onRetry}>Réessayer</Button>
  </div>;
}

export function ThreadRows({ rows, selected, onSelect, reviewThreshold }: {
  rows: ThreadSummary[]; selected: string | null; onSelect: (id: string) => void; reviewThreshold?: number | null;
}) {
  return (
    <ul className="space-y-2">
      {rows.map(row => <li key={row.id}>
        <button type="button" onClick={() => onSelect(row.id)} aria-pressed={selected === row.id}
          className="w-full rounded-lg border bg-background p-3 text-left hover:bg-muted/70 aria-pressed:border-primary aria-pressed:bg-muted focus-visible:outline focus-visible:outline-primary">
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span className="min-w-0 break-words font-medium">{row.subject}</span>
            {row.unread > 0 && <Badge title={`${row.unread} notification(s) technique(s) non lue(s)`}>Nouveau message</Badge>}
          </span>
          <span className="mt-1 block break-words text-xs text-muted-foreground">
            {row.name && `${row.name} · `}{row.reference} · {categories[row.category]} · Conversation : {statuses[row.status]}
            {reviewThreshold != null && row.status === "archived" && Date.parse(row.updatedAt) <= reviewThreshold && " · Conservation à vérifier"}
          </span>
          {row.payment && <span className="mt-1 block text-xs" data-testid="thread-payment"><strong>Paiement :</strong> {row.payment.label}
            {row.payment.remainingCents > 0 ? ` · reste ${euroCents(row.payment.remainingCents)}` : row.payment.paidCents > 0 && !row.payment.refundedCents ? ` · ${euroCents(row.payment.paidCents)} réglés` : ""}
            {row.payment.eligible && row.payment.remainingCents > 0 ? " · payable en ligne" : ""}</span>}
          <span className="mt-1 block text-xs text-muted-foreground">{supportDate(row.updatedAt)}</span>
        </button>
      </li>)}
    </ul>
  );
}

export function PageButtons({ page, setPage, hasMore }: { page: number; setPage: (page: number) => void; hasMore: boolean }) {
  if (page === 0 && !hasMore) return null;
  return <nav aria-label="Pages des conversations" className="flex flex-wrap items-center gap-2">
    <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>Précédente</Button>
    <span className="text-sm">Page {page + 1}</span>
    <Button size="sm" variant="outline" disabled={!hasMore} onClick={() => setPage(page + 1)}>Suivante</Button>
  </nav>;
}

export function ReplyForm({ endpoint, note, onSent }: { endpoint: string; note?: boolean; onSent: () => void }) {
  const [message, setMessage] = useState("");
  const submission = useRef<{ body: string; key: string }>();
  const running = useRef(false);
  const reply = useMutation({
    mutationFn: async (body: string) => {
      if (submission.current?.body !== body) submission.current = { body, key: crypto.randomUUID() };
      await supportApi(endpoint, "POST", { message: body, key: submission.current.key });
    },
    onSuccess: () => { setMessage(""); submission.current = undefined; onSent(); },
    onSettled: () => { running.current = false; },
  });
  const field = note ? "support-note" : "support-reply";
  return <form
    className={note ? "space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-slate-900" : "space-y-2"}
    onSubmit={e => { e.preventDefault(); if (!running.current && message.trim()) { running.current = true; reply.mutate(message.trim()); } }}
  >
    <Label htmlFor={field}>{note ? "Note interne (invisible au client)" : "Votre réponse"}</Label>
    <Textarea id={field} value={message} onChange={e => setMessage(e.target.value)} rows={3}
      maxLength={4000} required disabled={reply.isPending} />
    {reply.isError && <p role="alert" className="text-sm text-destructive">{supportError(reply.error)}</p>}
    {reply.isSuccess && !message && <p role="status" className="text-sm">{note ? "Note enregistrée." : "Réponse enregistrée."}</p>}
    <Button size="sm" type="submit" disabled={reply.isPending || !message.trim()} variant={note ? "outline" : "default"}>
      {reply.isPending ? "Enregistrement…" : note ? "Ajouter la note interne" : "Envoyer la réponse"}
    </Button>
  </form>;
}

export function Conversation({ thread, base, team, listKey, compact = false }: {
  thread: Thread; base: string; team?: boolean; listKey: readonly unknown[];
  /** Intégrée dans la fiche du planning : sans en-tête ni dossier (déjà affichés par la fiche). */
  compact?: boolean;
}) {
  const cache = useQueryClient();
  const [olderMessages, setOlderMessages] = useState<Message[]>([]);
  const [cursor, setCursor] = useState<number | null>();
  const mark = useMutation({
    mutationFn: (through: number) => supportApi(`${base}/${thread.id}/read`, "POST", { through }),
    onSuccess: () => {
      cache.invalidateQueries({ queryKey: listKey });
      cache.invalidateQueries({ queryKey: [base, thread.id] });
    },
  });
  useEffect(() => {
    if (thread.unreadThrough) mark.mutate(thread.unreadThrough);
    // Only mark the last visible notification; new notifications may arrive concurrently.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [thread.id, thread.unreadThrough]);

  const loadOlder = useMutation({
    mutationFn: (before: number) => supportApi<Thread>(`${base}/${thread.id}?before=${before}`),
    onSuccess: data => {
      setOlderMessages(previous => [...data.messages, ...previous]);
      setCursor(data.older);
    },
  });
  const before = cursor === undefined ? thread.older : cursor;
  const messages = Array.from(new Map([...olderMessages, ...thread.messages].map(m => [m.id, m])).values()).sort((a, b) => a.id - b.id);
  const refresh = () => {
    cache.invalidateQueries({ queryKey: [base, thread.id] });
    cache.invalidateQueries({ queryKey: listKey });
  };

  return <section className="min-w-0 space-y-4" aria-label="Conversation">
    {!compact && <div className="space-y-1">
      <h3 className="break-words font-serif text-xl font-bold">{thread.subject}</h3>
      <p className="break-words text-sm text-muted-foreground">{thread.reference} · {categories[thread.category]} · Conversation : {statuses[thread.status]}</p>
      {thread.context.label && <p className="break-words text-sm">Concerne : <strong>{thread.context.spaceId ? shortSpaceName(thread.context.label) : thread.context.label}</strong></p>}
      {team && <p className="break-words text-sm">{thread.name} · {thread.email}{thread.phone ? ` · ${thread.phone}` : ""}</p>}
    </div>}
    {!compact && thread.kind !== "question" && <Dossier threadId={thread.id} team={Boolean(team)} />}
    {!team && thread.kind !== "question" && <OwnReview key={thread.id} threadId={thread.id} />}
    {before && <Button size="sm" variant="outline" disabled={loadOlder.isPending} onClick={() => loadOlder.mutate(before)}>Voir les messages précédents</Button>}
    {loadOlder.isError && <p role="alert" className="text-sm text-destructive">{supportError(loadOlder.error)}</p>}
    <ol className="space-y-3" aria-label="Messages chronologiques">
      {messages.filter(message => message.author !== "note").map(message => <li key={message.id} className="rounded-lg border bg-background p-3">
        <p className="flex flex-wrap justify-between gap-1 text-xs text-muted-foreground">
          <strong>{message.author === "client" ? team ? "Client" : "Vous" : message.authorName ? `${message.authorName} · Équipe` : "Équipe Maison Beaux Lieux"}</strong>
          <time dateTime={message.createdAt}>{supportDate(message.createdAt)}</time>
        </p>
        <p className="mt-2 whitespace-pre-wrap break-words text-sm">{message.body}</p>
      </li>)}
    </ol>
    {thread.status === "archived"
      ? <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">Cette conversation est archivée et ne reçoit plus de réponse.</p>
      : <ReplyForm endpoint={`${base}/${thread.id}/reply`} onSent={refresh} />}
    {team && <details className="space-y-3 rounded-lg border p-3">
      <summary className="cursor-pointer font-medium">Notes internes · jamais visibles au client</summary>
      <ul className="space-y-2">
        {messages.filter(message => message.author === "note").map(message => <li key={message.id} className="rounded-md bg-muted p-3 text-sm">
          <p className="mb-1 text-xs text-muted-foreground">{message.authorName || "Équipe"} · {supportDate(message.createdAt)}</p>
          <p className="whitespace-pre-wrap break-words">{message.body}</p>
        </li>)}
      </ul>
      <ReplyForm endpoint={`${base}/${thread.id}/note`} note onSent={refresh} />
    </details>}
    {thread.history.length > 0 && <details className="space-y-2 rounded-lg border p-3 text-sm">
      <summary className="cursor-pointer font-medium">Historique du dossier</summary>
      <ul className="space-y-1 text-muted-foreground">
        {thread.history.map(event => <li key={event.id}>
          {supportDate(event.at)} · {event.action === "status" ? statuses[event.to as SupportStatus]
            : event.action === "created" ? "Demande reçue" : event.action === "claimed" ? "Rattachée au compte client"
              : event.action === "converted" ? "Question convertie en demande de location"
              : event.to ? `Attribuée au membre n°${event.to}` : "Attribution retirée"}
          {event.actorName && ` · ${event.actorName}${event.actorLastName ? ` ${event.actorLastName}` : ""}`}
        </li>)}
      </ul>
    </details>}
  </section>;
}
