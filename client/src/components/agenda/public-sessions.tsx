import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { ArrowUpRight, Bell, CalendarDays, MapPin } from "lucide-react";
import { calendarHref, enrollmentHref, formatParis, parisLocal, type PublicSession } from "@shared/agenda";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorText } from "./forms";
import { emitAudience } from "@/lib/audience";
import { TRAINING_SESSION_DISPLAY_LIMIT } from "@shared/seo";

export const availabilityLabels = { open: "Places disponibles", waitlist: "Complet", closed: "Inscriptions closes", cancelled: "Annulée" } as const;
/** Dates d'une session sans horaire (décision du 13/12/2026) : « lundi 4 janvier 2027 » ou « du … au … ». */
export function sessionDates(session: Pick<PublicSession, "slots" | "firstDay" | "lastDay">) {
  const days = session.firstDay ? [session.firstDay, session.lastDay ?? session.firstDay] : [session.slots[0]?.start, session.slots[session.slots.length - 1]?.start].map(d => d && parisLocal(d).slice(0, 10));
  const f = (d: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${d}T12:00:00Z`));
  if (!days[0]) return "Dates à annoncer";
  return days[0] === days[1] ? f(days[0]!) : `Du ${f(days[0]!)} au ${f(days[1]!)}`;
}
export function SessionCard({ session }: { session: PublicSession }) {
  const open = session.availability === "open";
  return <li className="space-y-3 rounded-lg border bg-card p-4">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <Link href={`/formations/${session.slug}`} className="font-serif text-lg font-bold hover:underline">{session.title}</Link>
      <Badge variant={open ? "secondary" : "outline"}>{open ? `${session.seats} place${session.seats > 1 ? "s" : ""}` : availabilityLabels[session.availability]}</Badge>
    </div>
    <p className="flex items-start gap-2 text-sm text-muted-foreground"><MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{session.location}{session.trainer && ` · ${session.trainer}`}</p>
    <p className="flex items-start gap-2 text-sm"><CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />{sessionDates(session)}{session.days && session.days > 1 ? ` · ${session.days} jours` : ""}</p>
    {session.variant && <p className="text-sm">Variante : {session.variant}</p>}
    {session.deadline && session.availability !== "cancelled" && <p className="text-sm text-muted-foreground">Clôture : {formatParis(session.deadline)}</p>}
    {open && <Button size="sm" asChild><Link href={enrollmentHref(session.trainingId, session.id)} onClick={() => emitAudience("select_session", {
      trainingId: session.trainingId, sessionId: session.id, placement: window.location.pathname === "/calendrier" ? "calendar" : "next_sessions",
    })}>Demander une inscription</Link></Button>}
  </li>;
}
export function UpcomingSessions({ trainingId, slug, variant }: { trainingId?: number; slug?: string; variant?: "home" }) {
  const path = trainingId ? `/api/agenda/training/${trainingId}` : "/api/agenda/calendar?upcoming=1";
  const sessions = useQuery<PublicSession[]>({ queryKey: [path], staleTime: 0 });
  const isEmpty = sessions.data?.length === 0;
  const listing = Boolean(sessions.data?.length) && <ul className={`grid gap-3 ${variant === "home" ? "md:grid-cols-2" : "sm:grid-cols-2"}`}>{sessions.data?.slice(0, trainingId ? TRAINING_SESSION_DISPLAY_LIMIT : 2).map(s => <SessionCard key={s.id} session={s} />)}</ul>;

  if (variant === "home") return (
    <section aria-labelledby="home-sessions-title" data-testid="home-sessions" className="rounded-2xl border border-[#e6d9cc] bg-[#fffcf8] p-5 shadow-sm shadow-[#543c29]/5 sm:p-7">
      <div className={`flex flex-col gap-5 ${isEmpty ? "lg:flex-row lg:items-center lg:justify-between" : ""}`}>
        <div className="flex min-w-0 items-start gap-3 sm:items-center sm:gap-4">
          <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#efe1d4] text-[#875442] sm:h-12 sm:w-12"><CalendarDays className="h-5 w-5" /></span>
          <div>
            <h2 id="home-sessions-title" className="font-sans text-lg font-semibold leading-snug text-[#362820] sm:text-xl">Prochaines sessions</h2>
            {isEmpty && <p className="mt-1 max-w-md text-sm leading-relaxed text-[#67534a]">Les nouvelles dates seront affichées ici dès leur publication.</p>}
            {sessions.isPending && <p role="status" className="mt-1 text-sm text-[#67534a]">Chargement des sessions…</p>}
          </div>
        </div>
        {sessions.isError && <ErrorText error={sessions.error} />}
        {listing}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap lg:shrink-0">
          <Button asChild className="h-auto min-h-11 whitespace-normal bg-[#875442] px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-[#704332]">
            <Link href={calendarHref(slug)} data-testid="home-sessions-calendar" aria-label="Voir le calendrier des formations">Voir le calendrier <ArrowUpRight aria-hidden="true" /></Link>
          </Button>
          {isEmpty && <Button asChild variant="outline" className="h-auto min-h-11 whitespace-normal [--button-outline:#deccbd] bg-transparent px-4 py-2.5 text-center text-sm font-semibold text-[#744937] hover:bg-[#f6ede4]">
            <Link href={enrollmentHref(trainingId)} data-testid="home-sessions-interest"><Bell aria-hidden="true" /> Être informé des prochaines dates</Link>
          </Button>}
        </div>
      </div>
    </section>
  );
  return <section className="space-y-4" aria-label="Prochaines sessions">
    <h2 className="font-serif text-xl font-bold">Prochaines sessions</h2>
    {sessions.isPending && <p role="status" className="text-sm text-muted-foreground">Chargement des sessions…</p>}
    <ErrorText error={sessions.error} />
    {isEmpty && <p className="text-sm text-muted-foreground">Les prochaines dates seront annoncées prochainement.</p>}
    {listing}
    <div className="flex flex-wrap items-center gap-4">
      <Link href={calendarHref(slug)} className="text-sm font-medium underline">Voir le calendrier des formations</Link>
      {isEmpty && <Link href={enrollmentHref(trainingId)} className="text-sm font-medium underline">Être informé des prochaines dates</Link>}
    </div>
  </section>;
}
