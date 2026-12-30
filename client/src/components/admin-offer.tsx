import { lazy, Suspense, useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { Training } from "@shared/schema";
import { defaultPopup, offerGaps, popupNote, type OfferPopupContent, type OfferSettings, type PopupCounts } from "@shared/offer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { queryClient } from "@/lib/queryClient";
import { supportApi, supportError } from "@/lib/support-api";

const Preview = lazy(() => import("@/components/offer-popup"));
type Reply = { settings: OfferSettings; live: boolean; counts: PopupCounts };
const readPhoto = (file: File) => new Promise<string>((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(new Error("Fichier illisible.")); r.readAsDataURL(file); });
export function AdminOffer() {
  const { data } = useQuery<Reply>({ queryKey: ["/api/admin/offer"], staleTime: 0 });
  const { data: trainings = [] } = useQuery<Training[]>({ queryKey: ["/api/trainings"] });
  const [o, setO] = useState<OfferSettings>();
  useEffect(() => { if (data && !o) setO(data.settings); }, [data, o]);
  const save = useMutation({
    mutationFn: (value: OfferSettings) => supportApi<Reply>("/api/admin/offer", "PUT", value),
    onSuccess: reply => { queryClient.setQueryData(["/api/admin/offer"], reply); setO(reply.settings); void queryClient.invalidateQueries({ queryKey: ["/api/offer"] }); },
  });
  const [preview, setPreview] = useState(false);
  const photo = useMutation({
    mutationFn: async (file: File) => { if (file.size > 5 * 1024 * 1024) throw new Error("Photo trop volumineuse : 5 Mo au maximum."); return supportApi<{ image: string }>("/api/admin/offer/photo", "POST", { imageData: await readPhoto(file) }); },
    onSuccess: ({ image }) => setO(v => v && { ...v, popupContent: { ...v.popupContent, image } }),
  });
  if (!o) return <p role="status">Chargement de l’offre…</p>;
  const set = (patch: Partial<OfferSettings>) => { save.reset(); setO({ ...o, ...patch }); };
  const gaps = offerGaps(o), pop = o.popupContent, counts = data?.counts;
  const setPop = (patch: Partial<OfferPopupContent>) => set({ popupContent: { ...pop, ...patch } });
  const popText = (key: Exclude<keyof OfferPopupContent, "image">, label: string, max: number, placeholder = "") => <label className="block text-sm font-medium">{label}<Input className="mt-1" value={pop[key]} maxLength={max} placeholder={placeholder} onChange={e => setPop({ [key]: e.target.value })} data-testid={`popup-${key}`} /></label>;
  const text = (key: "eyebrow" | "title" | "button", label: string, max: number) => <label className="block text-sm font-medium">{label}<Input className="mt-1" value={o[key]} maxLength={max} onChange={e => set({ [key]: e.target.value })} data-testid={`offer-${key}`} /></label>;
  const number = (key: "hours" | "validityDays", label: string) => <label className="block text-sm font-medium">{label}<Input className="mt-1" type="number" min={1} value={o[key] || ""} onChange={e => set({ [key]: Number(e.target.value) })} data-testid={`offer-${key}`} /></label>;
  const date = (key: "startDate" | "endDate", label: string) => <label className="block text-sm font-medium">{label}<Input className="mt-1" type="date" value={o[key]} onChange={e => set({ [key]: e.target.value })} data-testid={`offer-${key}`} /></label>;
  const check = (key: "enabled" | "popup" | "banner" | "cpf", label: string) => <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5" checked={o[key]} onChange={e => set({ [key]: e.target.checked })} data-testid={`offer-${key}`} />{label}</label>;
  return <section className="mb-8 rounded-lg border bg-card p-5" aria-labelledby="admin-offer" data-testid="admin-offer">
    <h3 id="admin-offer" className="text-lg font-bold">Offre formation et coworking</h3>
    <p className="mt-1 text-sm text-muted-foreground" data-testid="offer-state">{data?.live ? "Visible sur le site." : data?.settings.enabled ? "Activée, mais hors de ses dates : invisible sur le site." : "Désactivée : invisible sur le site."} Les heures offertes sont attribuées par l’équipe.</p>
    <form className="mt-4 space-y-4" onSubmit={e => { e.preventDefault(); save.mutate(o); }}>
      <div className="grid gap-4 sm:grid-cols-2">{text("eyebrow", "Sur-titre", 60)}{text("title", "Titre", 120)}{number("hours", "Heures offertes")}{number("validityDays", "Validité après la formation (jours)")}{date("startDate", "Inscriptions à partir du")}{date("endDate", "Inscriptions jusqu’au")}{text("button", "Texte du bouton", 40)}
        <label className="block text-sm font-medium">Les heures donnent accès à<select className="mt-1 flex h-10 w-full rounded-md border bg-background px-3 text-sm" value={o.scope} onChange={e => set({ scope: e.target.value as OfferSettings["scope"] })} data-testid="offer-scope"><option value="">À décider</option><option value="poste">Un poste (Élégance et Signature)</option><option value="salle">La salle entière</option></select></label></div>
      <fieldset><legend className="text-sm font-medium">Formations concernées</legend><div className="grid sm:grid-cols-2">{trainings.map(t => <label key={t.slug} className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5" checked={o.trainings.includes(t.slug)} onChange={e => set({ trainings: e.target.checked ? [...o.trainings, t.slug] : o.trainings.filter(s => s !== t.slug) })} />{t.title}</label>)}</div></fieldset>
      <label className="block text-sm font-medium">Conditions supplémentaires (une par ligne)<Textarea className="mt-1" rows={3} maxLength={1500} value={o.conditions} onChange={e => set({ conditions: e.target.value })} /></label>
      <div>{check("cpf", "Inclure les inscriptions financées par le CPF (à vérifier avant d’activer)")}{check("banner", "Afficher le bandeau sur les pages")}{check("popup", "Afficher la fenêtre promotionnelle")}{check("enabled", "Activer l’offre")}</div>
      <fieldset className="space-y-4 rounded-md border p-4" data-testid="popup-settings"><legend className="px-1 font-semibold">Fenêtre promotionnelle</legend>
        <p className="text-sm text-muted-foreground">Le grand chiffre reprend les heures offertes ({o.hours} H). La fenêtre s’ouvre 5 secondes après l’arrivée et ne revient pas dans la même visite une fois fermée.</p>
        <div className="grid gap-4 sm:grid-cols-2">{popText("eyebrow", "Nom de l’offre", 40)}{popText("highlight", "Mot sous le grand chiffre", 30)}{popText("subtitle", "Ce qui est offert", 60)}{popText("line", "Condition principale", 120)}{popText("slogan", "Accroche", 120)}{popText("button", "Texte du bouton de la fenêtre", 30)}{popText("href", "Page ouverte par le bouton", 200, "/formations")}{popText("note", "Mention du bas (vide : automatique)", 160, popupNote(o))}</div>
        <div className="grid items-start gap-4 sm:grid-cols-[12rem_1fr]"><img src={pop.image} alt="" className="aspect-[4/3] w-full rounded object-cover" data-testid="popup-photo" />
          <div className="space-y-3"><label className="block text-sm font-medium">Changer la photo (photo réelle de vos locaux, 5 Mo maximum)<Input className="mt-1" type="file" accept="image/jpeg,image/png,image/webp" disabled={photo.isPending} onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) { save.reset(); photo.mutate(file); } }} data-testid="popup-file" /></label>
            {popText("imageAlt", "Description de la photo", 300)}
            {photo.isPending && <p role="status" className="text-sm">Envoi de la photo…</p>}{photo.isError && <p role="alert" className="text-sm text-destructive">{supportError(photo.error)}</p>}{photo.isSuccess && <p role="status" className="text-sm">Photo reçue. Enregistrez l’offre pour l’afficher sur le site.</p>}
            {pop.image !== defaultPopup.image && <Button type="button" variant="outline" className="min-h-11" onClick={() => { photo.reset(); setPop({ image: defaultPopup.image, imageAlt: defaultPopup.imageAlt }); }}>Remettre l’Espace Équilibre</Button>}</div></div>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => setPreview(true)} data-testid="popup-preview">Voir l’aperçu</Button>
        <p className="text-sm" data-testid="popup-counts">{counts?.since ? `Depuis le ${counts.since.split("-").reverse().join("/")} : ${counts.views} affichage${counts.views > 1 ? "s" : ""}, ${counts.clicks} clic${counts.clicks > 1 ? "s" : ""} sur le bouton${counts.views ? ` (${Math.round(counts.clicks / counts.views * 100)} %)` : ""}.` : "Aucun affichage compté pour le moment."}</p>
      </fieldset>
      {gaps.length > 0 && <p className="text-sm">Reste à indiquer avant d’activer : {gaps.join(", ")}.</p>}
      {save.isError && <p role="alert" className="text-sm text-destructive">{supportError(save.error)}</p>}
      {save.isSuccess && <p role="status" className="text-sm">Offre enregistrée.</p>}
      <Button type="submit" className="min-h-11" disabled={save.isPending} data-testid="offer-save">{save.isPending ? "Enregistrement…" : "Enregistrer l’offre"}</Button>
    </form>
    {preview && <Suspense fallback={null}><Preview offer={{ hours: o.hours, cpf: o.cpf, popupContent: { ...pop, note: pop.note || popupNote(o) } }} preview onClose={() => setPreview(false)} /></Suspense>}
  </section>;
}
