import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { Training } from "@shared/schema";
import { parcoursGaps, type ParcoursLevel, type ParcoursSettings } from "@shared/parcours";
import { trainingGaps } from "@shared/training-pricing";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { queryClient } from "@/lib/queryClient";
import { supportApi, supportError } from "@/lib/support-api";

const refresh = () => ["/api/admin/trainings", "/api/trainings", "/api/navigation", "/api/admin/visibilite/formations"].forEach(k => void queryClient.invalidateQueries({ queryKey: [k] }));
const slugOf = (title: string) => title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100);

export function TrainingPublication({ training, dirty }: { training: Training; dirty: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const save = useMutation({ mutationFn: (active: boolean) => supportApi<Training>(`/api/admin/trainings/${training.id}/publication`, "PUT", { active }), onSuccess: refresh, onSettled: () => setConfirming(false) });
  const gaps = trainingGaps(training);
  return <div className="space-y-2 border-t pt-3 text-sm" data-testid={`training-publication-${training.id}`}>
    {!training.isActive && gaps.length > 0 && <p>Reste à indiquer avant de publier : {gaps.join(", ")}.</p>}
    {!training.isActive ? <Button type="button" size="sm" variant="outline" className="min-h-11" disabled={dirty || gaps.length > 0 || save.isPending} onClick={() => save.mutate(true)}>Publier sur le site</Button>
      : confirming ? <div className="flex flex-wrap items-center gap-2"><span>Retirer cette formation du site ?</span><Button type="button" size="sm" variant="destructive" className="min-h-11" disabled={save.isPending} onClick={() => save.mutate(false)}>Retirer</Button><Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={() => setConfirming(false)}>Garder</Button></div>
        : <Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={() => setConfirming(true)}>Repasser en brouillon</Button>}
    {save.isError && <p role="alert" className="text-destructive">{supportError(save.error)}</p>}
  </div>;
}

export function NewTraining() {
  const [title, setTitle] = useState("");
  const create = useMutation({ mutationFn: () => supportApi<Training>("/api/admin/trainings", "POST", { title: title.trim(), slug: slugOf(title) }), onSuccess: () => { setTitle(""); refresh(); } });
  return <form className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4" onSubmit={e => { e.preventDefault(); create.mutate(); }}>
    <label className="min-w-0 flex-1 text-sm font-medium">Nouvelle formation<Input className="mt-1" value={title} maxLength={120} required minLength={3} placeholder="Intitulé" onChange={e => { create.reset(); setTitle(e.target.value); }} data-testid="new-training-title" />{title && <span className="mt-1 block text-xs font-normal text-muted-foreground">Adresse : /formations/{slugOf(title)}</span>}</label>
    <Button type="submit" className="min-h-11" disabled={create.isPending || slugOf(title).length < 3} data-testid="new-training-create">Créer le brouillon</Button>
    {create.isError && <p role="alert" className="w-full text-sm text-destructive">{supportError(create.error)}</p>}{create.isSuccess && <p role="status" className="w-full text-sm">Brouillon créé, invisible sur le site.</p>}
  </form>;
}

export function AdminParcours() {
  const { data } = useQuery<ParcoursSettings>({ queryKey: ["/api/admin/parcours"], staleTime: 0 });
  const { data: trainings = [] } = useQuery<Training[]>({ queryKey: ["/api/admin/trainings"] });
  const [p, setP] = useState<ParcoursSettings>();
  useEffect(() => { if (data && !p) setP(data); }, [data, p]);
  const save = useMutation({ mutationFn: (v: ParcoursSettings) => supportApi<ParcoursSettings>("/api/admin/parcours", "PUT", v),
    onSuccess: v => { queryClient.setQueryData(["/api/admin/parcours"], v); setP(v); void queryClient.invalidateQueries({ queryKey: ["/api/parcours"] }); } });
  if (!p) return <p role="status">Chargement du parcours…</p>;
  const change = (patch: Partial<ParcoursSettings>) => { save.reset(); setP({ ...p, ...patch }); };
  const set = (i: number, patch: Partial<ParcoursLevel>) => change({ levels: p.levels.map((l, j) => j === i ? { ...l, ...patch } : l) });
  const active = trainings.filter(t => t.isActive);
  const clean = (v: ParcoursSettings) => ({ ...v, levels: v.levels.map(l => ({ ...l, price: l.price.trim().replace(",", "."), skills: l.skills.map(s => s.trim()).filter(Boolean) })) });
  const gaps = parcoursGaps(clean(p), active);
  return <section className="mb-8 rounded-lg border bg-card p-5" aria-labelledby="admin-parcours" data-testid="admin-parcours">
    <h3 id="admin-parcours" className="text-lg font-bold">Parcours onglerie en trois niveaux</h3>
    <p className="mt-1 text-sm text-muted-foreground" data-testid="parcours-state">{data?.published ? "Visible sur le site." : "Non publié : invisible sur le site."}</p>
    <form className="mt-4 space-y-5" onSubmit={e => { e.preventDefault(); save.mutate(clean(p)); }}>
      <label className="block text-sm font-medium">Introduction (facultative)<Textarea className="mt-1" rows={2} maxLength={600} value={p.intro} onChange={e => change({ intro: e.target.value })} /></label>
      {p.levels.map((l, i) => { const linked = active.find(t => t.slug === l.training);
        const text = (key: "name" | "summary" | "duration" | "price" | "kit" | "prerequisites", label: string, max: number, disabled = false, placeholder = "") => <label className="block text-sm font-medium">{label}<Input className="mt-1" value={disabled ? "" : l[key]} maxLength={max} disabled={disabled} placeholder={disabled ? "Repris du catalogue" : placeholder} onChange={e => set(i, { [key]: e.target.value })} data-testid={`parcours-${i}-${key}`} /></label>;
        return <fieldset key={i} className="space-y-3 rounded-md border p-4"><legend className="px-1 font-semibold">Niveau {i + 1}</legend>
          <div className="grid gap-3 sm:grid-cols-2">{text("name", "Nom", 60)}{text("summary", "Pour qui, en une phrase (facultatif)", 200)}
            <label className="block text-sm font-medium sm:col-span-2">Formation du catalogue liée<select className="mt-1 flex h-10 w-full rounded-md border bg-background px-3 text-sm" value={l.training} onChange={e => set(i, { training: e.target.value })} data-testid={`parcours-${i}-training`}><option value="">Aucune : durée et tarif saisis ici</option>{l.training && !linked && <option value={l.training}>{l.training} (non publiée)</option>}{active.map(t => <option key={t.id} value={t.slug}>{t.title}</option>)}</select></label>
            {text("duration", "Durée", 60, !!linked, "ex. 14 heures")}{text("price", "Tarif TTC (€)", 9, !!linked)}{text("kit", "Kit inclus", 300, false, "Contenu du kit, ou « Non compris »")}{text("prerequisites", "Prérequis", 300, false, "ou « Aucun »")}</div>
          <label className="block text-sm font-medium">Compétences (une par ligne)<Textarea className="mt-1" rows={4} value={l.skills.join("\n")} onChange={e => set(i, { skills: e.target.value.split("\n") })} data-testid={`parcours-${i}-skills`} /></label></fieldset>; })}
      <label className="block text-sm font-medium">Note sous le comparatif (facultative)<Textarea className="mt-1" rows={2} maxLength={400} value={p.note} onChange={e => change({ note: e.target.value })} /></label>
      <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5" checked={p.published} onChange={e => change({ published: e.target.checked })} data-testid="parcours-published" />Publier le comparatif sur le site</label>
      {gaps.length > 0 && <p className="text-sm">Reste à compléter avant de publier : {gaps.join(" ; ")}.</p>}
      {save.isError && <p role="alert" className="text-sm text-destructive">{supportError(save.error)}</p>}{save.isSuccess && <p role="status" className="text-sm">Parcours enregistré.</p>}
      <Button type="submit" className="min-h-11" disabled={save.isPending} data-testid="parcours-save">{save.isPending ? "Enregistrement…" : "Enregistrer le parcours"}</Button>
    </form>
  </section>;
}
