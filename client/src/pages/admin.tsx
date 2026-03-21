import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation, Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/lib/auth";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  LayoutDashboard, Building2, GraduationCap, CalendarDays, Users, MessageSquare,
  TrendingUp, Clock, ArrowRight, LogOut, CheckCircle2, XCircle, Eye
} from "lucide-react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import type { Booking, Space, Training, TrainingSession, ContactMessage, User as UserType } from "@shared/schema";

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

function DashboardOverview({ bookings, messages }: { bookings: Booking[]; messages: ContactMessage[] }) {
  const now = new Date();
  const thisMonth = bookings.filter(b => {
    const d = new Date(b.date);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  });
  const revenue = thisMonth.reduce((sum, b) => sum + parseFloat(b.amount), 0);
  const upcoming = bookings
    .filter(b => new Date(b.date) >= now && b.status !== "cancelled")
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    .slice(0, 5);

  const stats = [
    { label: "Réservations ce mois", value: thisMonth.length, icon: CalendarDays },
    { label: "Chiffre d'affaires estimé", value: `${revenue.toFixed(0)}€`, icon: TrendingUp },
    { label: "Messages récents", value: messages.filter(m => {
      const d = new Date(m.createdAt);
      return (now.getTime() - d.getTime()) < 7 * 24 * 60 * 60 * 1000;
    }).length, icon: MessageSquare },
  ];

  return (
    <div>
      <div className="grid gap-4 sm:grid-cols-3 mb-8">
        {stats.map((s, i) => (
          <Card key={i} className="border-0 shadow-md" data-testid={`card-stat-${i}`}>
            <CardContent className="p-5 flex items-center gap-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary/10 shrink-0">
                <s.icon className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold text-foreground">{s.value}</p>
                <p className="text-xs text-muted-foreground">{s.label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <h3 className="font-serif text-lg font-bold text-foreground mb-4">Prochaines réservations</h3>
      {upcoming.length === 0 ? (
        <p className="text-muted-foreground text-sm">Aucune réservation à venir.</p>
      ) : (
        <div className="space-y-3">
          {upcoming.map(b => (
            <Card key={b.id} className="border-0 shadow-sm">
              <CardContent className="p-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CalendarDays className="h-4 w-4 text-primary shrink-0" />
                  <span className="text-sm font-medium">{format(new Date(b.date), "d MMM yyyy", { locale: fr })}</span>
                  {b.startTime && <span className="text-sm text-muted-foreground">{b.startTime}</span>}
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
  );
}

export default function Admin() {
  const [, setLocation] = useLocation();
  const { user, isLoading: authLoading, logout } = useAuth();
  const { toast } = useToast();

  const { data: bookings = [], isLoading: bLoading } = useQuery<Booking[]>({
    queryKey: ["/api/admin/bookings"],
    enabled: user?.role === "admin",
  });

  const { data: spaces = [] } = useQuery<Space[]>({
    queryKey: ["/api/spaces"],
    enabled: user?.role === "admin",
  });

  const { data: trainings = [] } = useQuery<Training[]>({
    queryKey: ["/api/trainings"],
    enabled: user?.role === "admin",
  });

  const { data: sessions = [] } = useQuery<TrainingSession[]>({
    queryKey: ["/api/training-sessions"],
    enabled: user?.role === "admin",
  });

  const { data: users = [] } = useQuery<UserType[]>({
    queryKey: ["/api/admin/users"],
    enabled: user?.role === "admin",
  });

  const { data: messages = [] } = useQuery<ContactMessage[]>({
    queryKey: ["/api/admin/messages"],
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
  });

  const cancelMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("PATCH", `/api/bookings/${id}/cancel`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/bookings"] });
      toast({ title: "Réservation annulée" });
    },
  });

  if (authLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
        <Skeleton className="h-10 w-48 mb-8" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (!user || user.role !== "admin") {
    setLocation("/connexion");
    return null;
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="font-serif text-3xl font-bold text-foreground" data-testid="text-admin-title">
            Administration
          </h1>
          <p className="mt-1 text-muted-foreground">Tableau de bord Maison Beauxlieux</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={async () => { await logout(); setLocation("/"); }}
          data-testid="button-admin-logout"
        >
          <LogOut className="mr-1.5 h-4 w-4" />
          Déconnexion
        </Button>
      </div>

      <Tabs defaultValue="overview">
        <TabsList className="mb-6 flex-wrap">
          <TabsTrigger value="overview" data-testid="tab-admin-overview">
            <LayoutDashboard className="mr-1.5 h-4 w-4" />
            Vue d'ensemble
          </TabsTrigger>
          <TabsTrigger value="bookings" data-testid="tab-admin-bookings">
            <CalendarDays className="mr-1.5 h-4 w-4" />
            Réservations
          </TabsTrigger>
          <TabsTrigger value="spaces" data-testid="tab-admin-spaces">
            <Building2 className="mr-1.5 h-4 w-4" />
            Espaces
          </TabsTrigger>
          <TabsTrigger value="trainings" data-testid="tab-admin-trainings">
            <GraduationCap className="mr-1.5 h-4 w-4" />
            Formations
          </TabsTrigger>
          <TabsTrigger value="users" data-testid="tab-admin-users">
            <Users className="mr-1.5 h-4 w-4" />
            Utilisateurs
          </TabsTrigger>
          <TabsTrigger value="messages" data-testid="tab-admin-messages">
            <MessageSquare className="mr-1.5 h-4 w-4" />
            Messages
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <DashboardOverview bookings={bookings} messages={messages} />
        </TabsContent>

        <TabsContent value="bookings">
          {bLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : bookings.length === 0 ? (
            <p className="text-muted-foreground">Aucune réservation.</p>
          ) : (
            <div className="rounded-lg border overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>ID</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Montant</TableHead>
                    <TableHead>Statut</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {bookings.map(b => (
                    <TableRow key={b.id}>
                      <TableCell className="font-mono text-xs">#{b.id}</TableCell>
                      <TableCell>{format(new Date(b.date), "d MMM yyyy", { locale: fr })}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-xs">
                          {b.bookingType === "training" ? "Formation" : b.bookingType === "hour" ? "Heure" : b.bookingType === "half_day" ? "Demi-j." : "Journée"}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-bold">{b.amount}€</TableCell>
                      <TableCell><Badge variant={statusVariant(b.status)} className="text-xs">{statusLabel(b.status)}</Badge></TableCell>
                      <TableCell>
                        <div className="flex gap-1">
                          {b.status === "pending" && (
                            <>
                              <Button size="icon" variant="ghost" onClick={() => confirmMutation.mutate(b.id)} data-testid={`button-confirm-${b.id}`}>
                                <CheckCircle2 className="h-4 w-4 text-primary" />
                              </Button>
                              <Button size="icon" variant="ghost" onClick={() => cancelMutation.mutate(b.id)} data-testid={`button-cancel-admin-${b.id}`}>
                                <XCircle className="h-4 w-4 text-destructive" />
                              </Button>
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="spaces">
          <div className="space-y-4">
            {spaces.map(s => (
              <Card key={s.id} className="border-0 shadow-sm" data-testid={`card-admin-space-${s.id}`}>
                <CardContent className="p-4 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="font-semibold text-foreground">{s.name}</h3>
                    <p className="text-sm text-muted-foreground">{s.surface} m² — {s.capacity}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm text-muted-foreground">{s.hourlyPrice}€/h</span>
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
            {trainings.map(t => (
              <Card key={t.id} className="border-0 shadow-sm" data-testid={`card-admin-training-${t.id}`}>
                <CardContent className="p-4 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="font-semibold text-foreground">{t.title}</h3>
                    <p className="text-sm text-muted-foreground">{t.duration} — {t.audience}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-primary">{t.price}€</span>
                    <Badge variant={t.isActive ? "default" : "destructive"}>
                      {t.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </div>
                </CardContent>
              </Card>
            ))}
            {sessions.length > 0 && (
              <div className="mt-8">
                <h3 className="font-serif text-lg font-bold text-foreground mb-4">Sessions</h3>
                <div className="space-y-3">
                  {sessions.map(s => (
                    <Card key={s.id} className="border-0 shadow-sm">
                      <CardContent className="p-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <CalendarDays className="h-4 w-4 text-primary" />
                          <span className="text-sm">{format(new Date(s.startDate), "d MMM yyyy", { locale: fr })}</span>
                          <span className="text-xs text-muted-foreground">({s.remainingSeats}/{s.capacity} places)</span>
                        </div>
                        <Badge variant={statusVariant(s.status)} className="text-xs">{statusLabel(s.status)}</Badge>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            )}
          </div>
        </TabsContent>

        <TabsContent value="users">
          {users.length === 0 ? (
            <p className="text-muted-foreground">Aucun utilisateur.</p>
          ) : (
            <div className="rounded-lg border overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nom</TableHead>
                    <TableHead>E-mail</TableHead>
                    <TableHead>Rôle</TableHead>
                    <TableHead>Inscrit le</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map(u => (
                    <TableRow key={u.id}>
                      <TableCell className="font-medium">{u.firstName} {u.lastName}</TableCell>
                      <TableCell className="text-muted-foreground">{u.email}</TableCell>
                      <TableCell><Badge variant={u.role === "admin" ? "default" : "secondary"} className="text-xs">{u.role}</Badge></TableCell>
                      <TableCell className="text-sm text-muted-foreground">{format(new Date(u.createdAt), "d MMM yyyy", { locale: fr })}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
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
      </Tabs>
    </div>
  );
}
