import { shortSpaceName } from "@shared/agenda";
import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth";
import { apiRequest } from "@/lib/queryClient";
import {
  ShieldCheck, CreditCard, CheckCircle2, ArrowRight, Lock,
  CalendarDays, Clock, Loader2, Info
} from "lucide-react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";

type PaymentType = "full" | "deposit";

interface BookingDetail {
  id: number;
  bookingType: string;
  amount: string;
  date: string;
  startTime?: string;
  endTime?: string;
  paymentStatus: string;
  depositAmount?: string;
  paymentType?: string;
  space?: { name: string; address?: string };
  training?: { title: string; duration?: string };
}

export default function Paiement() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { user } = useAuth();
  const [selected, setSelected] = useState<PaymentType>("full");
  const [isRedirecting, setIsRedirecting] = useState(false);

  const params = new URLSearchParams(window.location.search);
  const bookingId = params.get("bookingId");
  const completeDeposit = params.get("complete") === "1";

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    if (!user) setLocation("/connexion");
  }, [user]);

  const { data: booking, isLoading } = useQuery<BookingDetail>({
    queryKey: ["/api/bookings", bookingId],
    enabled: !!bookingId && !!user,
  });

  const checkoutMutation = useMutation({
    mutationFn: async (paymentType: string) => {
      const res = await apiRequest("POST", "/api/payments/create-checkout", {
        bookingId: parseInt(bookingId!),
        paymentType,
      });
      return res.json();
    },
    onSuccess: (data: { url: string }) => {
      setIsRedirecting(true);
      window.location.href = data.url;
    },
    onError: (e: any) => {
      setIsRedirecting(false);
      toast({ title: "Erreur", description: e.message || "Impossible d'initier le paiement", variant: "destructive" });
    },
  });

  if (!bookingId) {
    return (
      <div className="flex min-h-[calc(100vh-5rem)] items-center justify-center">
        <p className="text-muted-foreground">Réservation introuvable.</p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex min-h-[calc(100vh-5rem)] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!booking) {
    return (
      <div className="flex min-h-[calc(100vh-5rem)] items-center justify-center">
        <p className="text-muted-foreground">Réservation introuvable ou accès refusé.</p>
      </div>
    );
  }

  const total = parseFloat(booking.amount);
  const depositAmt = Math.round(total * 0.20 * 100) / 100;
  const remainingAmt = Math.round((total - depositAmt) * 100) / 100;
  const isFormation = booking.bookingType === "training";

  const formatPrice = (n: number) =>
    new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(n);

  const bookingDate = booking.date ? new Date(booking.date) : null;

  function handlePay() {
    const paymentType = completeDeposit ? "remaining" : selected;
    checkoutMutation.mutate(paymentType);
  }

  return (
    <div className="min-h-[calc(100vh-5rem)] bg-gradient-to-b from-[hsl(var(--warm-beige))] to-background py-10 px-4">
      <div className="mx-auto max-w-2xl">
        <div className="mb-8 text-center">
          <p className="text-sm uppercase tracking-widest text-muted-foreground font-medium mb-2">Maison Beaux Lieux</p>
          <h1 className="font-serif text-3xl font-bold text-foreground" data-testid="text-payment-title">
            {completeDeposit ? "Solde restant" : "Finaliser votre réservation"}
          </h1>
          <p className="mt-2 text-muted-foreground">
            {completeDeposit
              ? "Réglez le solde restant pour confirmer définitivement."
              : "Choisissez votre mode de règlement sécurisé."}
          </p>
        </div>

        {/* Récapitulatif */}
        <Card className="mb-6 border border-border/60 shadow-sm" data-testid="card-booking-summary">
          <CardContent className="py-6">
            <h2 className="font-semibold text-sm uppercase tracking-wider text-muted-foreground mb-4">
              Récapitulatif
            </h2>
            <div className="space-y-3">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10">
                  <CalendarDays className="h-4 w-4 text-primary" />
                </div>
                <div>
                  <p className="font-medium text-foreground" data-testid="text-booking-type">
                    {isFormation
                      ? (booking.training?.title || "Formation")
                      : (booking.space ? shortSpaceName(booking.space.name) : "Espace")}
                  </p>
                  <p className="text-sm text-muted-foreground capitalize">
                    {isFormation ? "Formation professionnelle" : "Location d'espace"}
                  </p>
                </div>
              </div>

              {bookingDate && (
                <div className="flex items-center gap-3 text-sm text-muted-foreground">
                  <Clock className="ml-0.5 h-4 w-4 shrink-0 text-muted-foreground/60" />
                  <span>{format(bookingDate, "EEEE d MMMM yyyy", { locale: fr })}</span>
                  {booking.startTime && booking.endTime && (
                    <span>· {booking.startTime} – {booking.endTime}</span>
                  )}
                </div>
              )}

              <Separator className="my-1" />

              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Montant total</span>
                <span className="font-bold text-lg text-foreground" data-testid="text-total-amount">
                  {formatPrice(total)}
                </span>
              </div>

              {completeDeposit && booking.depositAmount && (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Acompte déjà réglé</span>
                  <span className="text-green-600 font-medium">− {formatPrice(parseFloat(booking.depositAmount))}</span>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Options de paiement */}
        {!completeDeposit && (
          <div className="mb-6 space-y-3">
            <h2 className="font-semibold text-sm uppercase tracking-wider text-muted-foreground">
              Option de paiement
            </h2>

            {/* Paiement intégral */}
            <button
              onClick={() => setSelected("full")}
              data-testid="button-payment-full"
              className={`w-full rounded-xl border-2 p-4 text-left transition-all ${
                selected === "full"
                  ? "border-primary bg-primary/5 shadow-sm"
                  : "border-border hover:border-primary/40"
              }`}
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                    selected === "full" ? "border-primary" : "border-muted-foreground/40"
                  }`}>
                    {selected === "full" && <div className="h-2.5 w-2.5 rounded-full bg-primary" />}
                  </div>
                  <div>
                    <p className="font-semibold text-foreground">Paiement intégral</p>
                    <p className="text-sm text-muted-foreground mt-0.5">Réglé en une seule fois</p>
                  </div>
                </div>
                <div className="text-right">
                  <Badge variant="secondary" className="text-xs mb-1">Recommandé</Badge>
                  <p className="font-bold text-foreground text-lg" data-testid="text-price-full">
                    {formatPrice(total)}
                  </p>
                </div>
              </div>
              {selected === "full" && (
                <ul className="mt-3 ml-8 space-y-1">
                  <li className="flex items-center gap-2 text-xs text-muted-foreground">
                    <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />
                    Confirmation immédiate
                  </li>
                  <li className="flex items-center gap-2 text-xs text-muted-foreground">
                    <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />
                    Aucune démarche supplémentaire
                  </li>
                </ul>
              )}
            </button>

            {/* Acompte 20% */}
            <button
              onClick={() => setSelected("deposit")}
              data-testid="button-payment-deposit"
              className={`w-full rounded-xl border-2 p-4 text-left transition-all ${
                selected === "deposit"
                  ? "border-primary bg-primary/5 shadow-sm"
                  : "border-border hover:border-primary/40"
              }`}
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                    selected === "deposit" ? "border-primary" : "border-muted-foreground/40"
                  }`}>
                    {selected === "deposit" && <div className="h-2.5 w-2.5 rounded-full bg-primary" />}
                  </div>
                  <div>
                    <p className="font-semibold text-foreground">Acompte de réservation</p>
                    <p className="text-sm text-muted-foreground mt-0.5">20% maintenant, solde ultérieurement</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted-foreground mb-1">Aujourd'hui</p>
                  <p className="font-bold text-foreground text-lg" data-testid="text-price-deposit">
                    {formatPrice(depositAmt)}
                  </p>
                </div>
              </div>
              {selected === "deposit" && (
                <div className="mt-3 ml-8 rounded-lg bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 p-3">
                  <div className="flex gap-2">
                    <Info className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                    <div className="text-xs text-amber-800 dark:text-amber-300 space-y-0.5">
                      <p>Acompte aujourd'hui : <strong>{formatPrice(depositAmt)}</strong></p>
                      <p>Solde restant à régler : <strong>{formatPrice(remainingAmt)}</strong></p>
                      <p className="text-amber-600 dark:text-amber-400">
                        Éligible CPF · OPCO · FAFCEA · AIF
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </button>
          </div>
        )}

        {/* Bouton de paiement */}
        <Button
          className="w-full h-12 text-base font-medium"
          onClick={handlePay}
          disabled={checkoutMutation.isPending || isRedirecting}
          data-testid="button-proceed-payment"
        >
          {checkoutMutation.isPending || isRedirecting ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Redirection vers Stripe...
            </>
          ) : (
            <>
              <Lock className="mr-2 h-4 w-4" />
              {completeDeposit
                ? `Régler le solde — ${formatPrice(total - parseFloat(booking.depositAmount || "0"))}`
                : selected === "full"
                  ? `Payer ${formatPrice(total)}`
                  : `Réserver avec acompte — ${formatPrice(depositAmt)}`}
              <ArrowRight className="ml-2 h-4 w-4" />
            </>
          )}
        </Button>

        {/* Badges de confiance */}
        <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-4 text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-green-500" />
            Paiement 100% sécurisé SSL
          </div>
          <div className="flex items-center gap-1.5">
            <CreditCard className="h-4 w-4 text-blue-500" />
            Stripe — standard international
          </div>
          <div className="flex items-center gap-1.5">
            <Lock className="h-4 w-4 text-muted-foreground/60" />
            Données protégées
          </div>
        </div>

        <p className="mt-4 text-center text-xs text-muted-foreground/60">
          Vous serez redirigé vers la page de paiement sécurisée Stripe.
        </p>
      </div>
    </div>
  );
}
