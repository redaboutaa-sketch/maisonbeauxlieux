import { shortSpaceName } from "@shared/agenda";
import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Calendar } from "@/components/ui/calendar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { ArrowRight, CalendarDays, Building2, GraduationCap, CheckCircle2, Clock, PenLine, ShieldCheck } from "lucide-react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import type { Space, Training, TrainingSession } from "@shared/schema";
import { isForfait, FORFAIT_HOURS } from "@shared/schema";
import { SigningModal } from "@/components/signing-modal";

type BookingMode = "space" | "training";

const timeSlots = [
  "09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00"
];

export default function Reservation() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { user } = useAuth();

  const _params = new URLSearchParams(window.location.search);
  const _preTrainingId = _params.get("trainingId") ?? "";
  const _preSpaceId = _params.get("spaceId") ?? "";
  const _isFormation = _params.get("type") === "formation" && !!_preTrainingId;
  const _isEspace = _params.get("type") === "espace" && !!_preSpaceId;

  const [mode, setMode] = useState<BookingMode>(_isFormation ? "training" : "space");
  const [step, setStep] = useState(_isFormation || _isEspace ? 2 : 1);
  const [selectedSpaceId, setSelectedSpaceId] = useState<string>(_preSpaceId);
  const [selectedTrainingId, setSelectedTrainingId] = useState<string>(_preTrainingId);
  const [selectedSessionId, setSelectedSessionId] = useState<string>("");
  const [selectedDate, setSelectedDate] = useState<Date | undefined>();
  const [bookingType, setBookingType] = useState<string>("");
  const [startTime, setStartTime] = useState<string>("");
  const [notes, setNotes] = useState("");
  const [showSigningModal, setShowSigningModal] = useState(false);

  const topRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  const { data: spaces } = useQuery<Space[]>({ queryKey: ["/api/spaces"] });
  const { data: trainings } = useQuery<Training[]>({ queryKey: ["/api/trainings"] });
  const { data: signature } = useQuery<{ id: number; contractSignedAt: string; signatoryName: string } | null>({
    queryKey: ["/api/signatures/my"],
    enabled: !!user,
  });
  const { data: sessions } = useQuery<TrainingSession[]>({
    queryKey: ["/api/training-sessions"],
  });

  const selectedSpace = spaces?.find(s => s.id.toString() === selectedSpaceId);
  const selectedTraining = trainings?.find(t => t.id.toString() === selectedTrainingId);
  const filteredSessions = sessions?.filter(
    s => s.trainingId.toString() === selectedTrainingId && s.status === "open" && s.remainingSeats > 0
  );

  function getPrice(): string {
    if (mode === "space" && selectedSpace) {
      if (bookingType === "half_day") return selectedSpace.halfDayPrice ?? "0";
      if (bookingType === "full_day") return selectedSpace.dayPrice ?? "0";
      if (bookingType === "forfait_10h") return selectedSpace.price10h ?? "0";
      if (bookingType === "forfait_30h") return selectedSpace.price30h ?? "0";
      if (bookingType === "forfait_60h") return selectedSpace.price60h ?? "0";
      if (bookingType === "forfait_90h") return selectedSpace.price90h ?? "0";
    }
    if (mode === "training" && selectedTraining) {
      return selectedTraining.price;
    }
    return "0";
  }

  function getForfaitLabel(bt: string): string {
    if (bt === "forfait_10h") return "Forfait 10h";
    if (bt === "forfait_30h") return "Forfait 30h";
    if (bt === "forfait_60h") return "Forfait 60h";
    if (bt === "forfait_90h") return "Forfait 90h";
    if (bt === "half_day") return "½ Journée";
    if (bt === "full_day") return "Journée complète";
    return bt;
  }

  function getEndTime(): string {
    if (bookingType === "half_day") return startTime === "09:00" ? "13:00" : "19:00";
    if (bookingType === "full_day") return "19:00";
    return "—";
  }

  const bookMutation = useMutation({
    mutationFn: async () => {
      const body: any = {
        bookingType: mode === "training" ? "training" : bookingType,
        amount: getPrice(),
        status: "pending",
        paymentStatus: "pending",
        notes: notes || null,
      };

      if (mode === "space") {
        body.spaceId = parseInt(selectedSpaceId);
        if (!isForfait(bookingType)) {
          body.date = selectedDate?.toISOString();
          body.startTime = bookingType === "full_day" ? "09:00" : startTime;
          body.endTime = getEndTime();
        }
        // Forfait: no date, no startTime/endTime — will be planned later from Mon Espace
      } else {
        body.trainingSessionId = parseInt(selectedSessionId);
        const session = sessions?.find(s => s.id.toString() === selectedSessionId);
        body.date = session?.startDate;
      }

      const res = await apiRequest("POST", "/api/bookings", body);
      return res.json();
    },
    onSuccess: (booking: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/bookings"] });
      setLocation(`/paiement?bookingId=${booking.id}`);
    },
    onError: (e: any) => {
      toast({ title: "Erreur", description: e.message || "Impossible de créer la réservation", variant: "destructive" });
    },
  });

  const isForfaitSelected = isForfait(bookingType);

  function canProceed(): boolean {
    if (step === 1) return mode === "space" ? !!selectedSpaceId : !!selectedTrainingId;
    if (step === 2) {
      if (mode === "training") return !!selectedSessionId;
      if (isForfaitSelected) return !!bookingType; // forfait: no date needed
      return !!selectedDate && !!bookingType;
    }
    if (step === 3) {
      if (mode === "space" && !isForfaitSelected && bookingType !== "full_day") return !!startTime;
      return true;
    }
    return true;
  }

  function handleNext() {
    if (!user && (step === 3 || (step === 2 && (mode === "training" || isForfaitSelected)))) {
      toast({ title: "Connexion requise", description: "Veuillez vous connecter pour finaliser votre réservation." });
      setLocation("/connexion");
      return;
    }
    if (step === 4) {
      bookMutation.mutate();
      return;
    }
    if (mode === "training" && step === 2) {
      if (!user) {
        toast({ title: "Connexion requise", description: "Veuillez vous connecter pour finaliser votre réservation." });
        setLocation("/connexion");
        return;
      }
      setStep(4);
      return;
    }
    // For forfait bookings: skip step 3, go directly to step 4 with signing check
    if (mode === "space" && step === 2 && isForfaitSelected) {
      if (!user) {
        toast({ title: "Connexion requise", description: "Veuillez vous connecter pour finaliser votre réservation." });
        setLocation("/connexion");
        return;
      }
      if (!signature) { setShowSigningModal(true); return; }
      setStep(4);
      return;
    }
    // For space bookings (non-forfait): require contract signing before step 4
    if (mode === "space" && step === 3 && !signature) {
      setShowSigningModal(true);
      return;
    }
    setStep(s => s + 1);
  }

  if (step === 5) {
    return (
      <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-16">
        <Card className="w-full max-w-md border-0 shadow-lg text-center">
          <CardContent className="py-16">
            <div className="mx-auto mb-4 inline-flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
              <CheckCircle2 className="h-8 w-8 text-primary" />
            </div>
            <h2 className="font-serif text-2xl font-bold text-foreground" data-testid="text-booking-success">
              Réservation confirmée
            </h2>
            <p className="mt-2 text-muted-foreground">
              Votre réservation a été enregistrée avec succès. Vous pouvez la consulter dans votre espace client.
            </p>
            <Button className="mt-6" onClick={() => setLocation("/mon-compte")} data-testid="button-go-account">
              Mon espace client
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div>
      <section className="bg-gradient-to-br from-background via-accent/20 to-background py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <h1 className="font-serif text-3xl font-bold text-foreground sm:text-4xl lg:text-5xl" data-testid="text-reservation-title">
              Réserver
            </h1>
            <p className="mt-4 text-lg text-muted-foreground">
              Réservez un espace ou inscrivez-vous à une formation en quelques étapes.
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="mb-8 flex items-center justify-center gap-2">
          {[1, 2, 3, 4].slice(0, (mode === "training" || (mode === "space" && isForfaitSelected)) ? 3 : 4).map(s => (
            <div key={s} className="flex items-center gap-2">
              <div className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-medium ${
                step >= s ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
              }`}>
                {step > s ? <CheckCircle2 className="h-4 w-4" /> : s}
              </div>
              {s < (mode === "training" ? 3 : 4) && (
                <div className={`h-0.5 w-8 ${step > s ? "bg-primary" : "bg-muted"}`} />
              )}
            </div>
          ))}
        </div>

        <div className="mb-6 flex justify-center gap-2">
          <Button
            variant={mode === "space" ? "default" : "outline"}
            onClick={() => { setMode("space"); setStep(1); }}
            data-testid="button-mode-space"
          >
            <Building2 className="mr-1.5 h-4 w-4" />
            Espace
          </Button>
          <Button
            variant={mode === "training" ? "default" : "outline"}
            onClick={() => { setMode("training"); setStep(1); }}
            data-testid="button-mode-training"
          >
            <GraduationCap className="mr-1.5 h-4 w-4" />
            Formation
          </Button>
        </div>

        <Card className="border-0 shadow-md">
          <CardContent className="p-6 sm:p-8">
            {step === 1 && mode === "space" && (
              <div>
                <h2 className="font-serif text-xl font-bold text-foreground mb-4">Choisir un espace</h2>
                <div className="space-y-3">
                  {[...(spaces ?? [])].sort((a, b) => {
                    const surfaceDiff = (a.surface ?? 0) - (b.surface ?? 0);
                    if (surfaceDiff !== 0) return surfaceDiff;
                    return parseFloat(a.halfDayPrice ?? "0") - parseFloat(b.halfDayPrice ?? "0");
                  }).map(space => (
                    <div
                      key={space.id}
                      className={`cursor-pointer rounded-lg border p-4 transition-colors ${
                        selectedSpaceId === space.id.toString()
                          ? "border-primary bg-primary/5"
                          : "border-border"
                      }`}
                      onClick={() => setSelectedSpaceId(space.id.toString())}
                      data-testid={`select-space-${space.id}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <h3 className="font-semibold text-foreground">{shortSpaceName(space.name)}</h3>
                          <p className="text-sm text-muted-foreground">{space.surface} m² — {space.capacity}</p>
                        </div>
                        <span className="text-sm font-medium text-primary">dès {space.halfDayPrice}€ / ½ j</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {step === 1 && mode === "training" && (
              <div>
                <h2 className="font-serif text-xl font-bold text-foreground mb-4">Choisir une formation</h2>
                <div className="space-y-3">
                  {trainings?.map(training => (
                    <div
                      key={training.id}
                      className={`cursor-pointer rounded-lg border p-4 transition-colors ${
                        selectedTrainingId === training.id.toString()
                          ? "border-primary bg-primary/5"
                          : "border-border"
                      }`}
                      onClick={() => setSelectedTrainingId(training.id.toString())}
                      data-testid={`select-training-${training.id}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <h3 className="font-semibold text-foreground">{training.title}</h3>
                          <p className="text-sm text-muted-foreground">{training.duration}</p>
                        </div>
                        <span className="text-lg font-bold text-primary">{training.price}€</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {step === 2 && mode === "space" && (
              <div className="space-y-6">
                <div>
                  <h2 className="font-serif text-xl font-bold text-foreground mb-1">Choisir une formule</h2>
                  <p className="text-sm text-muted-foreground">Réservation à la journée ou forfait d'heures</p>
                </div>

                {/* Séance unique — nécessite une date */}
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Séance à la carte</p>
                  <div className="space-y-2">
                    {[
                      { value: "half_day", label: "½ Journée (4h)", desc: "Matin 09h–13h ou après-midi 14h–19h", price: selectedSpace?.halfDayPrice },
                      { value: "full_day", label: "Journée (10h)", desc: "09h–19h, journée complète", price: selectedSpace?.dayPrice },
                    ].map(opt => (
                      <div
                        key={opt.value}
                        className={`cursor-pointer rounded-lg border p-3 transition-colors ${
                          bookingType === opt.value ? "border-primary bg-primary/5" : "border-border"
                        }`}
                        onClick={() => { setBookingType(opt.value); setSelectedDate(undefined); }}
                        data-testid={`select-type-${opt.value}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <span className="text-sm font-medium text-foreground">{opt.label}</span>
                            <p className="text-xs text-muted-foreground">{opt.desc}</p>
                          </div>
                          <span className="font-bold text-primary shrink-0">{opt.price}€</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Forfaits horaires — pas de date immédiate */}
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Forfaits horaires</p>
                  <div className="space-y-2">
                    {[
                      { value: "forfait_10h", label: "Forfait 10h", desc: "10h à planifier depuis Mon espace", price: selectedSpace?.price10h },
                      { value: "forfait_30h", label: "Forfait 30h", desc: "30h à planifier depuis Mon espace", price: selectedSpace?.price30h },
                      { value: "forfait_60h", label: "Forfait 60h", desc: "60h à planifier depuis Mon espace", price: selectedSpace?.price60h },
                      { value: "forfait_90h", label: "Forfait 90h", desc: "90h à planifier depuis Mon espace", price: selectedSpace?.price90h },
                    ].map(opt => (
                      <div
                        key={opt.value}
                        className={`cursor-pointer rounded-lg border p-3 transition-colors ${
                          bookingType === opt.value ? "border-primary bg-primary/5" : "border-border"
                        }`}
                        onClick={() => { setBookingType(opt.value); setSelectedDate(undefined); }}
                        data-testid={`select-type-${opt.value}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <span className="text-sm font-medium text-foreground">{opt.label}</span>
                            <p className="text-xs text-muted-foreground">{opt.desc}</p>
                          </div>
                          {opt.price ? <span className="font-bold text-primary shrink-0">{opt.price}€</span> : null}
                        </div>
                      </div>
                    ))}
                  </div>
                  {isForfaitSelected && (
                    <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50 dark:bg-blue-950/20 dark:border-blue-800 px-4 py-3 flex items-start gap-2">
                      <Clock className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400 mt-0.5" />
                      <p className="text-xs text-blue-700 dark:text-blue-300">
                        <strong>Pas de date à choisir maintenant.</strong> Après l'achat de votre forfait, vous pourrez réserver vos créneaux heure par heure directement depuis votre espace client.
                      </p>
                    </div>
                  )}
                </div>

                {/* Date picker — uniquement pour les séances à la carte */}
                {!isForfaitSelected && bookingType && (
                  <div>
                    <p className="text-sm font-medium text-foreground mb-2">Sélectionnez une date</p>
                    <Calendar
                      mode="single"
                      selected={selectedDate}
                      onSelect={setSelectedDate}
                      disabled={(date) => date < new Date() || date.getDay() === 0}
                      className="rounded-lg border"
                    />
                  </div>
                )}
              </div>
            )}

            {step === 2 && mode === "training" && (
              <div>
                <h2 className="font-serif text-xl font-bold text-foreground mb-4">Choisir une session</h2>
                {filteredSessions && filteredSessions.length > 0 ? (
                  <div className="space-y-3">
                    {filteredSessions.map(session => (
                      <div
                        key={session.id}
                        className={`cursor-pointer rounded-lg border p-4 transition-colors ${
                          selectedSessionId === session.id.toString()
                            ? "border-primary bg-primary/5"
                            : "border-border"
                        }`}
                        onClick={() => setSelectedSessionId(session.id.toString())}
                        data-testid={`select-session-${session.id}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <CalendarDays className="h-4 w-4 text-primary" />
                            <span className="font-medium text-foreground">
                              {format(new Date(session.startDate), "d MMMM yyyy", { locale: fr })}
                            </span>
                          </div>
                          <Badge variant="secondary">{session.remainingSeats} places</Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-muted-foreground">Aucune session disponible pour cette formation.</p>
                )}
              </div>
            )}

            {step === 3 && mode === "space" && !isForfaitSelected && (
              <div>
                <h2 className="font-serif text-xl font-bold text-foreground mb-4">
                  {bookingType === "full_day" ? "Notes" : "Choisir un créneau"}
                </h2>
                {bookingType === "half_day" && (
                  <div className="mb-6">
                    <p className="text-sm font-medium text-foreground mb-2">Heure de début</p>
                    <Select value={startTime} onValueChange={setStartTime}>
                      <SelectTrigger data-testid="select-start-time">
                        <SelectValue placeholder="Choisir une heure" />
                      </SelectTrigger>
                      <SelectContent>
                        {["09:00", "14:00"].map(t => (
                          <SelectItem key={t} value={t}>{t}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <div>
                  <p className="text-sm font-medium text-foreground mb-2">Notes (optionnel)</p>
                  <Textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Informations complémentaires..."
                    rows={3}
                    data-testid="input-booking-notes"
                  />
                </div>
              </div>
            )}

            {step === 4 && (
              <div>
                <h2 className="font-serif text-xl font-bold text-foreground mb-4">Récapitulatif</h2>
                <div className="space-y-3 rounded-lg bg-muted/30 p-4">
                  {mode === "space" && selectedSpace && (
                    <>
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Espace</span>
                        <span className="font-medium text-foreground">{shortSpaceName(selectedSpace.name)}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Formule</span>
                        <span className="font-medium text-foreground">{getForfaitLabel(bookingType)}</span>
                      </div>
                      {!isForfaitSelected && (
                        <>
                          <div className="flex justify-between text-sm">
                            <span className="text-muted-foreground">Date</span>
                            <span className="font-medium text-foreground">
                              {selectedDate && format(selectedDate, "d MMMM yyyy", { locale: fr })}
                            </span>
                          </div>
                          {bookingType !== "full_day" && startTime && (
                            <div className="flex justify-between text-sm">
                              <span className="text-muted-foreground">Créneau</span>
                              <span className="font-medium text-foreground">{startTime} - {getEndTime()}</span>
                            </div>
                          )}
                        </>
                      )}
                    </>
                  )}
                  {mode === "training" && selectedTraining && (
                    <>
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Formation</span>
                        <span className="font-medium text-foreground">{selectedTraining.title}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Session</span>
                        <span className="font-medium text-foreground">
                          {sessions?.find(s => s.id.toString() === selectedSessionId) &&
                            format(new Date(sessions.find(s => s.id.toString() === selectedSessionId)!.startDate), "d MMMM yyyy", { locale: fr })
                          }
                        </span>
                      </div>
                    </>
                  )}
                  <div className="border-t pt-3 flex justify-between">
                    <span className="font-medium text-foreground">Total</span>
                    <span className="text-xl font-bold text-primary">{getPrice()}€</span>
                  </div>
                </div>
                {mode === "space" && isForfaitSelected && (
                  <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 dark:bg-blue-950/20 dark:border-blue-800 p-4 space-y-1">
                    <div className="flex items-center gap-2 text-blue-700 dark:text-blue-400 font-medium text-sm">
                      <Clock className="h-4 w-4 shrink-0" />
                      Planification des créneaux
                    </div>
                    <p className="text-xs text-blue-700 dark:text-blue-300">
                      Après le paiement, retrouvez votre forfait dans <strong>Mon espace client → Forfaits</strong> pour réserver vos créneaux heure par heure, aux dates de votre choix.
                    </p>
                  </div>
                )}
                {mode === "space" && signature && (
                  <div className="mt-4 flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 dark:bg-green-950/20 dark:border-green-800 px-4 py-3">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-green-600 dark:text-green-400" />
                    <div>
                      <p className="text-sm font-medium text-green-800 dark:text-green-300">Documents contractuels signés</p>
                      <p className="text-xs text-green-700 dark:text-green-400">
                        Signé par {signature.signatoryName} le {format(new Date(signature.contractSignedAt), "d MMMM yyyy", { locale: fr })}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="mt-6 flex items-center justify-between gap-2">
              {step > 1 && (
                <Button variant="outline" onClick={() => setStep(s => s - 1)} data-testid="button-prev-step">
                  Retour
                </Button>
              )}
              <div className="ml-auto">
                <Button
                  onClick={handleNext}
                  disabled={!canProceed() || bookMutation.isPending}
                  data-testid="button-next-step"
                >
                  {step === 4 ? (bookMutation.isPending ? "Chargement..." : "Procéder au paiement") : "Suivant"}
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </section>

      {user && showSigningModal && (
        <SigningModal
          open={showSigningModal}
          user={{ firstName: user.firstName, lastName: user.lastName }}
          onSigned={() => {
            setShowSigningModal(false);
            setStep(4);
          }}
          onClose={() => setShowSigningModal(false)}
        />
      )}
    </div>
  );
}
