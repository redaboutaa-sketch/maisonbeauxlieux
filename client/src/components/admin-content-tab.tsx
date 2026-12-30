import { useState, useRef, useEffect } from "react";
import { useTarifs } from "@/lib/tarifs";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Save, Upload, Trash2, Image, Type, Phone, Building2, GraduationCap, Euro } from "lucide-react";
import type { Space, Training } from "@shared/schema";
import { AdminParcours, NewTraining, TrainingPublication } from "@/components/admin-parcours";
import { shortSpaceName } from "@shared/agenda";
import { spaceImage } from "@shared/seo";
import { HOME_IMAGES, HOME_IMAGE_ALT_SECTION, homeDefaultPhotos, isSiteMedia, type HomeImageKey } from "@shared/home-images";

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


const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
/**
 * Photo individuelle d'un espace : seule la ligne de cet espace est modifiée (référence unique par envoi, côté serveur).
 * La réussite n'est annoncée qu'après la réponse du serveur ; en cas d'échec, l'ancienne photo reste affichée et enregistrée.
 */
function SpacePhotoEditor({ space }: { space: Space }) {
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const name = shortSpaceName(space.name);
  const custom = Boolean(space.imageUrl);
  const [alt, setAlt] = useState(space.imageAlt ?? "");
  useEffect(() => { setAlt(space.imageAlt ?? ""); }, [space.imageAlt, space.imageUrl]);
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/spaces"] });
    queryClient.invalidateQueries({ predicate: q => typeof q.queryKey[0] === "string" && (q.queryKey[0] as string).startsWith("/api/spaces") });
  };
  const fail = (title: string) => (err: any) => toast({ title, description: `${String(err?.message ?? "").replace(/^\d+:\s*/, "").replace(/^\{"message":"(.*)"\}$/, "$1") || "Réessayez."} La photo actuelle est conservée.`, variant: "destructive" });
  const upload = useMutation({
    mutationFn: (imageData: string) => apiRequest("POST", `/api/admin/spaces/${space.id}/photo`, { imageData, alt: alt.trim() || `Photo de l’${name.replace(/^Espace\s+/i, "espace ")}` }),
    onSuccess: () => { refresh(); toast({ title: "Photo enregistrée ✓", description: `${name} : nouvelle photo en ligne. Les autres espaces ne changent pas.` }); },
    onError: fail("Photo non enregistrée"),
  });
  const remove = useMutation({
    mutationFn: () => apiRequest("DELETE", `/api/admin/spaces/${space.id}/photo`),
    onSuccess: () => { refresh(); toast({ title: "Photo personnalisée retirée", description: `${name} utilise de nouveau le visuel par défaut.` }); },
    onError: fail("Retrait impossible"),
  });
  const saveAlt = useMutation({
    mutationFn: () => apiRequest("PUT", `/api/admin/spaces/${space.id}/photo-alt`, { alt: alt.trim() }),
    onSuccess: () => { refresh(); toast({ title: "Texte alternatif enregistré ✓", description: name }); },
    onError: fail("Texte non enregistré"),
  });
  const busy = upload.isPending || remove.isPending || saveAlt.isPending;
  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) { toast({ title: "Format non accepté", description: "JPG, PNG ou WebP uniquement.", variant: "destructive" }); return; }
    if (file.size > 5 * 1024 * 1024) { toast({ title: "Fichier trop volumineux", description: "Maximum 5 Mo.", variant: "destructive" }); return; }
    const reader = new FileReader();
    reader.onload = () => upload.mutate(reader.result as string);
    reader.onerror = () => toast({ title: "Fichier illisible", variant: "destructive" });
    reader.readAsDataURL(file);
  }
  return (
    <div className="space-y-3 rounded-lg border bg-card p-4" data-testid={`space-photo-${space.slug}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold leading-tight">{name}</p>
        <Badge variant={custom ? "default" : "secondary"} className="text-xs shrink-0" data-testid={`space-photo-state-${space.slug}`}>{custom ? "Photo personnalisée" : "Visuel par défaut"}</Badge>
      </div>
      <div className="relative aspect-[4/3] overflow-hidden rounded border bg-muted">
        <img src={spaceImage(space)} alt={custom && space.imageAlt ? space.imageAlt : `Photo actuelle de ${name}`} className="h-full w-full object-cover" data-testid={`space-photo-preview-${space.slug}`} />
        {busy && <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-white text-xs font-medium" role="status">{upload.isPending ? "Envoi en cours…" : "Enregistrement…"}</div>}
      </div>
      <div className="space-y-1">
        <label className="text-xs font-medium" htmlFor={`alt-${space.id}`}>Texte alternatif (description de la photo)</label>
        <div className="flex gap-2">
          <Input id={`alt-${space.id}`} value={alt} maxLength={300} onChange={e => setAlt(e.target.value)} placeholder={`Ex. : cabine de soin lumineuse de ${name}`} className="h-8 text-xs" />
          {custom && alt.trim() !== (space.imageAlt ?? "") && <Button size="sm" variant="outline" className="h-8 text-xs" disabled={busy} onClick={() => saveAlt.mutate()}>Enregistrer</Button>}
        </div>
      </div>
      <div className="flex gap-2 flex-wrap">
        <Button size="sm" variant="outline" className="text-xs h-8" onClick={() => inputRef.current?.click()} disabled={busy} data-testid={`space-photo-upload-${space.slug}`}>
          <Upload className="h-3 w-3 mr-1.5" />
          Changer la photo de cet espace
        </Button>
        {custom && (
          <Button size="sm" variant="ghost" className="text-xs h-8 text-destructive hover:text-destructive" onClick={() => remove.mutate()} disabled={busy} data-testid={`space-photo-remove-${space.slug}`}>
            <Trash2 className="h-3 w-3 mr-1.5" />
            Retirer la photo personnalisée
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">JPG, PNG, WebP — max 5 Mo. Ne modifie que {name}.</p>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleFile} data-testid={`space-photo-input-${space.slug}`} />
    </div>
  );
}

/**
 * Photo d'un emplacement de l'accueil : référence propre à cet emplacement (fichier vérifié et conservé par le serveur).
 * L'aperçu montre l'image réellement affichée : la photo personnalisée, sinon le repli (photo d'un espace).
 * La réussite n'est annoncée qu'après la réponse du serveur ; en cas d'échec, l'image actuelle reste en ligne.
 */
function HomeImageEditor({ slot, spaces }: { slot: (typeof HOME_IMAGES)[number]; spaces: Space[] }) {
  const { data = [] } = useContentQuery();
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const value = (section: string) => data.find(d => d.section === section && d.key === slot.key)?.value ?? "";
  const stored = value("images");
  const custom = isSiteMedia(stored);
  const fallback = homeDefaultPhotos(spaces)[slot.key as HomeImageKey];
  const preview = custom ? stored : fallback?.imageUrl || (fallback ? spaceImage(fallback) : "");
  const savedAlt = value(HOME_IMAGE_ALT_SECTION);
  const [alt, setAlt] = useState(savedAlt);
  useEffect(() => { setAlt(savedAlt); }, [savedAlt, stored]);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["/api/content"] });
  const fail = (title: string) => (err: any) => toast({ title, description: `${String(err?.message ?? "").replace(/^\d+:\s*/, "").replace(/^\{"message":"(.*)"\}$/, "$1") || "Réessayez."} L’image actuelle est conservée.`, variant: "destructive" });
  const upload = useMutation({
    mutationFn: (imageData: string) => apiRequest("POST", `/api/admin/site-images/${slot.key}`, { imageData, alt: alt.trim() }),
    onSuccess: () => { refresh(); toast({ title: "Image enregistrée ✓", description: `${slot.label} : nouvelle image en ligne. Les autres photos ne changent pas.` }); },
    onError: fail("Image non enregistrée"),
  });
  const reset = useMutation({
    mutationFn: () => apiRequest("DELETE", `/api/admin/site-images/${slot.key}`),
    onSuccess: () => { refresh(); toast({ title: "Image par défaut restaurée", description: `${slot.label} affiche de nouveau la photo de l’espace${fallback ? ` (${shortSpaceName(fallback.name)})` : ""}.` }); },
    onError: fail("Restauration impossible"),
  });
  const saveAlt = useMutation({
    mutationFn: () => apiRequest("PUT", `/api/admin/site-images/${slot.key}/alt`, { alt: alt.trim() }),
    onSuccess: () => { refresh(); toast({ title: "Texte alternatif enregistré ✓", description: slot.label }); },
    onError: fail("Texte non enregistré"),
  });
  const busy = upload.isPending || reset.isPending || saveAlt.isPending;
  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) { toast({ title: "Format non accepté", description: "JPG, PNG ou WebP uniquement.", variant: "destructive" }); return; }
    if (file.size > 5 * 1024 * 1024) { toast({ title: "Fichier trop volumineux", description: "Maximum 5 Mo.", variant: "destructive" }); return; }
    const reader = new FileReader();
    reader.onload = () => upload.mutate(reader.result as string);
    reader.onerror = () => toast({ title: "Fichier illisible", variant: "destructive" });
    reader.readAsDataURL(file);
  }
  return (
    <div className="space-y-3 rounded-lg border bg-card p-4" data-testid={`home-image-${slot.key}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold leading-tight">{slot.label}</p>
          <p className="mt-1 text-xs text-muted-foreground">{slot.where}</p>
        </div>
        <Badge variant={custom ? "default" : "secondary"} className="text-xs shrink-0" data-testid={`home-image-state-${slot.key}`}>{custom ? "Personnalisée" : "Par défaut"}</Badge>
      </div>
      <div className="relative overflow-hidden rounded border bg-muted" style={{ aspectRatio: slot.aspect }}>
        {preview && <img src={preview} alt={`Image actuellement affichée : ${slot.label}`} className="h-full w-full object-cover" data-testid={`home-image-preview-${slot.key}`} />}
        {busy && <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-white text-xs font-medium" role="status">{upload.isPending ? "Envoi en cours…" : "Enregistrement…"}</div>}
      </div>
      {!custom && fallback && <p className="text-xs text-muted-foreground">Par défaut : photo de l’espace {shortSpaceName(fallback.name)}.</p>}
      <div className="space-y-1">
        <label className="text-xs font-medium" htmlFor={`alt-home-${slot.key}`}>Texte alternatif (description de la photo)</label>
        <div className="flex gap-2">
          <Input id={`alt-home-${slot.key}`} value={alt} maxLength={300} onChange={e => setAlt(e.target.value)} placeholder="Ex. : salle de formation lumineuse" className="h-8 text-xs" data-testid={`home-image-alt-${slot.key}`} />
          {alt.trim() !== savedAlt && <Button size="sm" variant="outline" className="h-8 text-xs" disabled={busy} onClick={() => saveAlt.mutate()} data-testid={`home-image-alt-save-${slot.key}`}>Enregistrer</Button>}
        </div>
      </div>
      <div className="flex gap-2 flex-wrap">
        <Button size="sm" variant="outline" className="text-xs h-8" onClick={() => inputRef.current?.click()} disabled={busy} data-testid={`home-image-upload-${slot.key}`}>
          <Upload className="h-3 w-3 mr-1.5" />
          Changer l'image
        </Button>
        {custom && (
          <Button size="sm" variant="ghost" className="text-xs h-8 text-destructive hover:text-destructive" onClick={() => reset.mutate()} disabled={busy} data-testid={`home-image-reset-${slot.key}`}>
            <Trash2 className="h-3 w-3 mr-1.5" />
            Restaurer défaut
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">JPG, PNG, WebP — max 5 Mo. Ne modifie que cet emplacement.</p>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleFile} data-testid={`home-image-input-${slot.key}`} />
    </div>
  );
}

type LocalSpace = {
  name: string; description: string; surface: string; capacity: string;
  hourlyPrice: string; halfDayPrice: string; dayPrice: string; price10h: string; price30h: string;
  price60h: string; price90h: string; equipment: string; usageTypes: string;
};

function toLocalSpace(s: Space): LocalSpace {
  return {
    name: s.name,
    description: s.description,
    surface: String(s.surface),
    capacity: s.capacity,
    hourlyPrice: s.hourlyPrice ?? "",
    halfDayPrice: s.halfDayPrice ?? "",
    dayPrice: s.dayPrice ?? "",
    price10h: s.price10h ?? "",
    price30h: s.price30h ?? "",
    price60h: s.price60h ?? "",
    price90h: s.price90h ?? "",
    equipment: (s.equipment ?? []).join("\n"),
    usageTypes: (s.usageTypes ?? []).join("\n"),
  };
}

function SpaceEditor({ space }: { space: Space }) {
  const { toast } = useToast();
  const tarifs = useTarifs();
  const [vals, setVals] = useState<LocalSpace>(() => toLocalSpace(space));

  const spaceHash = [space.id, space.name, space.hourlyPrice, space.halfDayPrice, space.dayPrice, space.price10h, space.price30h, space.price60h, space.price90h, space.description].join("|");
  useEffect(() => { setVals(toLocalSpace(space)); }, [spaceHash]);

  const orig = toLocalSpace(space);
  const isDirty = JSON.stringify(vals) !== JSON.stringify(orig);

  function set(k: keyof LocalSpace) {
    return (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setVals(v => ({ ...v, [k]: e.target.value }));
  }

  const mutation = useMutation({
    mutationFn: () => apiRequest("PUT", `/api/admin/spaces/${space.id}`, {
      name: vals.name,
      description: vals.description,
      surface: Number(vals.surface) || space.surface,
      capacity: vals.capacity,
      hourlyPrice: vals.hourlyPrice || null,
      halfDayPrice: vals.halfDayPrice || null,
      dayPrice: vals.dayPrice || null,
      price10h: vals.price10h || null,
      price30h: vals.price30h || null,
      price60h: vals.price60h || null,
      price90h: vals.price90h || null,
      equipment: vals.equipment.split("\n").map(s => s.trim()).filter(Boolean),
      usageTypes: vals.usageTypes.split("\n").map(s => s.trim()).filter(Boolean),
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/spaces"] });
      queryClient.invalidateQueries({ queryKey: ["/api/spaces", space.slug] });
      queryClient.invalidateQueries({ queryKey: ["/api/tarifs"] });
      toast({ title: "Espace mis à jour ✓", description: vals.name });
    },
    onError: (error: Error) => toast({ title: "Erreur", description: /Montant invalide/.test(error.message) ? "Montant invalide : prix en euros (ex. 39 ou 39,50)." : "Impossible de sauvegarder", variant: "destructive" }),
  });

  const priceFields: [keyof LocalSpace, string][] = [
    // Régime servi par le serveur : le tarif horaire est HT seulement si la direction l'a confirmé (avec un taux).
    ["hourlyPrice", `1 heure (${tarifs.data?.tax?.hourlyHt ? "HT" : "TTC"}${tarifs.data?.spaces.find(s => s.id === space.id)?.seats ? ", par poste" : ""})`],
    ["halfDayPrice", "½ journée (TTC)"],
    ["dayPrice", "Journée (TTC)"],
    ["price10h", "Pack 10 h (TTC)"],
    ["price30h", "Pack 30 h (TTC)"],
    ["price60h", "Pack 60 h (TTC)"],
    ["price90h", "Pack 90 h (TTC)"],
  ];

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">{space.name}</CardTitle>
          {isDirty && <Badge variant="secondary" className="text-xs">Modifié</Badge>}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="sm:max-w-sm"><SpacePhotoEditor space={space} /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Nom</label>
            <Input value={vals.name} onChange={set("name")} className="text-sm" data-testid={`space-name-${space.id}`} />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Capacité</label>
            <Input value={vals.capacity} onChange={set("capacity")} className="text-sm" placeholder="ex: 1-2 personnes" data-testid={`space-capacity-${space.id}`} />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Surface (m²)</label>
            <Input type="number" value={vals.surface} onChange={set("surface")} className="text-sm" data-testid={`space-surface-${space.id}`} />
          </div>
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Description</label>
          <Textarea value={vals.description} onChange={set("description")} rows={3} className="resize-y text-sm" data-testid={`space-desc-${space.id}`} />
        </div>

        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground mb-1">Tarifs (€ TTC)</p>
          <p className="text-xs text-muted-foreground mb-3">Source unique du site, de l’application et des devis. Durées des formules et offre horaire : règles de l’espace (onglet Planning).</p>
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-4 lg:grid-cols-7">
            {priceFields.map(([k, lbl]) => (
              <div key={k} className="space-y-1.5">
                <label className="text-xs text-muted-foreground">{lbl}</label>
                <Input type="number" step="0.01" value={vals[k]} onChange={set(k)} className="text-sm" data-testid={`space-${k}-${space.id}`} />
              </div>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Équipements (un par ligne)</label>
            <Textarea value={vals.equipment} onChange={set("equipment")} rows={5} className="resize-y text-sm font-mono text-xs" data-testid={`space-equipment-${space.id}`} />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Types d'usage (un par ligne)</label>
            <Textarea value={vals.usageTypes} onChange={set("usageTypes")} rows={5} className="resize-y text-sm font-mono text-xs" data-testid={`space-usageTypes-${space.id}`} />
          </div>
        </div>

        {isDirty && (
          <div className="flex items-center gap-2 pt-2 border-t">
            <Button size="sm" className="h-8 px-4 text-xs" onClick={() => mutation.mutate()} disabled={mutation.isPending} data-testid={`space-save-${space.id}`}>
              <Save className="h-3 w-3 mr-1.5" />
              {mutation.isPending ? "Enregistrement…" : "Enregistrer"}
            </Button>
            <Button size="sm" variant="ghost" className="h-8 px-3 text-xs text-muted-foreground" onClick={() => setVals(orig)}>
              Annuler
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

type LocalTraining = {
  title: string; description: string; duration: string; audience: string;
  price: string; cpfPrice: string; program: string;
};

function toLocalTraining(t: Training): LocalTraining {
  return {
    title: t.title,
    description: t.description,
    duration: t.duration,
    audience: t.audience,
    price: t.price ?? "",
    cpfPrice: t.cpfPrice ?? "",
    program: (t.program ?? []).join("\n"),
  };
}

function TrainingEditor({ training }: { training: Training }) {
  const { toast } = useToast();
  const [vals, setVals] = useState<LocalTraining>(() => toLocalTraining(training));

  const trainingHash = JSON.stringify(toLocalTraining(training));
  useEffect(() => { setVals(toLocalTraining(training)); }, [trainingHash]);

  const orig = toLocalTraining(training);
  const isDirty = JSON.stringify(vals) !== JSON.stringify(orig);

  function set(k: keyof LocalTraining) {
    return (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setVals(v => ({ ...v, [k]: e.target.value }));
  }

  const mutation = useMutation({
    mutationFn: () => apiRequest("PUT", `/api/admin/trainings/${training.id}`, {
      title: vals.title,
      description: vals.description,
      duration: vals.duration,
      audience: vals.audience,
      price: vals.price || null,
      cpfPrice: vals.cpfPrice || null,
      program: vals.program.split("\n").map(s => s.trim()).filter(Boolean),
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/trainings"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/trainings"] });
      queryClient.invalidateQueries({ queryKey: ["/api/trainings", training.slug] });
      toast({ title: "Formation mise à jour ✓", description: vals.title });
    },
    onError: () => toast({ title: "Erreur", description: "Impossible de sauvegarder", variant: "destructive" }),
  });

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base leading-snug">{training.title}{!training.isActive && <Badge variant="secondary" className="ml-2 align-middle text-xs">Brouillon</Badge>}</CardTitle>
          {isDirty && <Badge variant="secondary" className="text-xs shrink-0 ml-2">Modifié</Badge>}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Titre</label>
          <Input value={vals.title} onChange={set("title")} className="text-sm" data-testid={`training-title-${training.id}`} />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Description</label>
          <Textarea value={vals.description} onChange={set("description")} rows={3} className="resize-y text-sm" data-testid={`training-desc-${training.id}`} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Durée</label>
            <Input value={vals.duration} onChange={set("duration")} className="text-sm" placeholder="ex: 2 jours / 14h" data-testid={`training-duration-${training.id}`} />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Public cible</label>
            <Input value={vals.audience} onChange={set("audience")} className="text-sm" data-testid={`training-audience-${training.id}`} />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Prix fonds propres (€)</label>
            <Input type="number" step="0.01" value={vals.price} onChange={set("price")} className="text-sm" data-testid={`training-price-${training.id}`} />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Prix CPF (€) — laisser vide si non éligible</label>
            <Input type="number" step="0.01" value={vals.cpfPrice} onChange={set("cpfPrice")} className="text-sm" data-testid={`training-cpf-${training.id}`} />
          </div>
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Programme (un point par ligne)</label>
          <Textarea value={vals.program} onChange={set("program")} rows={5} className="resize-y text-sm font-mono text-xs" data-testid={`training-program-${training.id}`} />
        </div>

        {isDirty && (
          <div className="flex items-center gap-2 pt-2 border-t">
            <Button size="sm" className="h-8 px-4 text-xs" onClick={() => mutation.mutate()} disabled={mutation.isPending} data-testid={`training-save-${training.id}`}>
              <Save className="h-3 w-3 mr-1.5" />
              {mutation.isPending ? "Enregistrement…" : "Enregistrer"}
            </Button>
            <Button size="sm" variant="ghost" className="h-8 px-3 text-xs text-muted-foreground" onClick={() => setVals(orig)}>
              Annuler
            </Button>
          </div>
        )}
        <TrainingPublication training={training} dirty={isDirty} />
      </CardContent>
    </Card>
  );
}

export function AdminContentTab() {
  const { data: spaces, isLoading: spacesLoading } = useQuery<Space[]>({ queryKey: ["/api/spaces"] });
  const { data: trainings, isLoading: trainingsLoading } = useQuery<Training[]>({ queryKey: ["/api/admin/trainings"] });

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
        <TabsTrigger value="espaces" className="gap-1.5" data-testid="tab-cms-espaces">
          <Building2 className="h-3.5 w-3.5" />
          Espaces
        </TabsTrigger>
        <TabsTrigger value="formations" className="gap-1.5" data-testid="tab-cms-formations">
          <GraduationCap className="h-3.5 w-3.5" />
          Formations
        </TabsTrigger>
        <TabsTrigger value="tarifs" className="gap-1.5" data-testid="tab-cms-tarifs">
          <Euro className="h-3.5 w-3.5" />
          Tarifs location
        </TabsTrigger>
      </TabsList>

      {/* ── TEXTES ──────────────────────────────────────────────────────── */}
      <TabsContent value="textes" className="space-y-6 mt-0">
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Section Hero (bannière d'accueil)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <FieldEditor section="accueil" fieldKey="hero_heading" label="Titre principal (H1)" multiline rows={2}
              fallback="Votre talent mérite un lieu d’exception." />
            <FieldEditor section="accueil" fieldKey="hero_lead" label="Sous-titre" multiline rows={3} fallback="Votre centre de formation esthétique et vos espaces professionnels dédiés aux métiers de la beauté et du bien-être, à Vendeville, près de Lille." />
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Cartes d’accueil « Je souhaite… »</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <FieldEditor section="accueil" fieldKey="training_request_cta" label="Carte Formation" fallback="Je souhaite me former" />
            <FieldEditor section="accueil" fieldKey="rental_request_cta" label="Carte Location d’espace" fallback="Je souhaite louer un espace" />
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
            <FieldEditor section="contact" fieldKey="whatsapp"      label="Numéro WhatsApp (vide : aucun bouton)" />
            <FieldEditor section="contact" fieldKey="google_profile" label="Lien de la fiche Google (vide : aucun lien)" />
            <FieldEditor section="contact" fieldKey="email"         label="E-mail de contact"  fallback="maison.beauxlieux@gmail.com" />
            <FieldEditor section="contact" fieldKey="hours_weekday" label="Horaires — semaine"  fallback="Lun - Sam : 9h - 20h" />
            <FieldEditor section="contact" fieldKey="hours_weekend" label="Horaires — dimanche" fallback="Dim : sur RDV" />
            <FieldEditor section="contact" fieldKey="certificate_note" label="Titulaire du certificat" multiline rows={2}
              fallback="Titulaire du certificat : TECH FORMATION NORD — actions de formation." />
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
        <div className="mb-4" id="images-page-accueil">
          <h3 className="font-semibold">Page d’accueil</h3>
          <p className="text-sm text-muted-foreground">Les trois photos de l’accueil, chacune indépendante : en changer une ne modifie ni les deux autres, ni les photos des espaces, ni les formations. Sans image personnalisée, l’emplacement affiche la photo d’un espace.</p>
        </div>
        {spacesLoading ? <Skeleton className="h-48" /> : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="home-images">
            {HOME_IMAGES.map(slot => <HomeImageEditor key={slot.key} slot={slot} spaces={spaces ?? []} />)}
          </div>
        )}
        <div className="mt-8 mb-4">
          <h3 className="font-semibold">Autres visuels</h3>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <ImageUploader imageKey="hero-spaces"       label="Hero — Nos Espaces"          staticPath="/images/hero-spaces.png" />
          <ImageUploader imageKey="hero-formations"   label="Hero — Formations"           staticPath="/images/hero-formations.png" />
          <ImageUploader imageKey="section-cabin"     label="Section cabine (accueil)"    staticPath="/images/section-cabin.png" />
          <ImageUploader imageKey="section-formation" label="Section formation (accueil)" staticPath="/images/section-formation.png" />
          <ImageUploader imageKey="section-beauty"    label="Section produits beauté"     staticPath="/images/section-beauty-products.png" />
          <ImageUploader imageKey="section-accueil"   label="Bannière contact (accueil)"  staticPath="/images/section-accueil.png" />
          <ImageUploader imageKey="section-studio"    label="Section studio"              staticPath="/images/section-studio.png" />
        </div>
        <div className="mt-8 mb-4" id="photos-des-espaces">
          <h3 className="font-semibold">Photos des espaces</h3>
          <p className="text-sm text-muted-foreground">Une photo par espace, utilisée sur la liste et la fiche de l’espace, les cartes du site et l’application de réservation. Changer la photo d’un espace ne modifie ni les autres espaces ni les images générales ci-dessus.</p>
        </div>
        {spacesLoading ? <Skeleton className="h-48" /> : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="space-photos">
            {(spaces ?? []).map(space => <SpacePhotoEditor key={space.id} space={space} />)}
          </div>
        )}
      </TabsContent>

      {/* ── ESPACES ─────────────────────────────────────────────────────── */}
      <TabsContent value="espaces" className="mt-0 space-y-4">
        <p className="text-sm text-muted-foreground">
          Modifiez le nom, la description, la surface, les équipements et les tarifs de chaque espace. Le bouton « Enregistrer » apparaît dès qu'un champ est modifié.
        </p>
        {spacesLoading ? (
          <div className="space-y-4">
            {[1, 2, 3].map(i => <Skeleton key={i} className="h-48" />)}
          </div>
        ) : (
          <div className="space-y-4">
            {(spaces ?? []).map(space => (
              <SpaceEditor key={space.id} space={space} />
            ))}
          </div>
        )}
      </TabsContent>

      {/* ── FORMATIONS ──────────────────────────────────────────────────── */}
      <TabsContent value="formations" className="mt-0 space-y-4">
        <p className="text-sm text-muted-foreground">
          Modifiez le titre, la description, la durée, le public cible, le programme et les prix de chaque formation. Une formation en brouillon n’apparaît nulle part sur le site.
        </p>
        <AdminParcours />
        <NewTraining />
        {trainingsLoading ? (
          <div className="space-y-4">
            {[1, 2, 3].map(i => <Skeleton key={i} className="h-48" />)}
          </div>
        ) : (
          <div className="space-y-4">
            {(trainings ?? []).map(training => (
              <TrainingEditor key={training.id} training={training} />
            ))}
          </div>
        )}
      </TabsContent>

      {/* ── TARIFS LOCATION ─────────────────────────────────────────────── */}
      <TabsContent value="tarifs" className="mt-0 space-y-6">
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Tarifs formations en espace</CardTitle>
            <p className="text-sm text-muted-foreground">Ces 5 lignes apparaissent dans le tableau de la page Tarifs (section « Formations en espace »).</p>
          </CardHeader>
          <CardContent>
            <div className="space-y-6">
              {[0, 1, 2, 3, 4].map(i => (
                <div key={i} className="rounded border p-3 bg-muted/30 space-y-3">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Ligne {i + 1}</p>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <FieldEditor section="tarifs" fieldKey={`f${i}_label`} label="Libellé" fallback={["½ journée","Journée","2 jours","5 jours","7 jours"][i]} />
                    <FieldEditor section="tarifs" fieldKey={`f${i}_price`} label="Prix (€)" fallback={["90","180","170","130","120"][i]} />
                    <FieldEditor section="tarifs" fieldKey={`f${i}_unit`}  label="Unité (ex: / jour)" fallback={["","/ jour","/ jour","/ jour","/ jour"][i]} />
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Services inclus dans chaque réservation</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <FieldEditor section="tarifs" fieldKey="included_0" label="Service 1" fallback="Connexion WiFi haut débit" />
            <FieldEditor section="tarifs" fieldKey="included_1" label="Service 2" fallback="Accès à la kitchenette partagée" />
            <FieldEditor section="tarifs" fieldKey="included_2" label="Service 3" fallback="Environnement propre et entretenu" />
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Options disponibles en supplément</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            {[0, 1].map(i => (
              <div key={i} className="rounded border p-3 bg-muted/30 space-y-3">
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Option {i + 1}</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <FieldEditor section="tarifs" fieldKey={`opt${i}_label`} label="Libellé" fallback={["Location de serviettes (lot de 3)","Location de casier sécurisé"][i]} />
                  <FieldEditor section="tarifs" fieldKey={`opt${i}_price`} label="Prix affiché" fallback={["3€ / jour","2€ / jour"][i]} />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </TabsContent>
    </Tabs>
  );
}
