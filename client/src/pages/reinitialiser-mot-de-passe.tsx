import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { KeyRound, CheckCircle2, AlertCircle } from "lucide-react";

const resetSchema = z.object({
  password: z.string().min(10, "Minimum 10 caractères"),
  confirm: z.string().min(10, "Minimum 10 caractères"),
}).refine((d) => d.password === d.confirm, {
  message: "Les mots de passe ne correspondent pas",
  path: ["confirm"],
});

export default function ReinitialiserMotDePasse() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);

  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get("token"));

  useEffect(() => {
    if (!token) setTokenError("Lien invalide. Veuillez recommencer la procédure.");
    else window.history.replaceState(null, "", window.location.pathname);
  }, [token]);

  const form = useForm<z.infer<typeof resetSchema>>({
    resolver: zodResolver(resetSchema),
    defaultValues: { password: "", confirm: "" },
  });

  async function handleSubmit(data: z.infer<typeof resetSchema>) {
    if (!token) return;
    setLoading(true);
    try {
      const res = await apiRequest("POST", "/api/auth/reset-password", { token, password: data.password });
      if (!res.ok) {
        const err = await res.json();
        toast({ title: "Erreur", description: err.message, variant: "destructive" });
        return;
      }
      setSuccess(true);
    } catch (e: any) {
      toast({ title: "Erreur", description: e.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-start justify-center px-4 pt-16 pb-16">
      <Card className="w-full max-w-md border-0 shadow-lg">
        <CardContent className="p-6 sm:p-8">
          <div className="text-center mb-6">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
              {success ? (
                <CheckCircle2 className="h-6 w-6 text-green-600" />
              ) : (
                <KeyRound className="h-6 w-6 text-primary" />
              )}
            </div>
            <h1 className="font-serif text-xl font-bold text-foreground">
              {success ? "Mot de passe mis à jour" : "Nouveau mot de passe"}
            </h1>
            {!success && !tokenError && (
              <p className="mt-1 text-sm text-muted-foreground">
                Choisissez un nouveau mot de passe sécurisé.
              </p>
            )}
          </div>

          {tokenError && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-destructive">{tokenError}</p>
                <button
                  onClick={() => setLocation("/connexion")}
                  className="mt-2 text-sm underline text-destructive hover:opacity-80"
                >
                  Retour à la connexion
                </button>
              </div>
            </div>
          )}

          {success && (
            <div className="space-y-4 text-center">
              <div className="rounded-lg border border-green-200 bg-green-50 dark:bg-green-950/20 dark:border-green-800 p-4 text-sm text-green-800 dark:text-green-300">
                Votre mot de passe a bien été réinitialisé. Vous pouvez maintenant vous connecter.
              </div>
              <Button className="w-full" onClick={() => setLocation("/connexion")} data-testid="button-go-login">
                Se connecter
              </Button>
            </div>
          )}

          {!tokenError && !success && (
            <Form {...form}>
              <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
                <FormField
                  control={form.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Nouveau mot de passe</FormLabel>
                      <FormControl>
                        <Input
                          type="password"
                          placeholder="10 caractères minimum"
                          autoComplete="new-password"
                          {...field}
                          data-testid="input-new-password"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="confirm"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Confirmer le mot de passe</FormLabel>
                      <FormControl>
                        <Input
                          type="password"
                          placeholder="Répétez le mot de passe"
                          autoComplete="new-password"
                          {...field}
                          data-testid="input-confirm-password"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <Button type="submit" className="w-full" disabled={loading} data-testid="button-reset-submit">
                  {loading ? "Mise à jour…" : "Réinitialiser le mot de passe"}
                </Button>
                <p className="text-center text-xs text-muted-foreground">
                  <button type="button" onClick={() => setLocation("/connexion")} className="underline hover:text-foreground transition-colors">
                    Retour à la connexion
                  </button>
                </p>
              </form>
            </Form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
