import { useState, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Save, Upload, Trash2, Image, Type, Phone } from "lucide-react";

type ContentItem = { id: number; section: string; key: string; value: string; label: string };

function useContentQuery() {
  return useQuery<ContentItem[]>({
    queryKey: ["/api/content"],
    staleTime: 0,
  });
}

function FieldEditor({
  section, fieldKey, label, multiline = false, fallback = "", rows = 3,
}: {
  section: string; fieldKey: string; label: string; multiline?: boolean; fallback?: string; rows?: number;
}) {
  const { data = [] } = useContentQuery();
  const { toast } = useToast();
  const [localValue, setLocalValue] = useState<string | null>(null);
  const dbValue = data.find(d => d.section === section && d.key === fieldKey)?.value ?? fallback;
  const displayValue = localValue ?? dbValue;
  const isDirty = localValue !== null && localValue !== dbValue;

  const mutation = useMutation({
    mutationFn: (val: string) => apiRequest("PUT", "/api/admin/content", { section, key: fieldKey, value: val, label }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/content"] });
      setLocalValue(null);
      toast({ title: "Enregistré ✓", description: label });
    },
    onError: () => toast({ title: "Erreur", description: "Impossible d'enregistrer", variant: "destructive" }),
  });

  return (
    <div className="space-y-1.5">
      <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</label>
      {multiline ? (
        <Textarea
          value={displayValue}
          onChange={e => setLocalValue(e.target.value)}
          rows={rows}
          className="resize-y text-sm"
          data-testid={`cms-field-${section}-${fieldKey}`}
        />
      ) : (
        <Input
          value={displayValue}
          onChange={e => setLocalValue(e.target.value)}
          className="text-sm"
          data-testid={`cms-field-${section}-${fieldKey}`}
        />
      )}
      <div className="flex items-center gap-2 h-7">
        {isDirty && (
          <Button
            size="sm"
            className="h-7 px-3 text-xs"
            onClick={() => mutation.mutate(displayValue)}
            disabled={mutation.isPending}
            data-testid={`cms-save-${section}-${fieldKey}`}
          >
            <Save className="h-3 w-3 mr-1" />
            {mutation.isPending ? "Envoi…" : "Enregistrer"}
          </Button>
        )}
        {isDirty && (
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-muted-foreground" onClick={() => setLocalValue(null)}>
            Annuler
          </Button>
        )}
      </div>
    </div>
  );
}

function ImageUploader({ imageKey, label, staticPath }: { imageKey: string; label: string; staticPath: string }) {
  const { data = [] } = useContentQuery();
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const stored = data.find(d => d.section === "images" && d.key === imageKey)?.value ?? "";
  const preview = stored || staticPath;
  const hasCustom = stored.length > 0;

  const uploadMutation = useMutation({
    mutationFn: (imageData: string) =>
      apiRequest("POST", "/api/admin/upload-image", { key: imageKey, imageData, label }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/content"] });
      toast({ title: "Image mise à jour ✓", description: label });
    },
    onError: (err: any) => toast({ title: "Erreur upload", description: err.message ?? "Impossible d'envoyer", variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: () => apiRequest("DELETE", `/api/admin/upload-image/${encodeURIComponent(imageKey)}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/content"] });
      toast({ title: "Image réinitialisée", description: "L'image par défaut est restaurée." });
    },
    onError: () => toast({ title: "Erreur", variant: "destructive" }),
  });

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: "Fichier trop volumineux", description: "Maximum 5 Mo", variant: "destructive" });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => uploadMutation.mutate(reader.result as string);
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  return (
    <div className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium leading-tight">{label}</p>
        {hasCustom && (
          <Badge variant="default" className="text-xs shrink-0">Personnalisée</Badge>
        )}
      </div>
      <div className="relative aspect-video overflow-hidden rounded border bg-muted">
        <img src={preview} alt={label} className="h-full w-full object-cover" />
        {(uploadMutation.isPending) && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-white text-xs font-medium">
            Envoi en cours…
          </div>
        )}
      </div>
      <div className="flex gap-2 flex-wrap">
        <Button
          size="sm"
          variant="outline"
          className="text-xs h-8"
          onClick={() => inputRef.current?.click()}
          disabled={uploadMutation.isPending || deleteMutation.isPending}
          data-testid={`cms-upload-${imageKey}`}
        >
          <Upload className="h-3 w-3 mr-1.5" />
          Changer l'image
        </Button>
        {hasCustom && (
          <Button
            size="sm"
            variant="ghost"
            className="text-xs h-8 text-destructive hover:text-destructive"
            onClick={() => deleteMutation.mutate()}
            disabled={uploadMutation.isPending || deleteMutation.isPending}
            data-testid={`cms-delete-${imageKey}`}
          >
            <Trash2 className="h-3 w-3 mr-1.5" />
            Restaurer défaut
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">JPG, PNG, WebP — max 5 Mo</p>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={handleFile} />
    </div>
  );
}

export function AdminContentTab() {
  return (
    <Tabs defaultValue="textes" className="space-y-6">
      <TabsList className="h-auto flex-wrap gap-1">
        <TabsTrigger value="textes" className="gap-1.5">
          <Type className="h-3.5 w-3.5" />
          Textes
        </TabsTrigger>
        <TabsTrigger value="coordonnees" className="gap-1.5">
          <Phone className="h-3.5 w-3.5" />
          Coordonnées
        </TabsTrigger>
        <TabsTrigger value="images" className="gap-1.5">
          <Image className="h-3.5 w-3.5" />
          Images
        </TabsTrigger>
      </TabsList>

      {/* ── TEXTES ──────────────────────────────────────────────────────── */}
      <TabsContent value="textes" className="space-y-6 mt-0">
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Section Hero (bannière d'accueil)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <FieldEditor section="accueil" fieldKey="hero_title" label="Titre principal" multiline rows={2}
              fallback="Coworking\n& Formation" />
            <p className="text-xs text-muted-foreground -mt-1">Astuce : utilisez une nouvelle ligne pour couper le titre en deux.</p>
            <FieldEditor section="accueil" fieldKey="hero_subtitle" label="Sous-titre" fallback="Beauté & Bien-être" />
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Qui sommes nous ?</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <FieldEditor section="accueil" fieldKey="welcome_heading" label="Titre de la section" fallback="Qui sommes nous ?" />
            <FieldEditor section="accueil" fieldKey="welcome_para1" label="Paragraphe 1" multiline rows={3} />
            <FieldEditor section="accueil" fieldKey="welcome_para2" label="Paragraphe 2" multiline rows={3} />
            <FieldEditor section="accueil" fieldKey="welcome_para3" label="Paragraphe 3" multiline rows={3} />
            <FieldEditor section="accueil" fieldKey="welcome_para4" label="Paragraphe 4" multiline rows={3} />
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Section image — Cabine</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <FieldEditor section="accueil" fieldKey="cabin_title" label="Titre" fallback="Un espace qui vous ressemble" />
            <FieldEditor section="accueil" fieldKey="cabin_desc" label="Description" multiline rows={2} />
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">6 Points forts</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 sm:grid-cols-2">
              {([1, 2, 3, 4, 5, 6] as const).map(i => (
                <div key={i} className="rounded border p-3 space-y-3 bg-muted/30">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Carte {i}</p>
                  <FieldEditor section="accueil" fieldKey={`f${i}_title`} label="Titre" />
                  <FieldEditor section="accueil" fieldKey={`f${i}_desc`} label="Description" />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Section image — Formation</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <FieldEditor section="accueil" fieldKey="formation_title" label="Titre" fallback="Un lieu pensé pour vous" />
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">À propos / Le fondateur</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <FieldEditor section="accueil" fieldKey="founder_para1" label="Paragraphe 1" multiline rows={4} />
            <FieldEditor section="accueil" fieldKey="founder_para2" label="Paragraphe 2" multiline rows={4} />
            <FieldEditor section="accueil" fieldKey="founder_para3" label="Paragraphe 3" multiline rows={4} />
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Bannière d'appel à l'action (bas de page)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <FieldEditor section="accueil" fieldKey="cta_title" label="Titre" fallback="Contactez-nous" />
            <FieldEditor section="accueil" fieldKey="cta_desc" label="Sous-titre" multiline rows={2}
              fallback="Vous souhaitez plus d'informations sur nos offres de locations ou programmer une visite des lieux ?" />
          </CardContent>
        </Card>
      </TabsContent>

      {/* ── COORDONNÉES ─────────────────────────────────────────────────── */}
      <TabsContent value="coordonnees" className="mt-0">
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Coordonnées &amp; Horaires</CardTitle>
            <p className="text-sm text-muted-foreground">Ces informations apparaissent dans le pied-de-page, la page contact et l'accueil.</p>
          </CardHeader>
          <CardContent className="space-y-5">
            <FieldEditor section="contact" fieldKey="address"       label="Adresse postale"    fallback="21 Bis Rue de Faches, 59175 Vendeville" />
            <FieldEditor section="contact" fieldKey="phone"         label="Téléphone"          fallback="03.20.16.09.15" />
            <FieldEditor section="contact" fieldKey="email"         label="E-mail de contact"  fallback="maison.beauxlieux@gmail.com" />
            <FieldEditor section="contact" fieldKey="hours_weekday" label="Horaires — semaine"  fallback="Lun - Sam : 9h - 20h" />
            <FieldEditor section="contact" fieldKey="hours_weekend" label="Horaires — dimanche" fallback="Dim : sur RDV" />
            <FieldEditor section="contact" fieldKey="location_note" label="Note d'accès (sous l'adresse)" multiline rows={2}
              fallback="Facilement accessible depuis toute la métropole lilloise." />
          </CardContent>
        </Card>
      </TabsContent>

      {/* ── IMAGES ──────────────────────────────────────────────────────── */}
      <TabsContent value="images" className="mt-0">
        <div className="mb-4">
          <p className="text-sm text-muted-foreground">Cliquez sur « Changer l'image » pour remplacer une photo. « Restaurer défaut » revient à l'image d'origine.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <ImageUploader imageKey="hero-main"        label="Hero principal (accueil)"    staticPath="/images/hero-main.png" />
          <ImageUploader imageKey="hero-spaces"       label="Hero — Nos Espaces"          staticPath="/images/hero-spaces.png" />
          <ImageUploader imageKey="hero-formations"   label="Hero — Formations"           staticPath="/images/hero-formations.png" />
          <ImageUploader imageKey="section-cabin"     label="Section cabine (accueil)"    staticPath="/images/section-cabin.png" />
          <ImageUploader imageKey="section-formation" label="Section formation (accueil)" staticPath="/images/section-formation.png" />
          <ImageUploader imageKey="section-beauty"    label="Section produits beauté"     staticPath="/images/section-beauty-products.png" />
          <ImageUploader imageKey="section-accueil"   label="Bannière contact (accueil)"  staticPath="/images/section-accueil.png" />
          <ImageUploader imageKey="section-studio"    label="Section studio"              staticPath="/images/section-studio.png" />
        </div>
      </TabsContent>
    </Tabs>
  );
}
