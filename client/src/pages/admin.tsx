import { shortSpaceName } from "@shared/agenda";
import { useEffect, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation, useSearch, Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { AdminIndicators } from "@/components/admin-indicators";
import { AdminVisibility } from "@/components/admin-visibility";
import { AdminOffer } from "@/components/admin-offer";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/lib/auth";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  LayoutDashboard, Building2, GraduationCap, CalendarDays, Users, MessageSquare,
  TrendingUp, LogOut, CheckCircle2, XCircle, AlertTriangle, ChevronDown, ChevronUp,
  UserCheck, Clock, BarChart3, PenLine, Settings2, FileText,
} from "lucide-react";
import { AdminContentTab } from "@/components/admin-content-tab";
import { AdminDocumentsTab } from "@/components/admin-documents-tab";
import { TeamInbox } from "@/components/support/team-inbox";
import { SessionsAdmin } from "@/components/agenda/admin-sessions";
import { AdminReviews } from "@/components/reviews/admin-reviews";
import { AdminModeles } from "@/components/planning/modeles";
import { AdminElearning } from "@/components/planning/elearning";
import { SuiviCommercial } from "@/components/planning/suivi-commercial";
import { AdminShell, useSection } from "@/components/planning/shell";
import { Payments } from "@/components/planning/payments";
import { Packs } from "@/components/planning/packs";
import { PlanningHome } from "@/components/planning/home";
import { RequestsView } from "@/components/planning/requests";
import { Reservations, Spaces, TeamAccess } from "@/components/planning/sections";
import type { Overview, Permissions } from "@/components/planning/api";
import { ONLINE_PAYMENTS_ENABLED } from "@shared/payment-policy";
import { format, isFuture, isPast } from "date-fns";
import { fr } from "date-fns/locale";
import type { Space, Training, ContactMessage, User as UserType } from "@shared/schema";

type EnrichedBooking = {
  id: number;
  userId: number;
  spaceId?: number | null;
  trainingSessionId?: number | null;
  bookingType: string;
  date: string;
  startTime?: string | null;
  endTime?: string | null;
  amount: string;
  status: string;
  paymentStatus: string;
  notes?: string | null;
  createdAt: string;
  user?: { firstName: string; lastName: string; email: string };
  space?: Space;
  training?: Training;
};

type EnrichedSession = {
  id: number;
  trainingId: number;
  startDate: string;
  endDate: string;
  capacity: number;
  remainingSeats: number;
  status: string;
  training?: Training;
  participants: { bookingId: number; status: string; user?: { firstName: string; lastName: string; email: string } }[];
  bookedCount: number;
};

function statusLabel(status: string) {
  const map: Record<string, string> = {
    confirmed: "Confirmée", pending: "En attente", cancelled: "Annulée",
    refunded: "Remboursée", open: "Ouverte", closed: "Fermée", full: "Complet",
    paid: "Payé", failed: "Échoué",
  };
  return map[status] || status;
}

function statusVariant(status: string): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "confirmed": case "open": case "paid": return "default";
    case "pending": return "secondary";
    case "cancelled": case "failed": case "closed": return "destructive";
    default: return "outline";
  }
}

function bookingTypeLabel(type: string) {
  const map: Record<string, string> = {
    half_day: "Demi-journée", full_day: "Journée", "10h": "Forfait 10h",
    "30h": "Forfait 30h", "60h": "Forfait 60h", "90h": "Forfait 90h",
    training: "Formation", hour: "Heure",
  };
  return map[type] || type;
}

function DashboardOverview({
  bookings,
  messages,
  sessions,
}: {
  bookings: EnrichedBooking[];
  messages: ContactMessage[];
  sessions: EnrichedSession[];
}) {
  const now = new Date();

  const thisMonth = bookings.filter(b => {
    if (!b.date) return false;
    const d = new Date(b.date);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  });

  const activeBookings = bookings.filter(b => b.status !== "cancelled" && b.status !== "refunded");
  const cancelledBookings = bookings.filter(b => b.status === "cancelled");
  const revenue = thisMonth
    .filter(b => b.status !== "cancelled")
    .reduce((sum, b) => sum + parseFloat(b.amount), 0);

  const cancellationRate = bookings.length > 0
    ? Math.round((cancelledBookings.length / bookings.length) * 100)
    : 0;

  const upcomingBookings = bookings
    .filter(b => !!b.date && isFuture(new Date(b.date)) && b.status !== "cancelled")
    .sort((a, b) => new Date(a.date!).getTime() - new Date(b.date!).getTime())
    .slice(0, 5);

  const nearlyFullSessions = sessions.filter(
    s => s.status === "open" && s.capacity > 0 && (s.remainingSeats / s.capacity) < 0.25
  );

  const pendingBookings = bookings.filter(b => b.status === "pending");

  const stats = [
    { label: "Réservations ce mois", value: thisMonth.length, icon: CalendarDays, sub: `${thisMonth.filter(b => b.status === "confirmed").length} confirmées` },
    { label: "Chiffre d'affaires estimé", value: `${revenue.toFixed(0)}€`, icon: TrendingUp, sub: "Ce mois" },
    { label: "Réservations actives", value: activeBookings.length, icon: UserCheck, sub: `${pendingBookings.length} en attente` },
    { label: "Taux d'annulation", value: `${cancellationRate}%`, icon: BarChart3, sub: `${cancelledBookings.length} annulation${cancelledBookings.length !== 1 ? "s" : ""}` },
  ];

  return (
    <div className="space-y-8">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s, i) => (
          <Card key={i} className="border-0 shadow-md" data-testid={`card-stat-${i}`}>
            <CardContent className="p-5 flex items-start gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary/10 shrink-0 mt-0.5">
                <s.icon className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold text-foreground">{s.value}</p>
                <p className="text-xs text-muted-foreground">{s.label}</p>
                <p className="text-xs text-muted-foreground/70 mt-0.5">{s.sub}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Alerts */}
      {(pendingBookings.length > 0 || nearlyFullSessions.length > 0) && (
        <Card className="border-0 shadow-md border-l-4 border-l-amber-400">
          <CardContent className="p-5">
            <h3 className="font-semibold text-foreground mb-3 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              Alertes
            </h3>
            <div className="space-y-2">
              {pendingBookings.length > 0 && (
                <p className="text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">{pendingBookings.length}</span> réservation{pendingBookings.length !== 1 ? "s" : ""} en attente de confirmation
                </p>
              )}
              {nearlyFullSessions.map(s => (
                <p key={s.id} className="text-sm text-muted-foreground">
                  Session <span className="font-medium text-foreground">"{s.training?.title}"</span> du{" "}
                  {format(new Date(s.startDate), "d MMM", { locale: fr })} — plus que {s.remainingSeats} place{s.remainingSeats !== 1 ? "s" : ""}
                </p>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Upcoming bookings */}
      <div>
        <h3 className="font-serif text-lg font-bold text-foreground mb-4">Prochaines réservations</h3>
        {upcomingBookings.length === 0 ? (
          <p className="text-muted-foreground text-sm">Aucune réservation à venir.</p>
        ) : (
          <div className="space-y-2">
            {upcomingBookings.map(b => (
              <Card key={b.id} className="border-0 shadow-sm">
                <CardContent className="p-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <CalendarDays className="h-4 w-4 text-primary shrink-0" />
                    <div>
                      <span className="text-sm font-medium">
                        {b.date ? format(new Date(b.date), "d MMM yyyy", { locale: fr }) : "Forfait"}
                        {b.startTime ? ` · ${b.startTime}` : ""}
                      </span>
                      <p className="text-xs text-muted-foreground">
                        {b.user ? `${b.user.firstName} ${b.user.lastName}` : "—"}
                        {b.space ? ` · ${shortSpaceName(b.space.name)}` : b.training ? ` · ${b.training.title}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold">{b.amount}€</span>
                    <Badge variant={statusVariant(b.status)} className="text-xs">{statusLabel(b.status)}</Badge>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function BookingsTable({
  bookings,
  onConfirm,
  onCancel,
  confirming,
  cancelling,
}: {
  bookings: EnrichedBooking[];
  onConfirm: (id: number) => void;
  onCancel: (id: number) => void;
  confirming: boolean;
  cancelling: boolean;
}) {
  const [filter, setFilter] = useState<string>("all");

  const filtered = filter === "all"
    ? bookings
    : bookings.filter(b => b.status === filter);

  const filterOptions = [
    { value: "all", label: "Toutes" },
    { value: "pending", label: "En attente" },
    { value: "confirmed", label: "Confirmées" },
    { value: "cancelled", label: "Annulées" },
  ];

  if (bookings.length === 0) {
    return <p className="text-muted-foreground">Aucune réservation.</p>;
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2 flex-wrap">
        {filterOptions.map(opt => (
          <Button
            key={opt.value}
            size="sm"
            variant={filter === opt.value ? "default" : "outline"}
            onClick={() => setFilter(opt.value)}
            data-testid={`filter-bookings-${opt.value}`}
          >
            {opt.label}
          </Button>
        ))}
      </div>

      {/* Mobile card layout */}
      <div className="sm:hidden space-y-3">
        {filtered.map(b => (
          <Card key={b.id} className="border-0 shadow-sm" data-testid={`row-booking-${b.id}`}>
            <CardContent className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-sm text-foreground">
                    {b.user ? `${b.user.firstName} ${b.user.lastName}` : "—"}
                  </p>
                  {b.user && <p className="text-xs text-muted-foreground">{b.user.email}</p>}
                </div>
                <Badge variant={statusVariant(b.status)} className="text-xs shrink-0">{statusLabel(b.status)}</Badge>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm text-foreground">{(b.space && shortSpaceName(b.space.name)) || b.training?.title || "—"}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {b.date ? format(new Date(b.date), "d MMM yyyy", { locale: fr }) : "Forfait"}
                    {b.startTime ? ` · ${b.startTime}` : ""}
                    {" · "}
                    <span>{bookingTypeLabel(b.bookingType)}</span>
                  </p>
                </div>
                <span className="font-bold text-primary shrink-0">{b.amount}€</span>
              </div>
              {(b.status === "pending" || (b.status !== "cancelled" && b.status !== "refunded")) && (
                <div className="flex gap-2 pt-1 border-t">
                  {ONLINE_PAYMENTS_ENABLED && b.status === "pending" && (
                    <Button size="sm" variant="outline" className="flex-1 h-8 text-xs" onClick={() => onConfirm(b.id)} disabled={confirming} data-testid={`button-confirm-${b.id}`}>
                      <CheckCircle2 className="mr-1 h-3.5 w-3.5 text-primary" />
                      Confirmer
                    </Button>
                  )}
                  {b.status !== "cancelled" && b.status !== "refunded" && (
                    <Button size="sm" variant="outline" className="flex-1 h-8 text-xs" onClick={() => onCancel(b.id)} disabled={cancelling} data-testid={`button-cancel-admin-${b.id}`}>
                      <XCircle className="mr-1 h-3.5 w-3.5 text-destructive" />
                      Annuler
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Desktop table layout */}
      <div className="hidden sm:block rounded-lg border overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>ID</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Client</TableHead>
              <TableHead>Prestation</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Montant</TableHead>
              <TableHead>Statut</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map(b => (
              <TableRow key={b.id} data-testid={`row-booking-${b.id}-desktop`}>
                <TableCell className="font-mono text-xs text-muted-foreground">#{b.id}</TableCell>
                <TableCell className="whitespace-nowrap text-sm">
                  {b.date ? format(new Date(b.date), "d MMM yyyy", { locale: fr }) : "Forfait"}
                  {b.startTime && <span className="text-muted-foreground text-xs block">{b.startTime}</span>}
                </TableCell>
                <TableCell className="text-sm">
                  <div>
                    {b.user ? `${b.user.firstName} ${b.user.lastName}` : "—"}
                    {b.user && <p className="text-xs text-muted-foreground">{b.user.email}</p>}
                  </div>
                </TableCell>
                <TableCell className="text-sm max-w-[160px]">
                  {(b.space && shortSpaceName(b.space.name)) || b.training?.title || "—"}
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className="text-xs whitespace-nowrap">
                    {bookingTypeLabel(b.bookingType)}
                  </Badge>
                </TableCell>
                <TableCell className="font-bold text-sm">{b.amount}€</TableCell>
                <TableCell>
                  <Badge variant={statusVariant(b.status)} className="text-xs">{statusLabel(b.status)}</Badge>
                </TableCell>
                <TableCell>
                  <div className="flex gap-1">
                    {ONLINE_PAYMENTS_ENABLED && b.status === "pending" && (
                      <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => onConfirm(b.id)} disabled={confirming} title="Confirmer" data-testid={`button-confirm-${b.id}-desktop`}>
                        <CheckCircle2 className="h-4 w-4 text-primary" />
                      </Button>
                    )}
                    {b.status !== "cancelled" && b.status !== "refunded" && (
                      <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => onCancel(b.id)} disabled={cancelling} title="Annuler" data-testid={`button-cancel-admin-${b.id}-desktop`}>
                        <XCircle className="h-4 w-4 text-destructive" />
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function SessionsPanel({ sessions }: { sessions: EnrichedSession[] }) {
  const [expanded, setExpanded] = useState<number | null>(null);
  const now = new Date();

  const upcoming = sessions.filter(s => isFuture(new Date(s.startDate)));
  const past = sessions.filter(s => isPast(new Date(s.startDate)));

  const renderSessions = (list: EnrichedSession[], title: string) => (
    <div>
      <h3 className="font-serif text-base font-bold text-foreground mb-3">{title}</h3>
      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground mb-6">Aucune session.</p>
      ) : (
        <div className="space-y-3 mb-6">
          {list.map(s => {
            const fillRate = s.capacity > 0 ? Math.round(((s.capacity - s.remainingSeats) / s.capacity) * 100) : 0;
            const isExpanded = expanded === s.id;
            return (
              <Card key={s.id} className="border-0 shadow-sm" data-testid={`card-session-${s.id}`}>
                <CardContent className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-sm text-foreground">
                          {s.training?.title || "Formation"}
                        </span>
                        <Badge variant={statusVariant(s.status)} className="text-xs">{statusLabel(s.status)}</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        {format(new Date(s.startDate), "d MMM yyyy", { locale: fr })}
                        {" → "}
                        {format(new Date(s.endDate), "d MMM yyyy", { locale: fr })}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {s.bookedCount} / {s.capacity} inscrits · {s.remainingSeats} place{s.remainingSeats !== 1 ? "s" : ""} restante{s.remainingSeats !== 1 ? "s" : ""}
                        {" "}
                        <span className="text-primary font-medium">({fillRate}% rempli)</span>
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs"
                      onClick={() => setExpanded(isExpanded ? null : s.id)}
                      data-testid={`button-expand-session-${s.id}`}
                    >
                      Participants
                      {isExpanded ? <ChevronUp className="ml-1 h-3 w-3" /> : <ChevronDown className="ml-1 h-3 w-3" />}
                    </Button>
                  </div>

                  {isExpanded && (
                    <div className="mt-4 border-t pt-3">
                      {s.participants.length === 0 ? (
                        <p className="text-sm text-muted-foreground">Aucun participant inscrit.</p>
                      ) : (
                        <div className="space-y-2">
                          {s.participants.map(p => (
                            <div key={p.bookingId} className="flex items-center justify-between gap-2 text-sm">
                              <div className="flex items-center gap-2">
                                <Users className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                <span>
                                  {p.user ? `${p.user.firstName} ${p.user.lastName}` : "Participant inconnu"}
                                  {p.user && <span className="text-xs text-muted-foreground ml-1">— {p.user.email}</span>}
                                </span>
                              </div>
                              <Badge variant={statusVariant(p.status)} className="text-xs">{statusLabel(p.status)}</Badge>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div>
      {renderSessions(upcoming, "Sessions à venir")}
      {renderSessions(past, "Sessions passées")}
    </div>
  );
}

function CancellationsPanel({ bookings }: { bookings: EnrichedBooking[] }) {
  const cancelled = bookings
    .filter(b => b.status === "cancelled")
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const byMonth: Record<string, EnrichedBooking[]> = {};
  cancelled.forEach(b => {
    const key = b.date ? format(new Date(b.date), "MMMM yyyy", { locale: fr }) : "Forfait";
    if (!byMonth[key]) byMonth[key] = [];
    byMonth[key].push(b);
  });

  const cancellationRate = bookings.length > 0
    ? ((cancelled.length / bookings.length) * 100).toFixed(1)
    : "0";

  const spaceRate = bookings.filter(b => b.spaceId).length > 0
    ? ((cancelled.filter(b => b.spaceId).length / bookings.filter(b => b.spaceId).length) * 100).toFixed(1)
    : "0";

  const trainingRate = bookings.filter(b => b.trainingSessionId).length > 0
    ? ((cancelled.filter(b => b.trainingSessionId).length / bookings.filter(b => b.trainingSessionId).length) * 100).toFixed(1)
    : "0";

  return (
    <div className="space-y-6">
      {/* Stats */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="border-0 shadow-sm">
          <CardContent className="p-4 flex items-center gap-3">
            <XCircle className="h-8 w-8 text-destructive shrink-0" />
            <div>
              <p className="text-xl font-bold">{cancelled.length}</p>
              <p className="text-xs text-muted-foreground">Annulations totales</p>
            </div>
          </CardContent>
        </Card>
        <Card className="border-0 shadow-sm">
          <CardContent className="p-4 flex items-center gap-3">
            <BarChart3 className="h-8 w-8 text-primary shrink-0" />
            <div>
              <p className="text-xl font-bold">{cancellationRate}%</p>
              <p className="text-xs text-muted-foreground">Taux d'annulation global</p>
            </div>
          </CardContent>
        </Card>
        <Card className="border-0 shadow-sm">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground mb-1">Par type</p>
            <p className="text-sm">Espaces : <span className="font-bold">{spaceRate}%</span></p>
            <p className="text-sm">Formations : <span className="font-bold">{trainingRate}%</span></p>
          </CardContent>
        </Card>
      </div>

      {/* Cancellation list */}
      {cancelled.length === 0 ? (
        <Card className="border-0 shadow-sm">
          <CardContent className="py-10 text-center">
            <CheckCircle2 className="mx-auto h-8 w-8 text-primary/40 mb-2" />
            <p className="text-muted-foreground">Aucune annulation enregistrée</p>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Mobile cards */}
          <div className="sm:hidden space-y-3">
            {cancelled.map(b => (
              <Card key={b.id} className="border-0 shadow-sm" data-testid={`row-cancellation-${b.id}`}>
                <CardContent className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-sm text-foreground">
                        {b.user ? `${b.user.firstName} ${b.user.lastName}` : "—"}
                      </p>
                      {b.user && <p className="text-xs text-muted-foreground">{b.user.email}</p>}
                    </div>
                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                      {b.date ? format(new Date(b.date), "d MMM yyyy", { locale: fr }) : "Forfait"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm text-foreground">{(b.space && shortSpaceName(b.space.name)) || b.training?.title || "—"}</p>
                      <p className="text-xs text-muted-foreground">{bookingTypeLabel(b.bookingType)}</p>
                    </div>
                    <span className="font-bold text-destructive shrink-0">{b.amount}€</span>
                  </div>
                  {b.notes && <p className="text-xs text-muted-foreground italic">{b.notes}</p>}
                </CardContent>
              </Card>
            ))}
          </div>
          {/* Desktop table */}
          <div className="hidden sm:block rounded-lg border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date réservation</TableHead>
                  <TableHead>Client</TableHead>
                  <TableHead>Prestation</TableHead>
                  <TableHead>Montant</TableHead>
                  <TableHead>Notes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cancelled.map(b => (
                  <TableRow key={b.id} data-testid={`row-cancellation-${b.id}-desktop`}>
                    <TableCell className="whitespace-nowrap text-sm">
                      {b.date ? format(new Date(b.date), "d MMM yyyy", { locale: fr }) : "Forfait"}
                    </TableCell>
                    <TableCell className="text-sm">
                      {b.user ? `${b.user.firstName} ${b.user.lastName}` : "—"}
                      {b.user && <p className="text-xs text-muted-foreground">{b.user.email}</p>}
                    </TableCell>
                    <TableCell className="text-sm">
                      {(b.space && shortSpaceName(b.space.name)) || b.training?.title || "—"}
                      <p className="text-xs text-muted-foreground">{bookingTypeLabel(b.bookingType)}</p>
                    </TableCell>
                    <TableCell className="font-bold text-sm">{b.amount}€</TableCell>
                    <TableCell className="text-xs text-muted-foreground max-w-[160px]">
                      {b.notes || "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}

export default function Admin() {
  const [, setLocation] = useLocation();
  const search = new URLSearchParams(useSearch());
  const view = search.get("vue");
  const selectedDossier = search.get("dossier");
  const { user, isLoading: authLoading, logout } = useAuth();
  const { section, sub } = useSection();
  // Accès : administrateurs (direction) et rôles d'équipe explicites (planning, accueil).
  const { data: me, isLoading: meLoading, isError: meError } = useQuery<{ role: string; permissions: Permissions }>({
    queryKey: ["/api/team/planning/me"], enabled: Boolean(user), retry: false,
  });
  const { data: overview } = useQuery<Overview>({ queryKey: ["/api/team/planning/overview"], enabled: Boolean(me?.permissions.board), staleTime: 30_000 });
  const allowed = user?.role === "admin" || (me && me.role !== "agent");
  useEffect(() => {
    // Anciennes URL utiles : ?vue=messagerie&dossier=… → Demandes + fiche ; ?vue=indicateurs → Plus › Indicateurs.
    if (view === "messagerie") setLocation(`/admin?section=demandes${selectedDossier ? `&fiche=t:${selectedDossier}` : ""}`, { replace: true });
    else if (view === "indicateurs") setLocation("/admin?section=plus&sous=indicators", { replace: true });
  }, [view, selectedDossier, setLocation]);
  const { toast } = useToast();

  const { data: bookings = [], isLoading: bLoading } = useQuery<EnrichedBooking[]>({
    queryKey: ["/api/admin/bookings"],
    enabled: user?.role === "admin",
  });

  const { data: sessions = [], isLoading: sLoading } = useQuery<EnrichedSession[]>({
    queryKey: ["/api/admin/sessions"],
    enabled: user?.role === "admin",
  });

  const { data: spaces = [] } = useQuery<Space[]>({
    queryKey: ["/api/spaces"],
    enabled: Boolean(user),
  });

  const { data: trainings = [] } = useQuery<Training[]>({
    queryKey: ["/api/admin/trainings"],
    enabled: user?.role === "admin",
  });

  const { data: users = [] } = useQuery<Omit<UserType, "password">[]>({
    queryKey: ["/api/admin/users"],
    enabled: user?.role === "admin",
  });

  const { data: messages = [] } = useQuery<ContactMessage[]>({
    queryKey: ["/api/admin/messages"],
    enabled: user?.role === "admin",
  });

  type AdminSig = { id: number; userId: number; denomination: string; statutJuridique: string; siret: string; adressePro: string; signatoryName: string; contractSignedAt: string; rulesSignedAt: string; user: { firstName: string; lastName: string; email: string } };
  const { data: sigs = [] } = useQuery<AdminSig[]>({
    queryKey: ["/api/admin/signatures"],
    enabled: user?.role === "admin",
  });

  type PlanningSlot = { id: number; bookingId: number; spaceId: number; date: string; startTime: string; endTime: string; hours: number; status: string; notes?: string; space?: Space; user?: { firstName: string; lastName: string; email: string }; booking?: { status: string } };
  const [planningWeekOffset, setPlanningWeekOffset] = useState(0);
  const { data: planningSlots = [], isLoading: planningLoading } = useQuery<PlanningSlot[]>({
    queryKey: ["/api/admin/forfait-slots"],
    enabled: user?.role === "admin",
  });

  const confirmMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("PATCH", `/api/admin/bookings/${id}/confirm`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/bookings"] });
      toast({ title: "Réservation confirmée" });
    },
    onError: () => {
      toast({ title: "Erreur", description: "Impossible de confirmer", variant: "destructive" });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("PATCH", `/api/admin/bookings/${id}/cancel`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/bookings"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/sessions"] });
      toast({ title: "Réservation annulée" });
    },
    onError: () => {
      toast({ title: "Erreur", description: "Impossible d'annuler", variant: "destructive" });
    },
  });

  useEffect(() => {
    if (authLoading || (user && meLoading)) return;
    if (!user) setLocation("/connexion", { replace: true });
    else if (!allowed && (meError || me)) setLocation(me?.role === "agent" ? "/mon-compte?vue=equipe" : "/connexion", { replace: true });
  }, [authLoading, user, meLoading, meError, me, allowed, setLocation]);

  if (authLoading || (user && meLoading)) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
        <Skeleton className="h-10 w-48 mb-8" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (!user || !allowed || !me) return null;
  const admin = user.role === "admin";
  const tabs = { reservations: ["bookings", "cancellations", "planning"], formations: ["sessions", "modeles", "elearning", "trainings"], espaces: ["spaces"],
    clients: ["users", "messages", "documents", "signatures"], plus: ["equipe", "contenu", "reviews", "indicators", "visibilite", "overview", "inbox"] } as Record<string, string[]>;
  const legacyTab = (() => {
    const list = tabs[section];
    if (!list) return null;
    if (sub && list.includes(sub)) return admin || ["sessions", "modeles", "elearning", "equipe"].includes(sub) ? sub : null;
    if (section === "formations") return "sessions";
    if (section === "plus") return "equipe";
    if (section === "clients" && admin) return "users";
    return null;
  })();
  const roomList = spaces.map(s => ({ id: s.id, name: shortSpaceName(s.name) }));

  const cancellationCount = bookings.filter(b => b.status === "cancelled").length;

  return (
    <AdminShell permissions={me.permissions} admin={admin} todo={overview?.kpis.toProcess.count} name={`${user.firstName} ${user.lastName}`}
      onLogout={async () => { await logout(); setLocation("/"); }}>
      {section === "planning" && <PlanningHome />}
      {section === "demandes" && <RequestsView rooms={roomList.length ? roomList : []} />}
      {section === "reservations" && !legacyTab && <Reservations amounts={Boolean(me.permissions.amounts)} open={id => setLocation(`/admin?section=demandes&filtre=all&fiche=t:${id}`)} />}
      {section === "espaces" && !legacyTab && <Spaces overview={overview} />}
      {section === "commercial" && <SuiviCommercial permissions={me.permissions} />}
      {section === "paiements" && <Payments />}
      {section === "packs" && <Packs />}
      {section === "clients" && !admin && <p>Section réservée à la direction.</p>}
      <Tabs value={legacyTab ?? "__none"} key={`${section}:${legacyTab}`}>

        <TabsContent value="overview">
          {bLoading ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-8">
              {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-24 rounded-xl" />)}
            </div>
          ) : (
            <DashboardOverview bookings={bookings} messages={messages} sessions={sessions} />
          )}
        </TabsContent>

        <TabsContent value="modeles"><AdminModeles /></TabsContent>
        <TabsContent value="elearning"><AdminElearning /></TabsContent>
        <TabsContent value="indicators"><AdminIndicators /></TabsContent>
        <TabsContent value="visibilite"><AdminVisibility /></TabsContent>

        <TabsContent value="bookings">
          {bLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <BookingsTable
              bookings={bookings}
              onConfirm={id => confirmMutation.mutate(id)}
              onCancel={id => cancelMutation.mutate(id)}
              confirming={confirmMutation.isPending}
              cancelling={cancelMutation.isPending}
            />
          )}
        </TabsContent>

        <TabsContent value="reviews"><AdminReviews /></TabsContent>
        <TabsContent value="sessions">
          <SessionsAdmin />
          <details className="mt-6 rounded-lg border p-4">
            <summary className="font-medium">Sessions historiques (hors calendrier public)</summary>
            <div className="mt-4">
          {sLoading ? (
            <div className="space-y-4">
              {[1, 2, 3].map(i => <Skeleton key={i} className="h-24 rounded-lg" />)}
            </div>
          ) : (
            <SessionsPanel sessions={sessions} />
          )}
            </div>
          </details>
        </TabsContent>

        <TabsContent value="cancellations">
          {bLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : (
            <CancellationsPanel bookings={bookings} />
          )}
        </TabsContent>

        <TabsContent value="spaces">
          <div className="space-y-4">
            {spaces.length === 0 ? (
              <p className="text-muted-foreground">Aucun espace.</p>
            ) : spaces.map(s => (
              <Card key={s.id} className="border-0 shadow-sm" data-testid={`card-admin-space-${s.id}`}>
                <CardContent className="p-4 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="font-semibold text-foreground">{shortSpaceName(s.name)}</h3>
                    <p className="text-sm text-muted-foreground">{s.surface} m² — {s.capacity}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm text-muted-foreground">{s.halfDayPrice}€ demi-j.</span>
                    <Badge variant={s.isActive ? "default" : "destructive"}>
                      {s.isActive ? "Actif" : "Inactif"}
                    </Badge>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="trainings">
          <div className="space-y-4">
            {trainings.length === 0 ? (
              <p className="text-muted-foreground">Aucune formation.</p>
            ) : trainings.map(t => (
              <Card key={t.id} className="border-0 shadow-sm" data-testid={`card-admin-training-${t.id}`}>
                <CardContent className="p-4 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="font-semibold text-foreground">{t.title}</h3>
                    <p className="text-sm text-muted-foreground">{t.duration} — {t.audience}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-primary">{t.price}€</span>
                    <Badge variant={t.isActive ? "default" : "secondary"}>
                      {t.isActive ? "Publiée" : "Brouillon"}
                    </Badge>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="users">
          {users.length === 0 ? (
            <p className="text-muted-foreground">Aucun utilisateur.</p>
          ) : (
            <>
              {/* Mobile cards */}
              <div className="sm:hidden space-y-3">
                {users.map(u => (
                  <Card key={u.id} className="border-0 shadow-sm" data-testid={`row-user-${u.id}`}>
                    <CardContent className="p-4 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-sm text-foreground">{u.firstName} {u.lastName}</p>
                        <Badge variant={u.role === "admin" ? "default" : "secondary"} className="text-xs shrink-0">
                          {u.role === "admin" ? "Admin" : "Client"}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">{u.email}</p>
                      {u.phone && <p className="text-xs text-muted-foreground">{u.phone}</p>}
                      <p className="text-xs text-muted-foreground">
                        Inscrit le {format(new Date(u.createdAt), "d MMM yyyy", { locale: fr })}
                      </p>
                    </CardContent>
                  </Card>
                ))}
              </div>
              {/* Desktop table */}
              <div className="hidden sm:block rounded-lg border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Nom</TableHead>
                      <TableHead>E-mail</TableHead>
                      <TableHead>Téléphone</TableHead>
                      <TableHead>Rôle</TableHead>
                      <TableHead>Inscrit le</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {users.map(u => (
                      <TableRow key={u.id} data-testid={`row-user-${u.id}-desktop`}>
                        <TableCell className="font-medium">{u.firstName} {u.lastName}</TableCell>
                        <TableCell className="text-muted-foreground text-sm">{u.email}</TableCell>
                        <TableCell className="text-muted-foreground text-sm">{u.phone || "—"}</TableCell>
                        <TableCell>
                          <Badge variant={u.role === "admin" ? "default" : "secondary"} className="text-xs">
                            {u.role === "admin" ? "Admin" : "Client"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {format(new Date(u.createdAt), "d MMM yyyy", { locale: fr })}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="equipe">
          <TeamAccess legacy={admin ? <TeamInbox key={`${user.id}:team`} userId={user.id} /> : undefined} />
        </TabsContent>

        <TabsContent value="inbox">
          <TeamInbox key={`${user.id}:${selectedDossier}`} userId={user.id} initialThread={selectedDossier} />
        </TabsContent>

        <TabsContent value="messages">
          {messages.length === 0 ? (
            <p className="text-muted-foreground">Aucun message.</p>
          ) : (
            <div className="space-y-4">
              {messages.map(m => (
                <Card key={m.id} className="border-0 shadow-sm" data-testid={`card-message-${m.id}`}>
                  <CardContent className="p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
                      <div>
                        <h4 className="font-medium text-foreground">{m.name}</h4>
                        <p className="text-sm text-muted-foreground">{m.email}</p>
                        {m.phone && <p className="text-sm text-muted-foreground">{m.phone}</p>}
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {format(new Date(m.createdAt), "d MMM yyyy HH:mm", { locale: fr })}
                      </span>
                    </div>
                    {m.subject && <p className="text-sm font-medium text-foreground mb-1">{m.subject}</p>}
                    <p className="text-sm text-muted-foreground leading-relaxed">{m.message}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="documents">
          <AdminDocumentsTab />
        </TabsContent>

        <TabsContent value="signatures">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-xl font-bold text-foreground">Signatures électroniques</h2>
              <Badge variant="outline">{sigs.length} professionnel{sigs.length > 1 ? "s" : ""}</Badge>
            </div>
            {sigs.length === 0 ? (
              <Card className="border-0 shadow-sm">
                <CardContent className="py-12 text-center text-muted-foreground">
                  Aucun document signé pour le moment.
                </CardContent>
              </Card>
            ) : (
              <Card className="border-0 shadow-sm">
                <CardContent className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Professionnel</TableHead>
                        <TableHead>Dénomination</TableHead>
                        <TableHead>Statut juridique</TableHead>
                        <TableHead>SIRET</TableHead>
                        <TableHead>Signataire</TableHead>
                        <TableHead>Date de signature</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sigs.map(sig => (
                        <TableRow key={sig.id} data-testid={`row-signature-${sig.id}`}>
                          <TableCell>
                            <div>
                              <p className="font-medium text-foreground text-sm">{sig.user.firstName} {sig.user.lastName}</p>
                              <p className="text-xs text-muted-foreground">{sig.user.email}</p>
                            </div>
                          </TableCell>
                          <TableCell className="text-sm">{sig.denomination}</TableCell>
                          <TableCell className="text-sm">{sig.statutJuridique}</TableCell>
                          <TableCell className="text-sm font-mono">{sig.siret}</TableCell>
                          <TableCell className="text-sm italic">{sig.signatoryName}</TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1.5">
                              <CheckCircle2 className="h-3.5 w-3.5 text-green-500 shrink-0" />
                              <span className="text-sm text-foreground">
                                {format(new Date(sig.contractSignedAt), "d MMM yyyy HH:mm", { locale: fr })}
                              </span>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            )}
          </div>
        </TabsContent>

        {/* Planning */}
        <TabsContent value="planning">
          <div className="space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <h2 className="font-serif text-xl font-bold text-foreground">Planning des forfaits</h2>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => setPlanningWeekOffset(w => w - 1)} data-testid="button-planning-prev">
                  ← Semaine préc.
                </Button>
                <Button variant="outline" size="sm" onClick={() => setPlanningWeekOffset(0)} data-testid="button-planning-today">
                  Aujourd'hui
                </Button>
                <Button variant="outline" size="sm" onClick={() => setPlanningWeekOffset(w => w + 1)} data-testid="button-planning-next">
                  Semaine suiv. →
                </Button>
              </div>
            </div>

            {planningLoading ? (
              <Skeleton className="h-64 rounded-xl" />
            ) : (() => {
              const now = new Date();
              const weekStart = new Date(now);
              weekStart.setDate(now.getDate() - now.getDay() + 1 + planningWeekOffset * 7); // Monday
              weekStart.setHours(0, 0, 0, 0);
              const days = Array.from({ length: 6 }, (_, i) => {
                const d = new Date(weekStart);
                d.setDate(weekStart.getDate() + i);
                return d;
              }); // Mon–Sat (exclude Sunday)

              const weekLabel = `Semaine du ${format(weekStart, "d MMMM", { locale: fr })} au ${format(days[5], "d MMMM yyyy", { locale: fr })}`;

              // Un créneau « confirmé » d'un forfait annulé n'occupe rien : exclu de la semaine, signalé dans la liste.
              const activeSlots = planningSlots.filter(s => s.status !== "cancelled" && (!s.booking || s.booking.status === "confirmed"));
              const slotsInWeek = activeSlots.filter(s => {
                const sd = new Date(s.date + "T00:00:00");
                return sd >= days[0] && sd <= days[5];
              });

              return (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">{weekLabel}</p>
                  {slotsInWeek.length === 0 ? (
                    <Card className="border-0 shadow-sm">
                      <CardContent className="py-12 text-center text-muted-foreground">
                        Aucun créneau planifié cette semaine.
                      </CardContent>
                    </Card>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {days.map(day => {
                        const dayStr = format(day, "yyyy-MM-dd");
                        const daySlots = slotsInWeek.filter(s => s.date === dayStr);
                        return (
                          <Card key={dayStr} className={`border-0 shadow-sm ${daySlots.length === 0 ? "opacity-40" : ""}`} data-testid={`card-planning-day-${dayStr}`}>
                            <CardHeader className="pb-2 pt-4">
                              <CardTitle className="text-sm font-semibold capitalize">
                                {format(day, "EEEE d MMMM", { locale: fr })}
                              </CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-2 pb-4">
                              {daySlots.length === 0 ? (
                                <p className="text-xs text-muted-foreground">Libre</p>
                              ) : daySlots.sort((a, b) => a.startTime.localeCompare(b.startTime)).map(s => (
                                <div key={s.id} className="rounded-lg bg-primary/10 px-3 py-2 text-xs space-y-0.5" data-testid={`event-slot-${s.id}`}>
                                  <div className="font-semibold text-primary">{s.startTime} → {s.endTime}</div>
                                  <div className="text-foreground/80">{s.space ? shortSpaceName(s.space.name) : "Espace"}</div>
                                  {s.user && (
                                    <div className="text-muted-foreground">{s.user.firstName} {s.user.lastName}</div>
                                  )}
                                  <Badge variant="outline" className="mt-1">{s.hours}h</Badge>
                                </div>
                              ))}
                            </CardContent>
                          </Card>
                        );
                      })}
                    </div>
                  )}

                  {/* Full list table */}
                  {planningSlots.length > 0 && (
                    <div className="mt-6">
                      <h3 className="font-semibold text-sm text-muted-foreground uppercase tracking-wider mb-3">Tous les créneaux</h3>
                      <Card className="border-0 shadow-sm">
                        <CardContent className="p-0">
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead>Date</TableHead>
                                <TableHead>Créneau</TableHead>
                                <TableHead>Espace</TableHead>
                                <TableHead>Professionnel</TableHead>
                                <TableHead>Durée</TableHead>
                                <TableHead>Statut</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {[...planningSlots].sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)).map(s => (
                                <TableRow key={s.id} data-testid={`row-slot-admin-${s.id}`}>
                                  <TableCell className="text-sm">{format(new Date(s.date + "T00:00:00"), "d MMM yyyy", { locale: fr })}</TableCell>
                                  <TableCell className="text-sm">{s.startTime} → {s.endTime}</TableCell>
                                  <TableCell className="text-sm">{s.space ? shortSpaceName(s.space.name) : "-"}</TableCell>
                                  <TableCell className="text-sm">
                                    {s.user ? `${s.user.firstName} ${s.user.lastName}` : "-"}
                                  </TableCell>
                                  <TableCell className="text-sm">{s.hours}h</TableCell>
                                  <TableCell>
                                    <Badge variant={s.status === "confirmed" && (!s.booking || s.booking.status === "confirmed") ? "default" : s.status === "cancelled" ? "destructive" : "secondary"} className="text-xs">
                                      {s.status === "confirmed" && s.booking && s.booking.status !== "confirmed" ? "Historique · forfait annulé, n’occupe rien" : s.status === "confirmed" ? "Confirmé" : s.status === "cancelled" ? "Annulé" : "Planifié"}
                                    </Badge>
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </CardContent>
                      </Card>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </TabsContent>

        <TabsContent value="contenu">
          <AdminOffer />
          <div className="space-y-2 mb-6">
            <h2 className="text-xl font-bold">Contenu du site</h2>
            <p className="text-sm text-muted-foreground">
              Modifiez les textes et images affichés sur le site public. Chaque modification est enregistrée instantanément.
            </p>
          </div>
          <AdminContentTab />
        </TabsContent>
      </Tabs>
    </AdminShell>
  );
}
