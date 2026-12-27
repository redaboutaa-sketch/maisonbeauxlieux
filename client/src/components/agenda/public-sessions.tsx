import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { CalendarDays, MapPin } from "lucide-react";
import { calendarHref, enrollmentHref, formatParis, parisLocal, type PublicSession } from "@shared/agenda";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorText } from "./forms";
import { CenteredTitle, primaryButton, secondaryButton } from "@/components/premium";
import { euros } from "@/lib/tarifs";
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
    {open && <Button className="h-11" asChild><Link href={enrollmentHref(session.trainingId, session.id)} onClick={() => emitAudience("select_session", {
      trainingId: session.trainingId, sessionId: session.id, placement: window.location.pathname === "/calendrier" ? "calendar" : "next_sessions",
    })}>Demander une inscription</Link></Button>}
  </li>;
}
export function UpcomingSessions({ trainingId, slug, variant }: { trainingId?: number; slug?: string; variant?: "home" }) {
  const path = trainingId ? `/api/agenda/training/${trainingId}` : "/api/agenda/calendar?upcoming=1";
  const sessions = useQuery<PublicSession[]>({ queryKey: [path], staleTime: 0 });
  const isEmpty = sessions.data?.length === 0;
  const listing = Boolean(sessions.data?.length) && <ul className="grid gap-3 sm:grid-cols-2">{sessions.data?.slice(0, trainingId ? TRAINING_SESSION_DISPLAY_LIMIT : 2).map(s => <SessionCard key={s.id} session={s} />)}</ul>;

  if (variant === "home") {
    // Sessions à venir publiées dans l'agenda ; les sessions annulées ne sont pas mises en avant.
    const rows = (sessions.data ?? []).filter(s => s.availability !== "cancelled").slice(0, 5);
    return <section aria-labelledby="home-sessions-title" data-testid="home-sessions">
      <CenteredTitle id="home-sessions-title">Prochaines sessions</CenteredTitle>
      {sessions.isPending && <p role="status" className="mt-6 text-center text-mbl-body">Chargement des sessions…</p>}
      {sessions.isError && <ErrorText error={sessions.error} />}
      {isEmpty && <p className="mt-6 text-center text-mbl-body">Les nouvelles dates seront affichées ici dès leur publication.</p>}
      {rows.length > 0 && <ul className="mt-8 divide-y divide-mbl-beige border-y border-mbl-beige">
        {rows.map(s => {
          const open = s.availability === "open";
          return <li key={s.id} className="grid items-center gap-x-6 gap-y-2 py-4 md:grid-cols-[1.35fr_1.25fr_auto_9.5rem]" data-testid="home-session">
            <div><Link href={`/formations/${s.slug}`} className="font-serif text-[1.45rem] font-semibold leading-tight text-mbl-ink hover:text-mbl-gold-dark">{s.title}</Link>
              <p className="text-sm text-mbl-body">{[s.duration !== "À définir" && s.duration, s.variant].filter(Boolean).join(" · ")}</p></div>
            <p className="text-sm font-semibold text-mbl-ink">{sessionDates(s)}</p>
            <p className="text-sm text-mbl-body md:min-w-[8.5rem] md:text-right">{s.price && <strong className="block text-base text-mbl-ink">{s.priceFrom ? "Dès " : ""}{euros(s.price)} TTC</strong>}{open ? `${s.seats} place${s.seats > 1 ? "s" : ""} disponible${s.seats > 1 ? "s" : ""}` : availabilityLabels[s.availability]}</p>
            <Link href={open ? enrollmentHref(s.trainingId, s.id) : `/formations/${s.slug}`} onClick={() => { if (open) emitAudience("select_session", { trainingId: s.trainingId, sessionId: s.id, placement: "next_sessions" }); }}
              aria-label={open ? `S’inscrire : ${s.title}, ${sessionDates(s)}` : `Voir la formation ${s.title}`} className={open ? `${primaryButton} !px-4` : `${secondaryButton} !px-4`}>{open ? "S’inscrire" : "Voir la fiche"}</Link>
          </li>;
        })}
      </ul>}
      <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
        <Link href={calendarHref(slug)} className={secondaryButton} data-testid="home-sessions-calendar">Consulter tout le calendrier</Link>
        {isEmpty && <Link href={enrollmentHref(trainingId)} className={primaryButton} data-testid="home-sessions-interest">Être informé des prochaines dates</Link>}
      </div>
    </section>;
  }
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
