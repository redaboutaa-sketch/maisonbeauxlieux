import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation, Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/lib/auth";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { CalendarDays, GraduationCap, User, LogOut, Building2, Clock, XCircle } from "lucide-react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import type { Booking, Space, Training } from "@shared/schema";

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

export default function MonCompte() {
  const [, setLocation] = useLocation();
  const { user, isLoading: authLoading, logout } = useAuth();
  const { toast } = useToast();

  const { data: bookings, isLoading: bookingsLoading } = useQuery<(Booking & { space?: Space; training?: Training })[]>({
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

  const spaceBookings = bookings?.filter(b => b.spaceId) || [];
  const trainingBookings = bookings?.filter(b => b.trainingSessionId) || [];

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="font-serif text-3xl font-bold text-foreground" data-testid="text-account-title">
            Mon espace
          </h1>
          <p className="mt-1 text-muted-foreground">
            Bienvenue, {user.firstName} {user.lastName}
          </p>
        </div>
        <div className="flex gap-2">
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
            onClick={async () => { await logout(); setLocation("/"); }}
            data-testid="button-logout"
          >
            <LogOut className="mr-1.5 h-4 w-4" />
            Déconnexion
          </Button>
        </div>
      </div>

      <Card className="mb-8 border-0 shadow-md">
        <CardContent className="p-6">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10">
              <User className="h-7 w-7 text-primary" />
            </div>
            <div>
              <h3 className="font-semibold text-foreground">{user.firstName} {user.lastName}</h3>
              <p className="text-sm text-muted-foreground">{user.email}</p>
              {user.phone && <p className="text-sm text-muted-foreground">{user.phone}</p>}
            </div>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="spaces">
        <TabsList className="mb-6">
          <TabsTrigger value="spaces" data-testid="tab-my-spaces">
            <Building2 className="mr-1.5 h-4 w-4" />
            Espaces ({spaceBookings.length})
          </TabsTrigger>
          <TabsTrigger value="trainings" data-testid="tab-my-trainings">
            <GraduationCap className="mr-1.5 h-4 w-4" />
            Formations ({trainingBookings.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="spaces">
          {bookingsLoading ? (
            <div className="space-y-4">
              {[1, 2].map(i => <Skeleton key={i} className="h-24 rounded-lg" />)}
            </div>
          ) : spaceBookings.length === 0 ? (
            <Card className="border-0 shadow-md">
              <CardContent className="py-12 text-center">
                <Building2 className="mx-auto h-10 w-10 text-muted-foreground/40 mb-3" />
                <p className="text-muted-foreground">Aucune réservation d'espace</p>
                <Link href="/reservation">
                  <Button variant="outline" className="mt-4" data-testid="button-book-space">Réserver un espace</Button>
                </Link>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {spaceBookings.map(booking => (
                <Card key={booking.id} className="border-0 shadow-md" data-testid={`card-booking-${booking.id}`}>
                  <CardContent className="p-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 shrink-0">
                        <Building2 className="h-5 w-5 text-primary" />
                      </div>
                      <div>
                        <h4 className="font-medium text-foreground">{booking.space?.name || "Espace"}</h4>
                        <div className="flex flex-wrap items-center gap-2 mt-0.5">
                          <span className="text-sm text-muted-foreground">
                            {format(new Date(booking.date), "d MMM yyyy", { locale: fr })}
                          </span>
                          {booking.startTime && (
                            <span className="text-sm text-muted-foreground">
                              {booking.startTime} - {booking.endTime}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-bold text-foreground">{booking.amount}€</span>
                      <Badge variant={statusVariant(booking.status)}>{statusLabel(booking.status)}</Badge>
                      {booking.status === "pending" && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => cancelMutation.mutate(booking.id)}
                          data-testid={`button-cancel-${booking.id}`}
                        >
                          <XCircle className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="trainings">
          {bookingsLoading ? (
            <div className="space-y-4">
              {[1, 2].map(i => <Skeleton key={i} className="h-24 rounded-lg" />)}
            </div>
          ) : trainingBookings.length === 0 ? (
            <Card className="border-0 shadow-md">
              <CardContent className="py-12 text-center">
                <GraduationCap className="mx-auto h-10 w-10 text-muted-foreground/40 mb-3" />
                <p className="text-muted-foreground">Aucune inscription à une formation</p>
                <Link href="/reservation">
                  <Button variant="outline" className="mt-4" data-testid="button-book-training">S'inscrire à une formation</Button>
                </Link>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {trainingBookings.map(booking => (
                <Card key={booking.id} className="border-0 shadow-md" data-testid={`card-booking-${booking.id}`}>
                  <CardContent className="p-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 shrink-0">
                        <GraduationCap className="h-5 w-5 text-primary" />
                      </div>
                      <div>
                        <h4 className="font-medium text-foreground">{booking.training?.title || "Formation"}</h4>
                        <span className="text-sm text-muted-foreground">
                          {format(new Date(booking.date), "d MMM yyyy", { locale: fr })}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-bold text-foreground">{booking.amount}€</span>
                      <Badge variant={statusVariant(booking.status)}>{statusLabel(booking.status)}</Badge>
                    </div>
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
