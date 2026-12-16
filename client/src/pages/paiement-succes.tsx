import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import {
  CheckCircle2, Loader2, AlertCircle, ArrowRight, Calendar, Wallet
} from "lucide-react";

interface VerifyResult {
  success: boolean;
  paymentType?: string;
  totalAmount?: number;
  depositAmount?: number | null;
  remainingAmount?: number;
}

export default function PaiementSucces() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [verifying, setVerifying] = useState(true);

  const params = new URLSearchParams(window.location.search);
  const bookingId = params.get("bookingId");
  const sessionId = params.get("session_id");
  const paymentType = params.get("paymentType");

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  const verifyMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/payments/verify", {
        bookingId,
        sessionId,
        paymentType,
      });
      return res.json();
    },
    onSuccess: (data: VerifyResult) => {
      setResult(data);
      setVerifying(false);
    },
    onError: () => {
      setVerifying(false);
      setResult({ success: false });
      toast({ title: "Erreur de vérification", description: "Contactez-nous si le paiement a été débité.", variant: "destructive" });
    },
  });

  useEffect(() => {
    if (bookingId && sessionId) {
      verifyMutation.mutate();
    } else {
      setVerifying(false);
      setResult({ success: false });
    }
  }, []);

  const formatPrice = (n: number) =>
    new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(n);

  const isDeposit = result?.paymentType === "deposit";

  if (verifying) {
    return (
      <div className="flex min-h-[calc(100vh-5rem)] flex-col items-center justify-center gap-4 bg-gradient-to-b from-[hsl(var(--warm-beige))] to-background px-4">
        <Loader2 className="h-10 w-10 animate-spin text-primary" data-testid="loader-verifying" />
        <p className="text-muted-foreground">Vérification du paiement en cours…</p>
      </div>
    );
  }

  if (!result?.success) {
    return (
      <div className="flex min-h-[calc(100vh-5rem)] flex-col items-center justify-center px-4 py-16 bg-gradient-to-b from-[hsl(var(--warm-beige))] to-background">
        <Card className="w-full max-w-md shadow-lg border-0">
          <CardContent className="py-12 text-center">
            <div className="mx-auto mb-4 inline-flex h-16 w-16 items-center justify-center rounded-full bg-destructive/10">
              <AlertCircle className="h-8 w-8 text-destructive" />
            </div>
            <h2 className="font-serif text-2xl font-bold" data-testid="text-payment-failed">
              Paiement non confirmé
            </h2>
            <p className="mt-2 text-muted-foreground">
              Votre paiement n'a pas pu être confirmé. Aucun montant n'a été débité.
            </p>
            <div className="mt-6 space-y-2">
              <Button className="w-full" onClick={() => setLocation(`/paiement?bookingId=${bookingId}`)}>
                Réessayer le paiement
              </Button>
              <Button variant="ghost" className="w-full" onClick={() => setLocation("/mon-compte")}>
                Mon espace client
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex min-h-[calc(100vh-5rem)] flex-col items-center justify-center px-4 py-16 bg-gradient-to-b from-[hsl(var(--warm-beige))] to-background">
      <div className="w-full max-w-md">
        <Card className="shadow-lg border-0" data-testid="card-payment-success">
          <CardContent className="py-12 text-center">
            <div className="mx-auto mb-4 inline-flex h-16 w-16 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/30">
              <CheckCircle2 className="h-8 w-8 text-green-600" />
            </div>

            <p className="text-sm uppercase tracking-widest text-muted-foreground font-medium mb-2">
              Maison Beaux Lieux
            </p>
            <h2 className="font-serif text-2xl font-bold text-foreground" data-testid="text-success-title">
              {isDeposit ? "Place réservée !" : "Réservation confirmée !"}
            </h2>
            <p className="mt-2 text-muted-foreground">
              {isDeposit
                ? "Votre acompte a bien été reçu. Votre place est réservée."
                : "Votre paiement a été accepté. Votre réservation est confirmée."}
            </p>

            {/* Résumé paiement */}
            <div className="mt-6 rounded-xl bg-muted/40 p-4 text-left space-y-2">
              {isDeposit ? (
                <>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-green-500" /> Acompte réglé
                    </span>
                    <span className="font-semibold text-green-600" data-testid="text-deposit-paid">
                      {result.depositAmount ? formatPrice(result.depositAmount) : "—"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground flex items-center gap-1.5">
                      <Wallet className="h-3.5 w-3.5 text-amber-500" /> Solde restant
                    </span>
                    <span className="font-semibold text-amber-700 dark:text-amber-400" data-testid="text-remaining-amount">
                      {result.remainingAmount ? formatPrice(result.remainingAmount) : "—"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-sm border-t pt-2 mt-1">
                    <span className="text-muted-foreground">Total formation</span>
                    <span className="font-bold" data-testid="text-total-confirmed">
                      {result.totalAmount ? formatPrice(result.totalAmount) : "—"}
                    </span>
                  </div>
                </>
              ) : (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-green-500" /> Montant réglé
                  </span>
                  <span className="font-bold text-green-600" data-testid="text-amount-paid">
                    {result.totalAmount ? formatPrice(result.totalAmount) : "—"}
                  </span>
                </div>
              )}
            </div>

            {isDeposit && result.remainingAmount && (
              <div className="mt-4 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/20 p-3 text-xs text-amber-800 dark:text-amber-300 text-left">
                <p className="font-medium mb-0.5">Solde à régler</p>
                <p>Vous pouvez compléter votre paiement depuis votre espace client, ou utiliser un financement CPF / OPCO / FAFCEA / AIF pour le solde.</p>
              </div>
            )}

            <div className="mt-6 space-y-2">
              {isDeposit && (
                <Button
                  className="w-full"
                  onClick={() => setLocation(`/paiement?bookingId=${bookingId}&complete=1`)}
                  data-testid="button-complete-payment"
                >
                  <Wallet className="mr-2 h-4 w-4" />
                  Compléter mon paiement
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              )}
              <Button
                variant={isDeposit ? "outline" : "default"}
                className="w-full"
                onClick={() => setLocation("/mon-compte")}
                data-testid="button-go-account"
              >
                <Calendar className="mr-2 h-4 w-4" />
                Mon espace client
              </Button>
            </div>
          </CardContent>
        </Card>

        <p className="mt-4 text-center text-xs text-muted-foreground/60">
          Un email de confirmation vous a été envoyé. · 21 Bis Rue de Faches, 59175 Vendeville
        </p>
      </div>
    </div>
  );
}
