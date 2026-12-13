import { shortSpaceName } from "@shared/agenda";
import { useEffect, useState, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation, useSearch, Link } from "wouter";
import { bookingHref, bookingLabel } from "@shared/payment-policy";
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
  CalendarClock, History, ShieldCheck, Upload, FileText, Trash2,
  Download, FilePlus, Loader2, PenLine, MessageSquare,
} from "lucide-react";
import { SigningModal } from "@/components/signing-modal";
import { ForfaitSlotModal } from "@/components/forfait-slot-modal";
import { PackPurchase } from "@/components/payment";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { format, isFuture, isPast, parseISO } from "date-fns";
import { fr } from "date-fns/locale";
import type { Booking, Space, Training, ForfaitSlot } from "@shared/schema";
import { isForfait, FORFAIT_HOURS } from "@shared/schema";
import { ClientMessages } from "@/components/support/client-messages";
import { TeamInbox } from "@/components/support/team-inbox";

/** Membres avec un rôle d'équipe explicite : accès direct au planning d'accueil. */
function TeamPlanningLink() {
  const { data } = useQuery<{ role: string }>({ queryKey: ["/api/team/planning/me"], retry: false });
  if (!data || data.role === "agent") return null;
  return <p className="rounded-lg border bg-card p-3 text-sm"><a className="font-medium underline" href="/admin">Ouvrir le planning d’accueil</a> : planning, demandes à traiter et fiches.</p>;
}
import { AgendaDossiers } from "@/components/agenda/admin-dossiers";
import { ONLINE_PAYMENTS_ENABLED } from "@shared/payment-policy";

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
    (!booking.date || isFuture(new Date(booking.date)));

  const isTraining = !!booking.trainingSessionId;
  const label = isTraining
    ? (booking.training?.title || "Formation")
    : (booking.space ? shortSpaceName(booking.space.name) : "Espace");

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
              {booking.date && (
                <span className="text-xs text-muted-foreground">
                  {format(new Date(booking.date), "d MMM yyyy", { locale: fr })}
                </span>
              )}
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

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

const DOCUMENT_LABELS = ["Devis signé", "Financement CPF", "Prise en charge OPCO", "FAFCEA", "AIF", "Pièce d'identité", "Diplôme / Certification", "Autre"] as const;

type DocumentMeta = { id: number; userId: number; originalName: string; fileSize: number; mimeType: string; label: string; createdAt: string };

function SignatureStatusSection() {
  const { user } = useAuth();
  const [showModal, setShowModal] = useState(false);
  const { data: signature, isLoading } = useQuery<{ id: number; contractSignedAt: string; rulesSignedAt: string; signatoryName: string; denomination: string } | null>({
    queryKey: ["/api/signatures/my"],
    enabled: !!user,
  });

  if (!user) return null;

  return (
    <>
      <Card className="border-0 shadow-md" data-testid="section-signature">
        <CardContent className="p-6 space-y-4">
          <h3 className="font-semibold text-foreground flex items-center gap-2">
            <PenLine className="h-4 w-4 text-primary" />
            Documents contractuels
          </h3>
          {isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-4 w-64" />
            </div>
          ) : signature ? (
            <div className="rounded-lg border border-green-200 bg-green-50 dark:bg-green-950/20 dark:border-green-800 p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-green-700 dark:text-green-400 font-medium">
                <CheckCircle2 className="h-4 w-4" />
                Documents signés électroniquement
              </div>
              <p className="text-sm text-green-700 dark:text-green-400">
                Signé par <strong>{signature.signatoryName}</strong> ({signature.denomination})
              </p>
              <p className="text-xs text-green-600 dark:text-green-500">
                Le {format(new Date(signature.contractSignedAt), "d MMMM yyyy 'à' HH:mm", { locale: fr })}
              </p>
              <p className="text-xs text-green-600 dark:text-green-500 mt-1">
                Contrat de mise à disposition · Règlement intérieur prestataires
              </p>
            </div>
          ) : (
            <div className="rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-700 p-4 space-y-3">
              <p className="text-sm text-amber-800 dark:text-amber-300 font-medium">
                Documents contractuels non signés
              </p>
              <p className="text-xs text-amber-700 dark:text-amber-400">
                La signature de votre contrat et du règlement intérieur est obligatoire pour utiliser les espaces de coworking.
              </p>
              <Button size="sm" onClick={() => setShowModal(true)} data-testid="button-open-signing">
                <PenLine className="h-3.5 w-3.5 mr-1.5" />
                Signer les documents
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {showModal && (
        <SigningModal
          open={showModal}
          user={{ firstName: user.firstName, lastName: user.lastName }}
          onSigned={() => {
            setShowModal(false);
            queryClient.invalidateQueries({ queryKey: ["/api/signatures/my"] });
          }}
          onClose={() => setShowModal(false)}
        />
      )}
    </>
  );
}

function DocumentUploadSection() {
  const { toast } = useToast();
  const [isDragging, setIsDragging] = useState(false);
  const [selectedLabel, setSelectedLabel] = useState("Autre");
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: documents, isLoading } = useQuery<DocumentMeta[]>({
    queryKey: ["/api/documents"],
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("DELETE", `/api/documents/${id}`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/documents"] });
      toast({ title: "Document supprimé" });
    },
    onError: (e: any) => {
      toast({ title: "Erreur", description: e.message, variant: "destructive" });
    },
  });

  async function handleFile(file: File) {
    const MAX_SIZE = 5 * 1024 * 1024;
    const ALLOWED = ["application/pdf", "image/jpeg", "image/jpg", "image/png", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"];
    if (file.size > MAX_SIZE) {
      toast({ title: "Fichier trop volumineux", description: "La taille maximale est 5 Mo.", variant: "destructive" });
      return;
    }
    if (!ALLOWED.includes(file.type)) {
      toast({ title: "Format non supporté", description: "Formats acceptés : PDF, JPG, PNG, DOCX", variant: "destructive" });
      return;
    }
    setUploading(true);
    try {
      const fileData = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target?.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const res = await apiRequest("POST", "/api/documents", {
        originalName: file.name, mimeType: file.type,
        fileSize: file.size, fileData, label: selectedLabel,
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Erreur lors de l'envoi");
      }
      await queryClient.invalidateQueries({ queryKey: ["/api/documents"] });
      toast({ title: "Document envoyé", description: `${file.name} a été enregistré.` });
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (e: any) {
      toast({ title: "Erreur", description: e.message, variant: "destructive" });
    } finally {
      setUploading(false);
    }
  }

  return (
    <Card className="border-0 shadow-md" data-testid="section-documents">
      <CardContent className="p-6 space-y-5">
        <h3 className="font-semibold text-foreground flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-primary" />
          Dossier administratif
        </h3>
        <p className="text-sm text-muted-foreground -mt-2">
          Déposez ici vos justificatifs (CPF, OPCO, FAFCEA, AIF, devis…). Les fichiers sont stockés de façon sécurisée.
        </p>

        <div className="flex items-center gap-3">
          <Select value={selectedLabel} onValueChange={setSelectedLabel}>
            <SelectTrigger className="w-56" data-testid="select-document-label">
              <SelectValue placeholder="Type de document" />
            </SelectTrigger>
            <SelectContent>
              {DOCUMENT_LABELS.map(l => (
                <SelectItem key={l} value={l}>{l}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="sm"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            data-testid="button-choose-file"
          >
            {uploading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <FilePlus className="h-4 w-4 mr-2" />}
            Choisir un fichier
          </Button>
        </div>

        <div
          onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => { e.preventDefault(); setIsDragging(false); const file = e.dataTransfer.files[0]; if (file) handleFile(file); }}
          onClick={() => !uploading && fileInputRef.current?.click()}
          data-testid="dropzone-documents"
          className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${isDragging ? "border-primary bg-primary/5" : "border-border hover:border-primary/50 hover:bg-muted/30"} ${uploading ? "opacity-50 pointer-events-none" : ""}`}
        >
          <Upload className="mx-auto h-7 w-7 text-muted-foreground/50 mb-2" />
          <p className="text-sm font-medium text-foreground">Glissez un fichier ici</p>
          <p className="text-xs text-muted-foreground mt-1">PDF, JPG, PNG, DOCX — 5 Mo maximum</p>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
          className="hidden"
          data-testid="input-file-upload"
          onChange={(e) => { const file = e.target.files?.[0]; if (file) handleFile(file); }}
        />

        {isLoading && (
          <div className="space-y-2">
            {[1, 2].map(i => <div key={i} className="h-14 rounded-lg bg-muted animate-pulse" />)}
          </div>
        )}

        {!isLoading && documents && documents.length > 0 && (
          <div className="space-y-2" data-testid="list-documents">
            {documents.map(doc => (
              <div key={doc.id} data-testid={`document-row-${doc.id}`} className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border/40 gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <FileText className="h-5 w-5 text-primary shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate" data-testid={`text-doc-name-${doc.id}`}>{doc.originalName}</p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                      <span className="text-xs bg-primary/10 text-primary rounded px-1.5 py-0.5 font-medium">{doc.label}</span>
                      <span className="text-xs text-muted-foreground">{formatFileSize(doc.fileSize)}</span>
                      <span className="text-xs text-muted-foreground">{format(new Date(doc.createdAt), "d MMM yyyy", { locale: fr })}</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    variant="ghost" size="icon"
                    data-testid={`button-download-${doc.id}`}
                    onClick={() => window.open(`/api/documents/${doc.id}/download`, "_blank")}
                    title="Télécharger"
                  >
                    <Download className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost" size="icon"
                    data-testid={`button-delete-${doc.id}`}
                    disabled={deleteMutation.isPending}
                    onClick={() => deleteMutation.mutate(doc.id)}
                    className="text-destructive hover:text-destructive"
                    title="Supprimer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {!isLoading && (!documents || documents.length === 0) && (
          <p className="text-sm text-muted-foreground text-center py-2">Aucun document déposé pour l'instant.</p>
        )}
      </CardContent>
    </Card>
  );
}

export default function MonCompte() {
  const [, setLocation] = useLocation();
  const search = useSearch();
  const requestedView = new URLSearchParams(search).get("vue");
  const messagesView = requestedView === "messages";
  const teamView = requestedView === "equipe";
  const requestedThread = new URLSearchParams(search).get("fil");
  const initialThread = requestedThread && /^[0-9a-f-]{36}$/i.test(requestedThread) ? requestedThread : null;
  const { user, isLoading: authLoading, logout } = useAuth();
  const { toast } = useToast();
  const [editingProfile, setEditingProfile] = useState(false);
  const [slotModalForfait, setSlotModalForfait] = useState<any | null>(null);
  const { data: supportAccess } = useQuery<{ mode: "admin" | "agent" | null }>({
    queryKey: ["/api/support/access"], enabled: !!user, staleTime: 0, refetchInterval: 30_000,
  });
  useEffect(() => {
    if (!authLoading && !user) {
      setLocation(messagesView ? `/connexion?vue=messages${initialThread ? `&fil=${initialThread}` : ""}` : teamView ? "/connexion?vue=equipe" : "/connexion", { replace: true });
    } else if (teamView && user?.role === "admin") {
      setLocation("/admin?vue=messagerie", { replace: true });
    }
  }, [authLoading, user, messagesView, teamView, setLocation]);

  const { data: bookings, isLoading: bookingsLoading } = useQuery<EnrichedBooking[]>({
    queryKey: ["/api/bookings/my"],
    enabled: !!user,
  });

  const { data: forfaits = [], isLoading: forfaitsLoading, refetch: refetchForfaits } = useQuery<any[]>({
    queryKey: ["/api/forfaits"],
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

  if (!user) return null;
  const initialTab = messagesView ? "messages" : teamView && supportAccess?.mode === "agent" ? "team" : "upcoming";

  const now = new Date();
  const spaceBookings = (bookings || []).filter(b => !!b.spaceId);
  const trainingBookings = (bookings || []).filter((b): b is typeof b & { date: Date } => !!b.trainingSessionId && b.date !== null);
  // Forfait bookings have no date — they are shown in the Forfaits tab
  const nonForfaitSpaceBookings = spaceBookings.filter((b): b is typeof b & { date: Date } => !isForfait(b.bookingType) && b.date !== null);

  const upcomingSpace = nonForfaitSpaceBookings
    .filter(b => isFuture(new Date(b.date!)) && b.status !== "cancelled")
    .sort((a, b) => new Date(a.date!).getTime() - new Date(b.date!).getTime());

  const pastSpace = nonForfaitSpaceBookings
    .filter(b => isPast(new Date(b.date!)) || b.status === "cancelled")
    .sort((a, b) => new Date(b.date!).getTime() - new Date(a.date!).getTime());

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
      <Tabs defaultValue={initialTab} key={`${user.id}:${initialTab}`}>
        <TabsList className="mb-6 h-auto flex-wrap gap-1 print:hidden">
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
            <TabsTrigger value="forfaits" data-testid="tab-forfaits">
            <Clock className="mr-1.5 h-4 w-4" />
            Forfaits ({forfaits.length})
          </TabsTrigger>
          <TabsTrigger value="profile" data-testid="tab-profile">
            <User className="mr-1.5 h-4 w-4" />
            Profil
          </TabsTrigger>
          <TabsTrigger value="messages" data-testid="tab-account-messages">
            <MessageSquare className="mr-1.5 h-4 w-4" /> Mes messages
          </TabsTrigger>
          {supportAccess?.mode === "agent" && <TabsTrigger value="team" data-testid="tab-account-team">
            <MessageSquare className="mr-1.5 h-4 w-4" /> Équipe
          </TabsTrigger>}
        </TabsList>

        <TabsContent value="messages"><ClientMessages key={user.id} userId={user.id} initialThread={initialThread} /></TabsContent>
        {supportAccess?.mode === "agent" && <TabsContent value="team"><div className="space-y-8"><TeamPlanningLink /><TeamInbox key={user.id} userId={user.id} /><AgendaDossiers admin={false} /></div></TabsContent>}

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
                <Link href={bookingHref()}>
                  <Button variant="outline" data-testid="button-book-new">{bookingLabel("Faire une réservation")}</Button>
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

        {/* Forfaits */}
        <TabsContent value="forfaits">
          <div className="mb-6"><PackPurchase /></div>
          {forfaitsLoading ? (
            <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 rounded-xl" />)}</div>
          ) : forfaits.length === 0 ? (
            <Card className="border-0 shadow-md">
              <CardContent className="py-12 text-center">
                <Clock className="mx-auto h-10 w-10 text-muted-foreground/40 mb-3" />
                <p className="text-muted-foreground mb-4">Aucun forfait horaire actif</p>
                <Link href={bookingHref()}>
                  <Button variant="outline" data-testid="button-buy-forfait">{bookingLabel("Acheter un forfait")}</Button>
                </Link>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-6">
              {forfaits.map((f: any) => {
                const totalH = isForfait(f.bookingType) ? (FORFAIT_HOURS[f.bookingType as keyof typeof FORFAIT_HOURS] ?? 0) : 0;
                const usedH = f.usedHours ?? 0;
                const remainH = f.remainingHours ?? (totalH - usedH);
                // Solde en minutes (source unique côté serveur), affiché en heures et minutes.
                const hText = (m: number) => `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, "0")}` : ""}`;
                const remainText = hText(f.remainingMinutes ?? Math.round(remainH * 60));
                const usedText = hText(f.usedMinutes ?? Math.round(usedH * 60));
                const pct = totalH > 0 ? Math.round((usedH / totalH) * 100) : 0;
                const slots: any[] = f.slots ?? [];
                const uses: any[] = f.uses ?? [];
                const validity = f.validity ?? { status: "unknown" };
                const canBook = f.paymentStatus === "paid" && (f.availableMinutes ?? remainH * 60) > 0;
                const parisNow = new Date().toLocaleString("sv-SE", { timeZone: "Europe/Paris" }).slice(0, 16).replace(" ", "T");
                return (
                  <Card key={f.id} className="border-0 shadow-md" data-testid={`card-forfait-${f.id}`}>
                    <CardHeader className="pb-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <CardTitle className="text-base font-semibold">
                            {f.space ? shortSpaceName(f.space.name) : "Espace"} — Forfait {totalH}h
                          </CardTitle>
                          <div className="flex items-center gap-2 mt-1">
                            <Badge variant={f.paymentStatus === "paid" ? "default" : "secondary"} className="text-xs">
                              {f.paymentStatus === "paid" ? "Payé" : f.paymentStatus === "deposit" ? "Acompte versé" : "En attente"}
                            </Badge>
                            <span className="text-xs text-muted-foreground" data-testid={`text-forfait-remaining-${f.id}`}>{remainText} restantes sur {totalH} h</span>
                          </div>
                        </div>
                        {canBook && ONLINE_PAYMENTS_ENABLED && (
                          <Button
                            size="sm"
                            onClick={() => setSlotModalForfait(f)}
                            data-testid={`button-book-slot-${f.id}`}
                          >
                            <Clock className="h-3.5 w-3.5 mr-1.5" />
                            Réserver des heures
                          </Button>
                        )}
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div>
                        <div className="flex justify-between text-xs text-muted-foreground mb-1">
                          <span>{usedText} utilisées</span>
                          <span>{pct}%</span>
                        </div>
                        <Progress value={pct} className="h-2" />
                      </div>
                      <p className="text-xs text-muted-foreground" data-testid={`text-forfait-validity-${f.id}`}>
                        {validity.status === "valid" ? `Valable jusqu’au ${format(parseISO(validity.validUntil), "d MMMM yyyy", { locale: fr })} inclus.`
                          : validity.status === "expired" ? `Échu depuis le ${format(parseISO(validity.expiresOn), "d MMMM yyyy", { locale: fr })} : les heures restantes ne peuvent plus être réservées.`
                          : "Validité : date d’achat à confirmer par l’équipe."}
                      </p>
                      {uses.length > 0 && (
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Réservations réglées par ce forfait</p>
                          <div className="space-y-2">
                            {uses.map((u: any) => (
                              <div key={u.threadId} className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm" data-testid={`row-use-${u.threadId}`}>
                                <span><span className="font-medium">{format(parseISO(u.startsAt), "d MMMM yyyy, HH:mm", { locale: fr })}</span>
                                  <span className="text-muted-foreground ml-2">{u.space ?? ""}</span></span>
                                <Badge variant="outline" className="text-xs">{u.status === "active" ? hText(u.minutes) : `${hText(u.minutes)} rendues`}</Badge>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {slots.length > 0 && (
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Créneaux planifiés</p>
                          <div className="space-y-2">
                            {slots.sort((a: any, b: any) => a.date.localeCompare(b.date)).map((s: any) => (
                              <div key={s.id} className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm" data-testid={`row-slot-${s.id}`}>
                                <div className="flex items-center gap-3">
                                  <CalendarDays className="h-4 w-4 text-muted-foreground shrink-0" />
                                  <div>
                                    <span className="font-medium">{format(parseISO(s.date), "d MMMM yyyy", { locale: fr })}</span>
                                    <span className="text-muted-foreground ml-2">{s.startTime} → {s.endTime}</span>
                                    <Badge variant="outline" className="ml-2 text-xs">{s.hours}h</Badge>
                                  </div>
                                </div>
                                {s.status !== "cancelled" && `${s.date}T${s.startTime}` <= parisNow && (
                                  <span className="text-xs text-muted-foreground">Commencé : contactez l’équipe</span>
                                )}
                                {s.status !== "cancelled" && `${s.date}T${s.startTime}` > parisNow && (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="text-destructive hover:text-destructive h-7 px-2"
                                    onClick={async () => {
                                      try {
                                        await apiRequest("DELETE", `/api/forfait-slots/${s.id}`);
                                        toast({ title: "Créneau annulé", description: "Les heures sont rendues à votre solde." });
                                      } catch (error) {
                                        toast({ title: "Annulation impossible", description: error instanceof Error ? error.message.replace(/^\d+:\s*/, "") : undefined, variant: "destructive" });
                                      }
                                      refetchForfaits();
                                    }}
                                    data-testid={`button-cancel-slot-${s.id}`}
                                  >
                                    <XCircle className="h-4 w-4" />
                                  </Button>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {f.paymentStatus !== "paid" && (
                        <p className="text-xs text-muted-foreground italic">
                          La réservation de créneaux sera disponible après confirmation du paiement.
                        </p>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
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

            {/* Signature status */}
            <SignatureStatusSection />

            {/* Documents section */}
            <DocumentUploadSection />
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
                .filter(b => !!b.date)
                .sort((a, b) => new Date(b.date!).getTime() - new Date(a.date!).getTime())
                .map(b => (
                  <tr key={b.id} className="border-b">
                    <td className="py-2 pr-4">{format(new Date(b.date!), "d MMM yyyy", { locale: fr })}</td>
                    <td className="py-2 pr-4">
                      {b.trainingSessionId ? (b.training?.title || "Formation") : (b.space ? shortSpaceName(b.space.name) : "Espace")}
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

      {slotModalForfait && (
        <ForfaitSlotModal
          open={!!slotModalForfait}
          forfait={slotModalForfait}
          onClose={() => setSlotModalForfait(null)}
          onSlotCreated={() => { setSlotModalForfait(null); refetchForfaits(); }}
        />
      )}
    </div>
  );
}
