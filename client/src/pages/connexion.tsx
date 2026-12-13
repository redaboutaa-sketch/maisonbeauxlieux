import { useState, useEffect } from "react";
import { useLocation, useSearch } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth";
import { apiRequest } from "@/lib/queryClient";
import { LogIn, UserPlus, KeyRound, ArrowLeft } from "lucide-react";

const loginSchema = z.object({
  email: z.string().email("Adresse e-mail invalide"),
  password: z.string().min(6, "Le mot de passe doit contenir au moins 6 caractères"),
});

const registerSchema = z.object({
  firstName: z.string().min(2, "Le prénom est requis"),
  lastName: z.string().min(2, "Le nom est requis"),
  email: z.string().email("Adresse e-mail invalide"),
  password: z.string().min(6, "Le mot de passe doit contenir au moins 6 caractères"),
  phone: z.string().optional(),
});

const forgotSchema = z.object({
  email: z.string().email("Adresse e-mail invalide"),
});

export default function Connexion() {
  const [, setLocation] = useLocation();
  const params = new URLSearchParams(useSearch());
  const requestedView = params.get("vue");
  // Lien « Payer ma réservation » : la demande visée est rouverte après connexion (identifiant de dossier, aucune donnée personnelle).
  const thread = params.get("fil");
  const threadParam = thread && /^[0-9a-f-]{36}$/i.test(thread) ? `&fil=${thread}` : "";
  const destination = requestedView === "messages" || requestedView === "equipe"
    ? `/mon-compte?vue=${requestedView}${requestedView === "messages" ? threadParam : ""}` : "/mon-compte";
  const { toast } = useToast();
  const { login, register, user, isLoading } = useAuth();
  const [loading, setLoading] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const [emailSent, setEmailSent] = useState(false);

  const loginForm = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const registerForm = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
    defaultValues: { firstName: "", lastName: "", email: "", password: "", phone: "" },
  });

  const forgotForm = useForm<z.infer<typeof forgotSchema>>({
    resolver: zodResolver(forgotSchema),
    defaultValues: { email: "" },
  });

  useEffect(() => {
    if (!isLoading && user) {
      setLocation(destination);
    }
  }, [user, isLoading, destination, setLocation]);

  async function handleLogin(data: z.infer<typeof loginSchema>) {
    setLoading(true);
    try {
      await login(data.email, data.password);
      setLocation(destination);
    } catch (e: any) {
      toast({ title: "Erreur", description: e.message || "Identifiants invalides", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(data: z.infer<typeof registerSchema>) {
    setLoading(true);
    try {
      await register(data);
      setLocation(destination);
    } catch (e: any) {
      toast({ title: "Erreur", description: e.message || "Impossible de créer le compte", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }

  async function handleForgot(data: z.infer<typeof forgotSchema>) {
    setLoading(true);
    try {
      const res = await apiRequest("POST", "/api/auth/forgot-password", { email: data.email });
      if (!res.ok) {
        const json = await res.json();
        throw new Error(json.message || "Erreur lors de l'envoi");
      }
      setEmailSent(true);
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

          {/* — Mot de passe oublié — */}
          {showForgot ? (
            <div>
              <button
                onClick={() => { setShowForgot(false); forgotForm.reset(); }}
                className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-5 transition-colors"
                data-testid="button-back-to-login"
              >
                <ArrowLeft className="h-4 w-4" /> Retour à la connexion
              </button>

              <div className="text-center mb-6">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
                  <KeyRound className="h-6 w-6 text-primary" />
                </div>
                <h1 className="font-serif text-xl font-bold text-foreground">Mot de passe oublié</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  Saisissez votre adresse e-mail pour générer un lien de réinitialisation.
                </p>
              </div>

              {emailSent ? (
                <div className="space-y-4" data-testid="section-email-sent">
                  <div className="rounded-lg border border-green-200 bg-green-50 dark:bg-green-950/20 dark:border-green-800 p-4 text-sm text-green-800 dark:text-green-300 leading-relaxed">
                    <p className="font-semibold mb-1">Demande reçue</p>
                    <p>Si cette adresse est associée à un compte, vérifiez votre boîte de réception pour retrouver le lien de réinitialisation.</p>
                    <p className="mt-2 text-xs opacity-80">Ce lien sera valable <strong>1 heure</strong>. Pensez à vérifier vos courriers indésirables.</p>
                  </div>
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => { setShowForgot(false); setEmailSent(false); forgotForm.reset(); }}
                    data-testid="button-back-after-sent"
                  >
                    Retour à la connexion
                  </Button>
                </div>
              ) : (
                <Form {...forgotForm}>
                  <form onSubmit={forgotForm.handleSubmit(handleForgot)} className="space-y-4">
                    <FormField
                      control={forgotForm.control}
                      name="email"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Adresse e-mail</FormLabel>
                          <FormControl>
                            <Input
                              type="email"
                              placeholder="votre@email.com"
                              autoComplete="email"
                              {...field}
                              data-testid="input-forgot-email"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <Button type="submit" className="w-full" disabled={loading} data-testid="button-forgot-submit">
                      {loading ? "Envoi en cours…" : "Envoyer le lien par e-mail"}
                    </Button>
                  </form>
                </Form>
              )}
            </div>
          ) : (

            /* — Connexion / Inscription — */
            <>
              <div className="text-center mb-6">
                <h1 className="font-serif text-2xl font-bold text-foreground" data-testid="text-auth-title">
                  Maison <span className="text-primary">Beauxlieux</span>
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  {requestedView === "messages"
                    ? "Connectez-vous pour suivre votre demande et lire les réponses de l’équipe."
                    : "Accédez à votre espace personnel"}
                </p>
              </div>

              <Tabs defaultValue="login">
                <TabsList className="w-full mb-6">
                  <TabsTrigger value="login" className="flex-1" data-testid="tab-login">
                    <LogIn className="mr-1.5 h-4 w-4" />
                    Connexion
                  </TabsTrigger>
                  <TabsTrigger value="register" className="flex-1" data-testid="tab-register">
                    <UserPlus className="mr-1.5 h-4 w-4" />
                    Inscription
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="login">
                  <Form {...loginForm}>
                    <form onSubmit={loginForm.handleSubmit(handleLogin)} className="space-y-4">
                      <FormField
                        control={loginForm.control}
                        name="email"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>E-mail</FormLabel>
                            <FormControl>
                              <Input
                                type="email"
                                placeholder="votre@email.com"
                                autoComplete="email"
                                {...field}
                                data-testid="input-login-email"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={loginForm.control}
                        name="password"
                        render={({ field }) => (
                          <FormItem>
                            <div className="flex items-center justify-between">
                              <FormLabel>Mot de passe</FormLabel>
                              <button
                                type="button"
                                onClick={() => setShowForgot(true)}
                                className="text-xs text-primary hover:underline"
                                data-testid="button-forgot-password"
                              >
                                Mot de passe oublié ?
                              </button>
                            </div>
                            <FormControl>
                              <Input
                                type="password"
                                placeholder="Votre mot de passe"
                                autoComplete="current-password"
                                {...field}
                                data-testid="input-login-password"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <Button type="submit" className="w-full" disabled={loading} data-testid="button-login-submit">
                        {loading ? "Connexion…" : "Se connecter"}
                      </Button>
                    </form>
                  </Form>
                </TabsContent>

                <TabsContent value="register">
                  <Form {...registerForm}>
                    <form onSubmit={registerForm.handleSubmit(handleRegister)} className="space-y-4">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <FormField
                          control={registerForm.control}
                          name="firstName"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Prénom</FormLabel>
                              <FormControl>
                                <Input placeholder="Prénom" autoComplete="given-name" {...field} data-testid="input-register-firstname" />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={registerForm.control}
                          name="lastName"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Nom</FormLabel>
                              <FormControl>
                                <Input placeholder="Nom" autoComplete="family-name" {...field} data-testid="input-register-lastname" />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>
                      <FormField
                        control={registerForm.control}
                        name="email"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>E-mail</FormLabel>
                            <FormControl>
                              <Input type="email" placeholder="votre@email.com" autoComplete="email" {...field} data-testid="input-register-email" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={registerForm.control}
                        name="password"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Mot de passe</FormLabel>
                            <FormControl>
                              <Input type="password" placeholder="6 caractères minimum" autoComplete="new-password" {...field} data-testid="input-register-password" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={registerForm.control}
                        name="phone"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Téléphone (optionnel)</FormLabel>
                            <FormControl>
                              <Input placeholder="06 00 00 00 00" autoComplete="tel" {...field} data-testid="input-register-phone" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <Button type="submit" className="w-full" disabled={loading} data-testid="button-register-submit">
                        {loading ? "Création…" : "Créer mon compte"}
                      </Button>
                    </form>
                  </Form>
                </TabsContent>
              </Tabs>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
