// Administration › Visibilité et référencement (direction). Toutes les valeurs affichées viennent d'un relevé Search Console
// ou des demandes enregistrées par le site ; sans relevé, l'écran le dit et n'affiche aucun chiffre.
import { useState, type ReactNode } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { MetricRow, Performance, Totals } from "@shared/visibility";
import type { seoArticles, seoImports, seoRedirects, seoTrainingDetails } from "@shared/seo-db";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AdminGoogleReviews } from "@/components/admin-google-reviews";
import { FollowUpView } from "@/components/admin-visibility-follow-up";
import { ArticleText } from "@/lib/article-text";

const root = "/api/admin/visibilite";
const tabs = { performances: "Performances", suivi: "Suivi et assistants IA", pages: "Pages", formations: "Fiches formation", articles: "Articles", redirections: "Redirections", avis: "Avis Google" } as const;
type Tab = keyof typeof tabs;
const nf = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const pct = new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 1 });
const dayText = (d: string) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
const monthText = (m: string) => new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-15T12:00:00Z`));
const box = "rounded-lg border bg-card p-4";

function useSave(done?: () => void) {
  const { toast } = useToast();
  return useMutation({
    mutationFn: async ({ method, url, body }: { method: string; url: string; body?: unknown }) => (await apiRequest(method, `${root}/${url}`, body)).json(),
    onSuccess: async () => { await queryClient.invalidateQueries({ predicate: q => String(q.queryKey[0]).startsWith(root) || String(q.queryKey[0]).startsWith("/api/seo") }); toast({ title: "Enregistré" }); done?.(); },
    onError: (error: Error) => {
      let text = error.message.replace(/^\d{3}:\s*/, "");
      try { text = JSON.parse(text).message ?? text; } catch { /* message déjà lisible */ }
      toast({ title: "Non enregistré", description: text, variant: "destructive" });
    },
  });
}
const readFile = (file: File) => new Promise<string>((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(r.error); r.readAsDataURL(file); });
function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="block space-y-1 text-sm"><span className="font-medium">{label}</span>{children}{hint && <span className="block text-xs text-muted-foreground">{hint}</span>}</label>;
}
const Wait = ({ error }: { error: boolean }) => <p role={error ? "alert" : "status"} className="py-8 text-sm text-muted-foreground">{error ? "Données indisponibles. Rechargez la page dans quelques instants." : "Chargement…"}</p>;

function Figure({ label, value, change }: { label: string; value: string; change?: string }) {
  return <div className={box}><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>{change && <p className="mt-1 text-xs text-muted-foreground">{change}</p>}</div>;
}
function Rows({ title, first, rows, previous }: { title: string; first: string; rows: MetricRow[]; previous?: MetricRow[] }) {
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  return <section className={`${box} min-w-0`}><h3 className="font-semibold">{title}</h3>
    <div className="mt-3 overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="py-2 pr-3">{first}</th><th className="px-2 text-right">Clics</th>{previous?.length ? <th className="px-2 text-right">Avant</th> : null}<th className="px-2 text-right">Impressions</th><th className="px-2 text-right">CTR</th><th className="pl-2 text-right">Position</th></tr></thead>
      <tbody>{rows.slice(0, all ? undefined : 10).map(r => <tr key={r.key} className="border-b last:border-0"><td className="max-w-[18rem] break-words py-2 pr-3">{r.key.replace(/^https?:\/\/[^/]+/, "") || r.key}</td><td className="px-2 text-right tabular-nums">{nf.format(r.clicks)}</td>{previous?.length ? <td className="px-2 text-right tabular-nums text-muted-foreground">{nf.format(previous.find(p => p.key === r.key)?.clicks ?? 0)}</td> : null}<td className="px-2 text-right tabular-nums">{nf.format(r.impressions)}</td><td className="px-2 text-right tabular-nums">{r.impressions ? pct.format(r.clicks / r.impressions) : "—"}</td><td className="pl-2 text-right tabular-nums">{r.position === null ? "—" : nf.format(r.position)}</td></tr>)}</tbody></table></div>
    {rows.length > 10 && <button type="button" className="mt-3 text-sm underline" onClick={() => setAll(!all)}>{all ? "Réduire" : `Voir les ${rows.length} lignes`}</button>}
  </section>;
}
function Trend({ rows }: { rows: MetricRow[] }) {
  if (rows.length < 2) return null;
  const max = Math.max(1, ...rows.map(r => r.clicks)), w = 600, h = 120, step = w / rows.length;
  return <figure className={box}><figcaption className="text-sm font-semibold">Clics par jour <span className="font-normal text-muted-foreground">(maximum : {max})</span></figcaption>
    <svg viewBox={`0 0 ${w} ${h}`} className="mt-3 h-32 w-full" preserveAspectRatio="none" role="img" aria-label={`Clics par jour du ${dayText(rows[0].key)} au ${dayText(rows[rows.length - 1].key)}`}>
      {rows.map((r, i) => <rect key={r.key} x={i * step + step * .1} width={step * .8} y={h - (r.clicks / max) * h} height={(r.clicks / max) * h} className="fill-mbl-gold"><title>{`${dayText(r.key)} : ${r.clicks} clic(s), ${r.impressions} impression(s)`}</title></rect>)}
    </svg><div className="mt-1 flex justify-between text-xs text-muted-foreground"><span>{dayText(rows[0].key)}</span><span>{dayText(rows[rows.length - 1].key)}</span></div></figure>;
}
const poleNames = { formation: "Pôle formation", coworking: "Pôle coworking", commun: "Pages communes" };
const deviceNames: Record<string, string> = { MOBILE: "Mobile", DESKTOP: "Ordinateur", TABLET: "Tablette" };

function Goal({ month, goal, clicks, days, daysInMonth }: Performance["months"][number]) {
  const [value, setValue] = useState(String(goal ?? ""));
  const save = useSave();
  return <tr className="border-b last:border-0"><td className="py-2 pr-3 capitalize">{monthText(month)}</td>
    <td className="px-2"><form className="flex items-center gap-2" onSubmit={e => { e.preventDefault(); save.mutate({ method: "PUT", url: "objectifs", body: { month, clicks: Number(value) } }); }}><Input type="number" min={0} aria-label={`Objectif de ${monthText(month)}`} className="h-9 w-24" value={value} onChange={e => setValue(e.target.value)} />{value !== "" && value !== String(goal ?? "") && <Button size="sm" disabled={save.isPending}>Enregistrer</Button>}</form></td>
    <td className="px-2 text-right tabular-nums">{clicks === null ? "Aucun relevé" : nf.format(clicks)}{clicks !== null && days < daysInMonth && <span className="block text-xs text-muted-foreground">{days} jour{days > 1 ? "s" : ""} sur {daysInMonth}</span>}</td>
    <td className="pl-2 text-right tabular-nums">{clicks !== null && goal ? pct.format(clicks / goal) : "—"}</td></tr>;
}

function Performances() {
  const [period, setPeriod] = useState<7 | 28 | 90>(28);
  const url = `${root}/performances?periode=${period}`;
  const { data, isError } = useQuery<Performance>({ queryKey: [url] });
  const imports = useQuery<(typeof seoImports.$inferSelect)[]>({ queryKey: [`${root}/releves`] });
  const [range, setRange] = useState({ start: "", end: "" });
  const save = useSave();
  const send = async (file?: File) => { if (file) save.mutate({ method: "POST", url: "releves", body: { name: file.name, data: await readFile(file), ...(range.start && { start: range.start }), ...(range.end && { end: range.end }) } }); };
  if (!data) return <Wait error={isError} />;
  const { current, previous } = data;
  const comparable = current && previous && previous.days === current.days;
  const delta = (key: "clicks" | "impressions") => !comparable ? "Période précédente incomplète" : `${current[key] - previous[key] >= 0 ? "+" : ""}${nf.format(current[key] - previous[key])} par rapport à la période précédente`;
  const before = (t: Totals, key: "ctr" | "position") => t[key] === null ? undefined : `${key === "ctr" ? pct.format(t.ctr!) : nf.format(t.position!)} sur la période précédente`;
  return <div className="space-y-6">
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Période">{([7, 28, 90] as const).map(p => <Button key={p} size="sm" variant={p === period ? "default" : "outline"} aria-pressed={p === period} onClick={() => setPeriod(p)}>{p} jours</Button>)}
      {data.start && data.end && <span className="text-sm text-muted-foreground">Du {dayText(data.start)} au {dayText(data.end)}{current && current.days < period ? ` · ${current.days} jours relevés sur ${period}` : ""}</span>}</div>
    {!current ? <p className={box}>Aucun relevé Search Console. Importez un export ci-dessous pour afficher vos chiffres.</p> : <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Figure label="Clics" value={nf.format(current.clicks)} change={delta("clicks")} /><Figure label="Impressions" value={nf.format(current.impressions)} change={delta("impressions")} />
        <Figure label="Taux de clic" value={current.ctr === null ? "—" : pct.format(current.ctr)} change={comparable ? before(previous, "ctr") : undefined} /><Figure label="Position moyenne" value={current.position === null ? "—" : nf.format(current.position)} change={comparable ? before(previous, "position") : undefined} />
      </div><Trend rows={data.daily} /></>}
    {data.breakdown && <><p className="text-sm text-muted-foreground">Détail du {dayText(data.breakdown.start)} au {dayText(data.breakdown.end)}{data.breakdown.exact ? "" : ` : relevé disponible le plus proche des ${period} jours demandés`}. Google masque les requêtes trop rares, leur total peut donc être inférieur aux clics.</p>
      <div className="grid gap-3 md:grid-cols-3">{data.poles.map(p => <Figure key={p.pole} label={poleNames[p.pole]} value={`${nf.format(p.clicks)} clic${p.clicks > 1 ? "s" : ""}`} change={`${nf.format(p.impressions)} impressions, CTR ${p.ctr === null ? "—" : pct.format(p.ctr)}, position ${p.position === null ? "—" : nf.format(p.position)}`} />)}</div>
      <div className="grid gap-4 xl:grid-cols-2"><Rows title="Principaux mots-clés" first="Requête" rows={data.queries} /><Rows title="Pages les plus performantes" first="Page" rows={data.pages} previous={data.previousPages} /></div>
      <Rows title="Mobile et ordinateur" first="Appareil" rows={data.devices.map(d => ({ ...d, key: deviceNames[d.key] ?? d.key }))} /></>}
    <section className={box}><h3 className="font-semibold">Objectifs de clics et résultats</h3><p className="mt-1 text-sm text-muted-foreground">L’objectif est une cible commerciale. Le réalisé vient uniquement des relevés Search Console.</p>
      <div className="mt-3 overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="py-2 pr-3">Mois</th><th className="px-2">Objectif</th><th className="px-2 text-right">Réalisé</th><th className="pl-2 text-right">Atteint</th></tr></thead><tbody>{data.months.map(m => <Goal key={`${m.month}:${m.goal}`} {...m} />)}</tbody></table></div></section>
    {data.requests && <section className={box}><h3 className="font-semibold">Demandes reçues sur le site</h3><p className="mt-1 text-sm text-muted-foreground">Du {dayText(data.requests.start)} au {dayText(data.requests.end)}, toutes origines confondues. Ce ne sont pas des conversions attribuées à Google.</p>
      <dl className="mt-3 grid gap-3 sm:grid-cols-4">{[["Formation", data.requests.training], ["Location", data.requests.rental], ["Visite", data.requests.visit], ["Financement et devis", data.requests.funding]].map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="text-xl font-semibold tabular-nums">{v}</dd></div>)}</dl></section>}
    <section className={box}><h3 className="font-semibold">Importer un relevé Search Console</h3><p className="mt-1 text-sm text-muted-foreground">Dans Search Console, ouvrez Performances, choisissez une seule période, puis Exporter › Télécharger en CSV. Importez le fichier ZIP tel quel.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-3"><Field label="Fichier ZIP ou CSV"><Input type="file" accept=".zip,.csv" disabled={save.isPending} onChange={e => { void send(e.target.files?.[0]); e.target.value = ""; }} data-testid="input-gsc-import" /></Field>
        <Field label="Début (CSV sans dates)"><Input type="date" value={range.start} onChange={e => setRange({ ...range, start: e.target.value })} /></Field><Field label="Fin (CSV sans dates)"><Input type="date" value={range.end} onChange={e => setRange({ ...range, end: e.target.value })} /></Field></div>
      {data.apiConfigured ? <Button className="mt-4" disabled={save.isPending} onClick={() => save.mutate({ method: "POST", url: "synchroniser" })}>Actualiser depuis Search Console</Button> : <p className="mt-4 text-sm text-muted-foreground">La connexion automatique à Search Console n’est pas configurée.</p>}
      {!!imports.data?.length && <details className="mt-4 text-sm"><summary className="cursor-pointer font-medium">Relevés enregistrés ({imports.data.length})</summary><ul className="mt-2 divide-y">{imports.data.map(i => <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span>Du {dayText(i.startDate)} au {dayText(i.endDate)} · {i.source === "api" ? "Search Console" : i.fileName}</span><button type="button" className="underline" onClick={() => { if (window.confirm("Supprimer ce relevé et ses chiffres ?")) save.mutate({ method: "DELETE", url: `releves/${i.id}` }); }}>Supprimer</button></li>)}</ul></details>}
    </section>
  </div>;
}

type LivePage = { path: string; pole: keyof typeof poleNames; title: string; description: string; indexable: boolean; defaultTitle: string; defaultDescription: string; landing: boolean; override: { title: string; description: string; intro: string; indexable: boolean; keywords: string[] } | null };
function PageForm({ page, close }: { page: LivePage; close: () => void }) {
  const [v, setV] = useState({ title: page.override?.title ?? "", description: page.override?.description ?? "", intro: page.override?.intro ?? "", indexable: page.override?.indexable ?? true, keywords: (page.override?.keywords ?? []).join(", ") });
  const save = useSave(close);
  const title = v.title || page.defaultTitle, description = v.description || page.defaultDescription;
  return <form className="space-y-4 border-t pt-4" onSubmit={e => { e.preventDefault(); save.mutate({ method: "PUT", url: "pages", body: { ...v, path: page.path, keywords: v.keywords.split(",").map(k => k.trim()).filter(Boolean) } }); }}>
    <div className="rounded-md bg-muted p-3 text-sm"><p className="text-xs text-muted-foreground">maisonbeauxlieux.com{page.path}</p><p className="font-medium text-blue-800">{title}</p><p>{description}</p></div>
    <Field label={`Titre SEO (${title.length} caractères)`} hint="Vide : titre d’origine. Visez moins de 60 à 65 caractères."><Input value={v.title} maxLength={120} placeholder={page.defaultTitle} onChange={e => setV({ ...v, title: e.target.value })} /></Field>
    <Field label={`Méta-description (${description.length} caractères)`} hint="Vide : description d’origine. Visez moins de 160 caractères."><Textarea rows={3} maxLength={320} value={v.description} placeholder={page.defaultDescription} onChange={e => setV({ ...v, description: e.target.value })} /></Field>
    {page.landing && <Field label="Texte d’introduction" hint="Vide : texte d’origine."><Textarea rows={5} maxLength={1500} value={v.intro} onChange={e => setV({ ...v, intro: e.target.value })} /></Field>}
    <Field label="Mots-clés ciblés" hint="Séparés par des virgules. Repère interne : ils ne sont pas publiés."><Input value={v.keywords} onChange={e => setV({ ...v, keywords: e.target.value })} /></Field>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.indexable} disabled={page.path === "/"} onChange={e => setV({ ...v, indexable: e.target.checked })} />Autoriser Google à afficher cette page</label>
    <div className="flex gap-2"><Button disabled={save.isPending}>Enregistrer</Button><Button type="button" variant="outline" onClick={close}>Fermer</Button></div>
  </form>;
}
function Pages() {
  const { data, isError } = useQuery<LivePage[]>({ queryKey: [`${root}/pages`] });
  const [open, setOpen] = useState(""); const [q, setQ] = useState("");
  if (!data) return <Wait error={isError} />;
  return <div className="space-y-4"><p className="text-sm text-muted-foreground">Les textes alternatifs des photos se modifient dans <a className="underline" href="/admin?section=plus&sous=contenu">Contenu du site</a>.</p><Input aria-label="Rechercher une page" placeholder="Rechercher une page" value={q} onChange={e => setQ(e.target.value)} />
    <ul className="space-y-2">{data.filter(p => `${p.path} ${p.title}`.toLowerCase().includes(q.toLowerCase())).map(p => <li key={p.path} className={box}><button type="button" className="flex w-full flex-wrap items-center justify-between gap-2 text-left" aria-expanded={open === p.path} onClick={() => setOpen(open === p.path ? "" : p.path)}><span className="min-w-0"><span className="block break-words font-medium">{p.title}</span><span className="text-xs text-muted-foreground">{p.path} · {poleNames[p.pole]}</span></span><span className="text-xs">{p.indexable ? "Indexable" : "Non indexable"}{p.override ? " · Personnalisée" : ""}</span></button>{open === p.path && <div className="mt-4"><PageForm page={p} close={() => setOpen("")} /></div>}</li>)}</ul></div>;
}

type Details = typeof seoTrainingDetails.$inferSelect;
type TrainingRow = { id: number; title: string; slug: string; isActive: boolean; details: Details | null; program: { id: string; name: string } | null };
const texts = { objectives: "Objectifs pédagogiques", prerequisites: "Prérequis", methods: "Méthodes pédagogiques", evaluation: "Modalités d’évaluation", access: "Modalités et délais d’accès", accessibility: "Accessibilité handicap", materials: "Matériel fourni", trainer: "Présentation de la formatrice ou du formateur" } as const;
function TrainingForm({ row, close }: { row: TrainingRow; close: () => void }) {
  const d = row.details;
  const [v, setV] = useState({ heading: d?.heading ?? "", objectives: d?.objectives ?? "", prerequisites: d?.prerequisites ?? "", methods: d?.methods ?? "", evaluation: d?.evaluation ?? "", access: d?.access ?? "", accessibility: d?.accessibility ?? "", materials: d?.materials ?? "", trainer: d?.trainer ?? "", faq: d?.faq ?? [], published: d?.published ?? false });
  const save = useSave(close), upload = useSave();
  return <form className="space-y-4 border-t pt-4" onSubmit={e => { e.preventDefault(); save.mutate({ method: "PUT", url: `formations/${row.id}`, body: v }); }}>
    <p className="text-sm text-muted-foreground">Recopiez uniquement les informations du programme validé. Une rubrique vide n’est pas affichée. Titre, durée, tarif et programme se modifient dans Formations › Catalogue.</p>
    <Field label="Titre principal de la page (H1)" hint="Vide : titre automatique."><Input value={v.heading} maxLength={140} onChange={e => setV({ ...v, heading: e.target.value })} /></Field>
    {(Object.keys(texts) as (keyof typeof texts)[]).map(k => <Field key={k} label={texts[k]}><Textarea rows={3} value={v[k]} onChange={e => setV({ ...v, [k]: e.target.value })} /></Field>)}
    <fieldset className="space-y-3"><legend className="text-sm font-medium">Questions fréquentes</legend>{v.faq.map((f, i) => <div key={i} className="space-y-2 rounded-md border p-3"><Input aria-label={`Question ${i + 1}`} placeholder="Question" value={f.question} onChange={e => setV({ ...v, faq: v.faq.map((x, j) => j === i ? { ...x, question: e.target.value } : x) })} /><Textarea aria-label={`Réponse ${i + 1}`} placeholder="Réponse" rows={2} value={f.answer} onChange={e => setV({ ...v, faq: v.faq.map((x, j) => j === i ? { ...x, answer: e.target.value } : x) })} /><button type="button" className="text-sm underline" onClick={() => setV({ ...v, faq: v.faq.filter((_, j) => j !== i) })}>Retirer</button></div>)}{v.faq.length < 10 && <Button type="button" size="sm" variant="outline" onClick={() => setV({ ...v, faq: [...v.faq, { question: "", answer: "" }] })}>Ajouter une question</Button>}</fieldset>
    <Field label="Programme PDF (5 Mo maximum)" hint={row.program ? `Fichier actuel : ${row.program.name}` : "Aucun programme déposé."}><Input type="file" accept="application/pdf" disabled={upload.isPending} onChange={async e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) upload.mutate({ method: "POST", url: `formations/${row.id}/programme`, body: { name: file.name, data: await readFile(file) } }); }} /></Field>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.published} onChange={e => setV({ ...v, published: e.target.checked })} />Informations validées : les afficher sur le site</label>
    <div className="flex gap-2"><Button disabled={save.isPending}>Enregistrer</Button><Button type="button" variant="outline" onClick={close}>Fermer</Button></div>
  </form>;
}
function Trainings() {
  const { data, isError } = useQuery<TrainingRow[]>({ queryKey: [`${root}/formations`] });
  const [open, setOpen] = useState(0);
  if (!data) return <Wait error={isError} />;
  return <ul className="space-y-2">{data.map(t => { const missing = (Object.keys(texts) as (keyof typeof texts)[]).filter(k => !t.details?.[k]).length + (t.program ? 0 : 1); return <li key={t.id} className={box}><button type="button" className="flex w-full flex-wrap justify-between gap-2 text-left" aria-expanded={open === t.id} onClick={() => setOpen(open === t.id ? 0 : t.id)}><span className="font-medium">{t.title}{!t.isActive && " (brouillon)"}</span><span className="text-xs">{t.details?.published ? "Affichée" : "Non affichée"} · {missing ? `${missing} rubrique${missing > 1 ? "s" : ""} à compléter` : "Complète"}</span></button>{open === t.id && <div className="mt-4"><TrainingForm row={t} close={() => setOpen(0)} /></div>}</li>; })}</ul>;
}

type Article = typeof seoArticles.$inferSelect;
function ArticleForm({ article, close }: { article?: Article; close: () => void }) {
  const [v, setV] = useState({ slug: article?.slug ?? "", title: article?.title ?? "", excerpt: article?.excerpt ?? "", body: article?.body ?? "", seoTitle: article?.seoTitle ?? "", imageUrl: article?.imageUrl ?? "", imageAlt: article?.imageAlt ?? "", status: article?.status ?? "draft" as const });
  const [preview, setPreview] = useState(false);
  const save = useSave(close);
  const send = (status: "draft" | "published") => save.mutate({ method: article ? "PUT" : "POST", url: article ? `articles/${article.id}` : "articles", body: { ...v, status } });
  return <form className="space-y-4 border-t pt-4" onSubmit={e => { e.preventDefault(); send(v.status); }}>
    <Field label="Titre"><Input required value={v.title} maxLength={160} onChange={e => setV({ ...v, title: e.target.value })} /></Field>
    <Field label="Adresse" hint={`maisonbeauxlieux.com/conseils/${v.slug || "…"}`}><Input required value={v.slug} onChange={e => setV({ ...v, slug: e.target.value })} /></Field>
    <Field label={`Résumé (${v.excerpt.length} caractères)`} hint="Sert aussi de description dans Google."><Textarea rows={2} maxLength={400} value={v.excerpt} onChange={e => setV({ ...v, excerpt: e.target.value })} /></Field>
    <Field label="Texte" hint="## Titre, ### Sous-titre, « - » pour une liste, **gras**, [texte](/page) pour un lien."><Textarea rows={18} value={v.body} onChange={e => setV({ ...v, body: e.target.value })} /></Field>
    <button type="button" className="text-sm underline" onClick={() => setPreview(!preview)}>{preview ? "Masquer l’aperçu" : "Afficher l’aperçu"}</button>{preview && <div className="rounded-md border p-4"><ArticleText text={v.body} /></div>}
    <Field label="Titre SEO" hint="Vide : titre de l’article."><Input value={v.seoTitle} maxLength={120} onChange={e => setV({ ...v, seoTitle: e.target.value })} /></Field>
    <Field label="Image du site" hint="Exemple : /images/lieu-prestige.webp"><Input value={v.imageUrl} onChange={e => setV({ ...v, imageUrl: e.target.value })} /></Field><Field label="Texte alternatif de l’image"><Input value={v.imageAlt} maxLength={300} onChange={e => setV({ ...v, imageAlt: e.target.value })} /></Field>
    <div className="flex flex-wrap gap-2"><Button disabled={save.isPending}>Enregistrer</Button>{v.status === "draft" ? <Button type="button" variant="outline" disabled={save.isPending} onClick={() => send("published")}>Publier</Button> : <Button type="button" variant="outline" disabled={save.isPending} onClick={() => send("draft")}>Repasser en brouillon</Button>}{article?.status === "draft" && <Button type="button" variant="outline" onClick={() => { if (window.confirm("Supprimer définitivement ce brouillon ?")) save.mutate({ method: "DELETE", url: `articles/${article.id}` }); }}>Supprimer</Button>}<Button type="button" variant="outline" onClick={close}>Fermer</Button></div>
  </form>;
}
function Articles() {
  const { data, isError } = useQuery<Article[]>({ queryKey: [`${root}/articles`] });
  const [open, setOpen] = useState("");
  if (!data) return <Wait error={isError} />;
  return <div className="space-y-3"><Button onClick={() => setOpen(open === "new" ? "" : "new")}>Nouvel article</Button>{open === "new" && <div className={box}><ArticleForm close={() => setOpen("")} /></div>}
    {!data.length && <p className="text-sm text-muted-foreground">Aucun article. La rubrique Conseils reste invisible tant qu’aucun article n’est publié.</p>}
    <ul className="space-y-2">{data.map(a => <li key={a.id} className={box}><button type="button" className="flex w-full flex-wrap justify-between gap-2 text-left" aria-expanded={open === a.id} onClick={() => setOpen(open === a.id ? "" : a.id)}><span className="font-medium">{a.title}</span><span className="text-xs">{a.status === "published" ? "Publié" : "Brouillon"}</span></button>{open === a.id && <div className="mt-4"><ArticleForm article={a} close={() => setOpen("")} /></div>}</li>)}</ul></div>;
}

function Redirections() {
  const { data, isError } = useQuery<(typeof seoRedirects.$inferSelect)[]>({ queryKey: [`${root}/redirections`] });
  const [v, setV] = useState({ fromPath: "", toPath: "" });
  const save = useSave(() => setV({ fromPath: "", toPath: "" })), remove = useSave();
  if (!data) return <Wait error={isError} />;
  return <div className="space-y-4"><form className={`${box} grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]`} onSubmit={e => { e.preventDefault(); save.mutate({ method: "POST", url: "redirections", body: v }); }}><Field label="Ancienne adresse"><Input required placeholder="/ancienne-page" value={v.fromPath} onChange={e => setV({ ...v, fromPath: e.target.value })} /></Field><Field label="Nouvelle adresse"><Input required placeholder="/espaces" value={v.toPath} onChange={e => setV({ ...v, toPath: e.target.value })} /></Field><Button disabled={save.isPending}>Ajouter</Button></form>
    <p className="text-sm text-muted-foreground">Redirection permanente (301). Une page active ne peut pas être redirigée.</p>
    <ul className="space-y-2">{data.map(r => <li key={r.id} className={`${box} flex flex-wrap items-center justify-between gap-2 text-sm`}><span className="break-all">{r.fromPath} → {r.toPath}</span><button type="button" className="underline" onClick={() => { if (window.confirm(`Supprimer la redirection de ${r.fromPath} ?`)) remove.mutate({ method: "DELETE", url: `redirections/${r.id}` }); }}>Supprimer</button></li>)}</ul></div>;
}

export function AdminVisibility() {
  const [tab, setTab] = useState<Tab>("performances");
  const View = { performances: Performances, suivi: FollowUpView, pages: Pages, formations: Trainings, articles: Articles, redirections: Redirections, avis: AdminGoogleReviews }[tab];
  return <div className="space-y-6" data-testid="admin-visibility"><h1 className="font-serif text-2xl font-bold">Visibilité et référencement</h1>
    <div className="flex flex-wrap gap-2" role="group" aria-label="Rubriques">{(Object.keys(tabs) as Tab[]).map(k => <Button key={k} size="sm" variant={k === tab ? "default" : "outline"} aria-pressed={k === tab} onClick={() => setTab(k)} data-testid={`visibility-${k}`}>{tabs[k]}</Button>)}</div><View /></div>;
}
