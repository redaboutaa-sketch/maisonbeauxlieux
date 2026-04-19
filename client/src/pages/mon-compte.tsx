import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation, Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { useAuth } from "@/lib/auth";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  CalendarDays, GraduationCap, User, LogOut, Building2, XCircle,
  TrendingUp, Clock, CheckCircle2, Edit2, Save, X, Printer,
  CalendarClock, History, ShieldCheck,
} from "lucide-react";
import { format, isFuture, isPast } from "date-fns";
import { fr } from "date-fns/locale";
import type { Booking, Space, Training } from "@shared/schema";

type EnrichedBooking = Booking & { space?: Space; training?: Training };

function statusLabel(status: string) {
  switch (status) {
    case "confirmed": return "Confirmée";
    case "pending": return "En attente";
    case "cancelled": return "Annulée";
    case "refunded": return "Remboursée";
    default: return status;
  }
}

function statusVariant(status: string): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "confirmed": return "default";
    case "pending": return "secondary";
    case "cancelled": return "destructive";
    case "refunded": return "outline";
    default: return "secondary";
  }
}

function bookingTypeLabel(type: string) {
  const map: Record<string, string> = {
    half_day: "Demi-journée",
    full_day: "Journée complète",
    "10h": "Forfait 10h",
    "30h": "Forfait 30h",
    "60h": "Forfait 60h",
    "90h": "Forfait 90h",
    training: "Formation",
    hour: "Heure",
  };
  return map[type] || type;
}

function hoursFromType(type: string): number {
  const map: Record<string, number> = {
    half_day: 4, full_day: 8, "10h": 10, "30h": 30, "60h": 60, "90h": 90, hour: 1,
  };
  return map[type] || 0;
}

function BookingCard({
  booking,
  onCancel,
  cancelling,
}: {
  booking: EnrichedBooking;
  onCancel?: (id: number) => void;
  cancelling?: boolean;
}) {
  const canCancel =
    onCancel &&
    booking.status !== "cancelled" &&
    booking.status !== "refunded" &&
    isFuture(new Date(booking.date));

  const isTraining = !!booking.trainingSessionId;
  const label = isTraining
    ? (booking.training?.title || "Formation")
    : (booking.space?.name || "Espace");

  return (
    <Card className="border-0 shadow-sm" data-testid={`card-booking-${booking.id}`}>
      <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 shrink-0">
            {isTraining ? (
              <GraduationCap className="h-5 w-5 text-primary" />
            ) : (
              <Building2 className="h-5 w-5 text-primary" />
            )}
          </div>
          <div>
            <h4 className="font-medium text-foreground text-sm">{label}</h4>
            <div className="flex flex-wrap items-center gap-2 mt-0.5">
              <span className="text-xs text-muted-foreground">
                {format(new Date(booking.date), "d MMM yyyy", { locale: fr })}
              </span>
              {booking.startTime && (
                <span className="text-xs text-muted-foreground">
                  {booking.startTime}{booking.endTime ? ` – ${booking.endTime}` : ""}
                </span>
              )}
              {!isTraining && booking.bookingType && (
                <span className="text-xs text-muted-foreground">· {bookingTypeLabel(booking.bookingType)}</span>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-bold text-foreground text-sm">{booking.amount}€</span>
          <Badge variant={statusVariant(booking.status)} className="text-xs">
            {statusLabel(booking.status)}
          </Badge>
          {canCancel && (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => onCancel(booking.id)}
              disabled={cancelling}
              title="Annuler"
              data-testid={`button-cancel-${booking.id}`}
            >
              <XCircle className="h-4 w-4 text-destructive" />
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function ProfileEditor({
  user,
  onClose,
}: {
  user: { firstName: string; lastName: string; phone?: string | null };
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [form, setForm] = useState({
    firstName: user.firstName,
    lastName: user.lastName,
    phone: user.phone || "",
  });

  const mutation = useMutation({
    mutationFn: async () => {
      await apiRequest("PATCH", "/api/users/me", {
        firstName: form.firstName,
        lastName: form.lastName,
        phone: form.phone || null,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
      toast({ title: "Profil mis à jour avec succès" });
      onClose();
    },
    onError: () => {
      toast({ title: "Erreur", description: "Impossible de mettre à jour le profil", variant: "destructive" });
    },
  });

  return (
    <Card className="border-0 shadow-md">
      <CardHeader className="pb-4">
        <CardTitle className="text-base font-semibold flex items-center gap-2">
          <Edit2 className="h-4 w-4 text-primary" />
          Modifier mes informations
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <Label htmlFor="firstName" className="text-sm">Prénom</Label>
            <Input
              id="firstName"
              value={form.firstName}
              onChange={e => setForm(f => ({ ...f, firstName: e.target.value }))}
              className="mt-1"
              data-testid="input-profile-firstname"
            />
          </div>
          <div>
            <Label htmlFor="lastName" className="text-sm">Nom</Label>
            <Input
              id="lastName"
              value={form.lastName}
              onChange={e => setForm(f => ({ ...f, lastName: e.target.value }))}
              className="mt-1"
              data-testid="input-profile-lastname"
            />
          </div>
        </div>
        <div>
          <Label htmlFor="phone" className="text-sm">Téléphone</Label>
          <Input
            id="phone"
            value={form.phone}
            onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
            placeholder="06 00 00 00 00"
            className="mt-1"
            data-testid="input-profile-phone"
          />
        </div>
        <div className="flex gap-2 justify-end pt-2">
          <Button variant="outline" size="sm" onClick={onClose} data-testid="button-profile-cancel">
            <X className="mr-1 h-3.5 w-3.5" />
            Annuler
          </Button>
          <Button
            size="sm"
            onClick={() => mutation.mutate()}
            disabled={mutation.isPending}
            data-testid="button-profile-save"
          >
            <Save className="mr-1 h-3.5 w-3.5" />
            {mutation.isPending ? "Enregistrement…" : "Enregistrer"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export default function MonCompte() {
  const [, setLocation] = useLocation();
  const { user, isLoading: authLoading, logout } = useAuth();
  const { toast } = useToast();
  const [editingProfile, setEditingProfile] = useState(false);

  const { data: bookings, isLoading: bookingsLoading } = useQuery<EnrichedBooking[]>({
    queryKey: ["/api/bookings/my"],
    enabled: !!user,
  });

  const cancelMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("PATCH", `/api/bookings/${id}/cancel`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/bookings/my"] });
      toast({ title: "Réservation annulée" });
    },
    onError: () => {
      toast({ title: "Erreur", description: "Impossible d'annuler la réservation", variant: "destructive" });
    },
  });

  if (authLoading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
        <Skeleton className="h-10 w-48 mb-8" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (!user) {
    setLocation("/connexion");
    return null;
  }

  const now = new Date();
  const spaceBookings = (bookings || []).filter(b => !!b.spaceId);
  const trainingBookings = (bookings || []).filter(b => !!b.trainingSessionId);

  const upcomingSpace = spaceBookings
    .filter(b => isFuture(new Date(b.date)) && b.status !== "cancelled")
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  const pastSpace = spaceBookings
    .filter(b => isPast(new Date(b.date)) || b.status === "cancelled")
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const upcomingTraining = trainingBookings
    .filter(b => isFuture(new Date(b.date)) && b.status !== "cancelled")
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  const pastTraining = trainingBookings
    .filter(b => isPast(new Date(b.date)) || b.status === "cancelled")
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const totalSpent = (bookings || [])
    .filter(b => b.status === "confirmed" || b.status === "pending")
    .reduce((sum, b) => sum + parseFloat(b.amount), 0);

  const confirmedBookings = (bookings || []).filter(b => b.status === "confirmed").length;
  const totalUpcoming = upcomingSpace.length + upcomingTraining.length;

  const totalHoursForSpace = spaceBookings
    .filter(b => b.status !== "cancelled")
    .reduce((sum, b) => sum + hoursFromType(b.bookingType), 0);

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8 print:py-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8 print:hidden">
        <div>
          <h1 className="font-serif text-3xl font-bold text-foreground" data-testid="text-account-title">
            Mon espace
          </h1>
          <p className="mt-1 text-muted-foreground">
            Bienvenue, {user.firstName} {user.lastName}
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {user.role === "admin" && (
            <Link href="/admin">
              <Button variant="outline" size="sm" data-testid="button-go-admin">
                Administration
              </Button>
            </Link>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => window.print()}
            data-testid="button-print"
          >
            <Printer className="mr-1.5 h-4 w-4" />
            Imprimer
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => { await logout(); setLocation("/"); }}
            data-testid="button-logout"
          >
            <LogOut className="mr-1.5 h-4 w-4" />
            Déconnexion
          </Button>
        </div>
      </div>

      {/* Print header */}
      <div className="hidden print:block mb-6">
        <h1 className="font-serif text-2xl font-bold">Récapitulatif — {user.firstName} {user.lastName}</h1>
        <p className="text-sm text-gray-500">Maison Beauxlieux · Imprimé le {format(now, "d MMMM yyyy", { locale: fr })}</p>
      </div>

      {/* Stats */}
      {bookingsLoading ? (
        <div className="grid gap-4 sm:grid-cols-3 mb-8">
          {[1, 2, 3].map(i => <Skeleton key={i} className="h-24 rounded-xl" />)}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-3 mb-8">
          <Card className="border-0 shadow-md">
            <CardContent className="p-5 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary/10 shrink-0">
                <TrendingUp className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold text-foreground">{totalSpent.toFixed(0)}€</p>
                <p className="text-xs text-muted-foreground">Total engagé</p>
              </div>
            </CardContent>
          </Card>
          <Card className="border-0 shadow-md">
            <CardContent className="p-5 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary/10 shrink-0">
                <CalendarClock className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold text-foreground">{totalUpcoming}</p>
                <p className="text-xs text-muted-foreground">Réservation{totalUpcoming !== 1 ? "s" : ""} à venir</p>
              </div>
            </CardContent>
          </Card>
          <Card className="border-0 shadow-md">
            <CardContent className="p-5 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary/10 shrink-0">
                <Clock className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold text-foreground">{totalHoursForSpace}h</p>
                <p className="text-xs text-muted-foreground">Heures d'espace achetées</p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Hours progress (if there are forfait bookings) */}
      {!bookingsLoading && totalHoursForSpace > 0 && (
        <Card className="border-0 shadow-md mb-8">
          <CardContent className="p-5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium text-foreground">Heures d'espace réservées</span>
              <span className="text-sm text-muted-foreground">{confirmedBookings} confirmée{confirmedBookings !== 1 ? "s" : ""}</span>
            </div>
            <Progress value={confirmedBookings > 0 ? Math.min((confirmedBookings / (confirmedBookings + totalUpcoming || 1)) * 100, 100) : 0} className="h-2" />
            <div className="flex justify-between mt-1">
              <span className="text-xs text-muted-foreground">{confirmedBookings} confirmée{confirmedBookings !== 1 ? "s" : ""}</span>
              <span className="text-xs text-muted-foreground">{totalUpcoming} à venir</span>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Main tabs */}
      <Tabs defaultValue="upcoming">
        <TabsList className="mb-6 print:hidden">
          <TabsTrigger value="upcoming" data-testid="tab-upcoming">
            <CalendarClock className="mr-1.5 h-4 w-4" />
            À venir ({totalUpcoming})
          </TabsTrigger>
          <TabsTrigger value="history" data-testid="tab-history">
            <History className="mr-1.5 h-4 w-4" />
            Historique
          </TabsTrigger>
          <TabsTrigger value="trainings" data-testid="tab-trainings">
            <GraduationCap className="mr-1.5 h-4 w-4" />
            Formations ({trainingBookings.length})
          </TabsTrigger>
          <TabsTrigger value="profile" data-testid="tab-profile">
            <User className="mr-1.5 h-4 w-4" />
            Profil
          </TabsTrigger>
        </TabsList>

        {/* À venir */}
        <TabsContent value="upcoming">
          {bookingsLoading ? (
            <div className="space-y-4">
              {[1, 2, 3].map(i => <Skeleton key={i} className="h-20 rounded-lg" />)}
            </div>
          ) : totalUpcoming === 0 ? (
            <Card className="border-0 shadow-md">
              <CardContent className="py-12 text-center">
                <CalendarDays className="mx-auto h-10 w-10 text-muted-foreground/40 mb-3" />
                <p className="text-muted-foreground mb-4">Aucune réservation à venir</p>
                <Link href="/reservation">
                  <Button variant="outline" data-testid="button-book-new">Faire une réservation</Button>
                </Link>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {[...upcomingSpace, ...upcomingTraining]
                .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
                .map(b => (
                  <BookingCard
                    key={b.id}
                    booking={b}
                    onCancel={id => cancelMutation.mutate(id)}
                    cancelling={cancelMutation.isPending}
                  />
                ))}
            </div>
          )}
        </TabsContent>

        {/* Historique */}
        <TabsContent value="history">
          {bookingsLoading ? (
            <div className="space-y-4">
              {[1, 2, 3].map(i => <Skeleton key={i} className="h-20 rounded-lg" />)}
            </div>
          ) : (pastSpace.length + pastTraining.length) === 0 ? (
            <Card className="border-0 shadow-md">
              <CardContent className="py-12 text-center">
                <History className="mx-auto h-10 w-10 text-muted-foreground/40 mb-3" />
                <p className="text-muted-foreground">Aucun historique de réservation</p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {[...pastSpace, ...pastTraining]
                .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
                .map(b => (
                  <BookingCard key={b.id} booking={b} />
                ))}
            </div>
          )}
        </TabsContent>

        {/* Formations */}
        <TabsContent value="trainings">
          {bookingsLoading ? (
            <div className="space-y-4">
              {[1, 2].map(i => <Skeleton key={i} className="h-20 rounded-lg" />)}
            </div>
          ) : trainingBookings.length === 0 ? (
            <Card className="border-0 shadow-md">
              <CardContent className="py-12 text-center">
                <GraduationCap className="mx-auto h-10 w-10 text-muted-foreground/40 mb-3" />
                <p className="text-muted-foreground mb-4">Aucune inscription à une formation</p>
                <Link href="/formations">
                  <Button variant="outline" data-testid="button-book-training">Voir les formations</Button>
                </Link>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-6">
              {upcomingTraining.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold text-foreground mb-3 flex items-center gap-1.5">
                    <CalendarClock className="h-4 w-4 text-primary" />
                    Formations à venir
                  </h3>
                  <div className="space-y-3">
                    {upcomingTraining.map(b => (
                      <BookingCard
                        key={b.id}
                        booking={b}
                        onCancel={id => cancelMutation.mutate(id)}
                        cancelling={cancelMutation.isPending}
                      />
                    ))}
                  </div>
                </div>
              )}
              {pastTraining.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold text-foreground mb-3 flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-primary" />
                    Formations terminées
                  </h3>
                  <div className="space-y-3">
                    {pastTraining.map(b => (
                      <BookingCard key={b.id} booking={b} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </TabsContent>

        {/* Profil */}
        <TabsContent value="profile">
          <div className="space-y-6 max-w-lg">
            {/* Profile info card */}
            <Card className="border-0 shadow-md">
              <CardContent className="p-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 shrink-0">
                      <User className="h-7 w-7 text-primary" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-foreground" data-testid="text-profile-name">
                        {user.firstName} {user.lastName}
                      </h3>
                      <p className="text-sm text-muted-foreground" data-testid="text-profile-email">{user.email}</p>
                      {user.phone && (
                        <p className="text-sm text-muted-foreground" data-testid="text-profile-phone">{user.phone}</p>
                      )}
                      <div className="mt-1.5">
                        <Badge variant="outline" className="text-xs">
                          <ShieldCheck className="mr-1 h-3 w-3" />
                          {user.role === "admin" ? "Administrateur" : "Client"}
                        </Badge>
                      </div>
                    </div>
                  </div>
                  {!editingProfile && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingProfile(true)}
                      data-testid="button-edit-profile"
                    >
                      <Edit2 className="mr-1.5 h-3.5 w-3.5" />
                      Modifier
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Edit form */}
            {editingProfile && (
              <ProfileEditor user={user} onClose={() => setEditingProfile(false)} />
            )}

            {/* Documents section */}
            <Card className="border-0 shadow-md">
              <CardContent className="p-6">
                <h3 className="font-semibold text-foreground mb-2 flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  Dossier administratif
                </h3>
                <p className="text-sm text-muted-foreground">
                  Pour déposer vos documents administratifs (justificatifs CPF, OPCO, FAFCEA…), 
                  veuillez contacter directement Maison Beauxlieux par e-mail à{" "}
                  <a href="mailto:maison.beauxlieux@gmail.com" className="text-primary underline">
                    maison.beauxlieux@gmail.com
                  </a>
                  .
                </p>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      {/* Print-only content */}
      <div className="hidden print:block mt-8">
        <h2 className="font-serif text-lg font-bold mb-4">Toutes mes réservations</h2>
        {(bookings || []).length === 0 ? (
          <p>Aucune réservation.</p>
        ) : (
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b">
                <th className="text-left py-2 pr-4">Date</th>
                <th className="text-left py-2 pr-4">Prestation</th>
                <th className="text-left py-2 pr-4">Type</th>
                <th className="text-left py-2 pr-4">Montant</th>
                <th className="text-left py-2">Statut</th>
              </tr>
            </thead>
            <tbody>
              {[...(bookings || [])]
                .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
                .map(b => (
                  <tr key={b.id} className="border-b">
                    <td className="py-2 pr-4">{format(new Date(b.date), "d MMM yyyy", { locale: fr })}</td>
                    <td className="py-2 pr-4">
                      {b.trainingSessionId ? (b.training?.title || "Formation") : (b.space?.name || "Espace")}
                    </td>
                    <td className="py-2 pr-4">{bookingTypeLabel(b.bookingType)}</td>
                    <td className="py-2 pr-4">{b.amount}€</td>
                    <td className="py-2">{statusLabel(b.status)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        )}
        <p className="mt-6 text-xs text-gray-400">Maison Beauxlieux — 21 Bis Rue de Faches, 59175 Vendeville</p>
      </div>
    </div>
  );
}
