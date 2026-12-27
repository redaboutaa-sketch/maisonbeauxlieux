// Administration › Visibilité › Suivi : alertes et assistants IA. Aucun chiffre n'est estimé : sans donnée, l'écran le dit.
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { assistants, type FollowUp, type LinkReport, type PageMove, type Performance } from "@shared/visibility";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const root = "/api/admin/visibilite", box = "rounded-lg border bg-card p-4", select = "h-10 w-full rounded-md border bg-background px-3 text-sm";
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const results = { cited: "Cité avec un lien", mentioned: "Nommé sans lien", absent: "Absent" } as const;
const send = async (method: string, url: string, body?: unknown) => (await apiRequest(method, `${root}/${url}`, body)).json();

function Moves({ title, rows }: { title: string; rows: PageMove[] }) {
  return <section className={box}><h3 className="font-semibold">{title}</h3>{rows.length ? <ul className="mt-3 divide-y text-sm">{rows.map(r => <li key={r.path} className="flex justify-between gap-3 py-2"><span className="break-all">{r.path}</span><span className="shrink-0 tabular-nums">{r.before} → {r.now} clics</span></li>)}</ul> : <p className="mt-2 text-sm text-muted-foreground">Aucune page.</p>}</section>;
}

export function FollowUpView() {
  const [period, setPeriod] = useState<7 | 28 | 90>(28);
  const url = `${root}/suivi?periode=${period}`;
  const { data, isError } = useQuery<FollowUp>({ queryKey: [url] });
  const performance = useQuery<Performance>({ queryKey: [`${root}/performances?periode=${period}`] });
  const links = useMutation({ mutationFn: (): Promise<LinkReport> => send("POST", "liens") });
  const empty = { observedOn: new Date().toLocaleDateString("fr-CA"), assistant: "chatgpt", question: "", result: "absent", note: "" };
  const [v, setV] = useState(empty);
  const refresh = () => queryClient.invalidateQueries({ queryKey: [url] });
  const add = useMutation({ mutationFn: () => send("POST", "citations", v), onSuccess: () => { setV(empty); void refresh(); } });
  const remove = useMutation({ mutationFn: (id: string) => send("DELETE", `citations/${id}`), onSuccess: refresh });
  if (!data) return <p role={isError ? "alert" : "status"} className="py-8 text-sm text-muted-foreground">{isError ? "Données indisponibles. Rechargez la page dans quelques instants." : "Chargement…"}</p>;
  const { movement, silent, requests } = performance.data ?? {};
  return <div className="space-y-6">
    <div className="flex flex-wrap gap-2" role="group" aria-label="Période">{([7, 28, 90] as const).map(p => <Button key={p} size="sm" variant={p === period ? "default" : "outline"} aria-pressed={p === period} onClick={() => setPeriod(p)}>{p} jours</Button>)}</div>
    {movement ? <div className="grid gap-4 xl:grid-cols-2"><Moves title="Pages en progression" rows={movement.rising} /><Moves title="Pages en baisse" rows={movement.falling} /></div>
      : <p className={`${box} text-sm`}>Progressions et baisses : il faut deux relevés Search Console de même durée et consécutifs. Importez-les dans Performances.</p>}
    <section className={box}><h3 className="font-semibold">Pages sans clic</h3>{!silent ? <p className="mt-2 text-sm text-muted-foreground">Aucun relevé par page.</p> : silent.length ? <ul className="mt-3 max-h-72 divide-y overflow-y-auto text-sm">{silent.map(p => <li key={p.path} className="flex justify-between gap-3 py-2"><span className="break-all">{p.path}</span><span className="shrink-0 text-muted-foreground">{p.impressions} affichage{p.impressions > 1 ? "s" : ""}</span></li>)}</ul> : <p className="mt-2 text-sm">Toutes les pages ont reçu au moins un clic.</p>}</section>
    <section className={box}><h3 className="font-semibold">Titres et descriptions à revoir</h3>{data.metadata.length ? <ul className="mt-3 divide-y text-sm">{data.metadata.map(p => <li key={p.path} className="py-2"><span className="break-all font-medium">{p.path}</span><span className="block text-muted-foreground">{p.issues.join(" · ")}</span></li>)}</ul> : <p className="mt-2 text-sm">Aucune anomalie : chaque page visible a un titre et une description propres.</p>}</section>
    <section className={box}><h3 className="font-semibold">Liens internes</h3><p className="mt-1 text-sm text-muted-foreground">Teste tous les liens et toutes les images des pages publiques du site.</p>
      <Button className="mt-3" size="sm" disabled={links.isPending} onClick={() => links.mutate()} data-testid="button-check-links">{links.isPending ? "Contrôle en cours…" : "Contrôler les liens"}</Button>
      {links.isError && <p role="alert" className="mt-3 text-sm">Contrôle impossible pour le moment.</p>}
      {links.data && <div className="mt-3 text-sm" data-testid="link-report"><p>{links.data.links} adresses testées sur {links.data.pages} pages : {links.data.broken.length} cassée{links.data.broken.length > 1 ? "s" : ""}, {links.data.redirected.length} redirigée{links.data.redirected.length > 1 ? "s" : ""}.</p>
        <ul className="mt-2 divide-y">{links.data.broken.map(b => <li key={b.path} className="py-2"><strong className="break-all">{b.path}</strong> (erreur {b.status || "réseau"}), depuis {b.from.join(", ")}</li>)}{links.data.redirected.map(b => <li key={b.path} className="break-all py-2 text-muted-foreground">{b.path} → {b.to}, depuis {b.from.join(", ")}</li>)}</ul></div>}</section>
    {requests && <section className={box}><h3 className="font-semibold">Demandes : formations et coworking</h3><p className="mt-1 text-sm text-muted-foreground">Demandes enregistrées par le site sur la période, toutes origines.</p><dl className="mt-3 grid grid-cols-2 gap-3"><div><dt className="text-xs text-muted-foreground">Formations</dt><dd className="text-xl font-semibold">{requests.training}</dd></div><div><dt className="text-xs text-muted-foreground">Coworking</dt><dd className="text-xl font-semibold">{requests.rental}</dd></div></dl></section>}
    <section className={box}><h3 className="font-semibold">Articles</h3>{data.articles.length ? <ul className="mt-3 divide-y text-sm">{data.articles.map(a => <li key={a.path} className="flex justify-between gap-3 py-2"><span>{a.title}</span><span className="shrink-0 text-muted-foreground">{a.clicks === null ? "Aucun relevé" : `${a.clicks} clics, ${a.impressions} affichages`}</span></li>)}</ul> : <p className="mt-2 text-sm text-muted-foreground">Aucun article publié.</p>}<p className="mt-2 text-sm text-muted-foreground">{data.drafts} brouillon{data.drafts > 1 ? "s" : ""} en attente.</p></section>
    <section className={box}><h3 className="font-semibold">Visites venues d’un assistant IA</h3><p className="mt-1 text-sm text-muted-foreground">Du {day(data.visits.start)} au {day(data.visits.end)}. Seules les visites dont la provenance est transmise sont comptées : le nombre réel peut être supérieur. Aucune donnée personnelle n’est conservée.</p>
      {data.visits.rows.length ? <div className="mt-3 grid gap-4 text-sm sm:grid-cols-2"><ul className="divide-y">{data.visits.rows.map(r => <li key={r.assistant} className="flex justify-between py-2"><span>{assistants[r.assistant as keyof typeof assistants] ?? r.assistant}</span><strong>{r.visits}</strong></li>)}</ul><ul className="divide-y">{data.visits.pages.map(r => <li key={r.path} className="flex justify-between gap-3 py-2"><span className="break-all">{r.path}</span><strong>{r.visits}</strong></li>)}</ul></div> : <p className="mt-3 text-sm">Aucune visite identifiable sur la période.</p>}</section>
    <section className={box}><h3 className="font-semibold">Réponses d’assistants relevées à la main</h3><p className="mt-1 text-sm text-muted-foreground">Posez une question à un assistant, puis notez ce qu’il répond. Ces relevés ne sont pas des visites.</p>
      <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); add.mutate(); }}>
        <label className="text-sm sm:col-span-2">Question posée<Input required minLength={5} maxLength={300} value={v.question} onChange={e => setV({ ...v, question: e.target.value })} data-testid="input-citation-question" /></label>
        <label className="text-sm">Assistant<select className={select} value={v.assistant} onChange={e => setV({ ...v, assistant: e.target.value })}>{Object.entries(assistants).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
        <label className="text-sm">Résultat<select className={select} value={v.result} onChange={e => setV({ ...v, result: e.target.value })}>{Object.entries(results).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
        <label className="text-sm">Date<Input type="date" required value={v.observedOn} onChange={e => setV({ ...v, observedOn: e.target.value })} /></label>
        <label className="text-sm">Note<Input maxLength={600} value={v.note} onChange={e => setV({ ...v, note: e.target.value })} /></label>
        <Button className="justify-self-start" disabled={add.isPending}>Enregistrer le relevé</Button>{add.isError && <p role="alert" className="text-sm">Relevé non enregistré.</p>}
      </form>
      {data.citations.length > 0 && <ul className="mt-4 divide-y text-sm">{data.citations.map(c => <li key={c.id} className="flex flex-wrap justify-between gap-2 py-2"><span>{day(c.observedOn)} · {assistants[c.assistant as keyof typeof assistants]} · {c.question}<span className="block text-muted-foreground">{results[c.result]}{c.note && ` · ${c.note}`}</span></span><button type="button" className="underline" onClick={() => { if (window.confirm("Supprimer ce relevé ?")) remove.mutate(c.id); }}>Supprimer</button></li>)}</ul>}</section>
  </div>;
}
