import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { CalendarDays, MapPin } from "lucide-react";
import { calendarHref, enrollmentHref, formatParis, type PublicSession } from "@shared/agenda";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorText } from "./forms";
import { emitAudience } from "@/lib/audience";
import { TRAINING_SESSION_DISPLAY_LIMIT } from "@shared/seo";

export const availabilityLabels = { open: "Places disponibles", waitlist: "Complet · Liste d’attente", closed: "Inscriptions closes", cancelled: "Annulée" } as const;
export function SessionCard({ session }: { session: PublicSession }) {
  const open = session.availability === "open";
  return <li className="space-y-3 rounded-lg border bg-card p-4">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <Link href={`/formations/${session.slug}`} className="font-serif text-lg font-bold hover:underline">{session.title}</Link>
      <Badge variant={open ? "secondary" : "outline"}>{open ? `${session.seats} place${session.seats > 1 ? "s" : ""}` : availabilityLabels[session.availability]}</Badge>
    </div>
    <p className="flex items-start gap-2 text-sm text-muted-foreground"><MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{session.location}{session.trainer && ` · ${session.trainer}`}</p>
    <ul className="space-y-1">
      {session.slots.map(slot => <li key={slot.start} className="flex items-start gap-2 text-sm"><CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />{formatParis(slot.start)} → {formatParis(slot.end)}</li>)}
    </ul>
    {session.variant && <p className="text-sm">Variante : {session.variant}</p>}
    {session.deadline && session.availability !== "cancelled" && <p className="text-sm text-muted-foreground">Clôture : {formatParis(session.deadline)}</p>}
    {(open || session.availability === "waitlist") && <Button size="sm" asChild><Link href={enrollmentHref(session.trainingId, session.id)} onClick={() => emitAudience("select_session", {
      trainingId: session.trainingId, sessionId: session.id, placement: window.location.pathname === "/calendrier" ? "calendar" : "next_sessions",
    })}>{open ? "Demander une inscription" : "Demander la liste d’attente"}</Link></Button>}
  </li>;
}
export function UpcomingSessions({ trainingId, slug }: { trainingId?: number; slug?: string }) {
  const path = trainingId ? `/api/agenda/training/${trainingId}` : "/api/agenda/calendar?upcoming=1";
  const sessions = useQuery<PublicSession[]>({ queryKey: [path], staleTime: 0 });
  return <section className="space-y-4" aria-label="Prochaines sessions">
    <h2 className="font-serif text-xl font-bold">Prochaines sessions</h2>
    {sessions.isPending && <p role="status" className="text-sm text-muted-foreground">Chargement des sessions…</p>}
    <ErrorText error={sessions.error} />
    {sessions.data?.length === 0 && <p className="text-sm text-muted-foreground">Les prochaines dates seront annoncées prochainement.</p>}
    {Boolean(sessions.data?.length) && <ul className="grid gap-3 sm:grid-cols-2">{sessions.data?.slice(0, trainingId ? TRAINING_SESSION_DISPLAY_LIMIT : 2).map(s => <SessionCard key={s.id} session={s} />)}</ul>}
    <div className="flex flex-wrap items-center gap-4">
      <Link href={calendarHref(slug)} className="text-sm font-medium underline">Voir le calendrier des formations</Link>
      {sessions.data?.length === 0 && <Link href={enrollmentHref(trainingId)} className="text-sm font-medium underline">Être informé des prochaines dates</Link>}
    </div>
  </section>;
}
