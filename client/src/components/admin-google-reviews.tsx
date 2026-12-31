// Administration › Visibilité › Avis Google. Chiffres fournis par Google ; sans connexion, l'écran le dit et n'en affiche aucun.
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { mailPreview, placesCost, placesPricing, requestKinds, requestStates, reviewPages, skipReasons, type GoogleReviewsDashboard, type GoogleReviewsSettings, type ReviewPage } from "@shared/google-reviews";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const root = "/api/admin/visibilite/avis-google", box = "rounded-lg border bg-card p-4 sm:p-5", muted = "text-sm text-muted-foreground";
const when = (iso: string) => new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" }).format(new Date(iso));
const message = (error: Error) => { const raw = error.message.replace(/^\d{3}:\s*/, ""); try { return JSON.parse(raw).message as string; } catch { return "Opération impossible pour le moment."; } };
const sources = { places: "Google Places (5 avis au plus)", business: "Google Business Profile (tous les avis)", demo: "Exemples de préproduction" } as const;
const states = { missing: "Non connectée", ready: "Configurée, à vérifier", ok: "Connectée", error: "En erreur" } as const;

function Figure({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return <div className={box}><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>{hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}</div>;
}

export function AdminGoogleReviews() {
  const { data, isError } = useQuery<GoogleReviewsDashboard>({ queryKey: [root], staleTime: 0 });
  const [draft, setDraft] = useState<GoogleReviewsSettings>(), [saved, setSaved] = useState(false);
  useEffect(() => { if (data && !draft) setDraft(data.settings); }, [data]);
  const check = useMutation({ mutationFn: async (): Promise<GoogleReviewsDashboard> => (await apiRequest("POST", `${root}/verifier`)).json(), onSuccess: d => queryClient.setQueryData([root], d) });
  const save = useMutation({ mutationFn: (v: GoogleReviewsSettings) => apiRequest("PUT", root, v), onSuccess: async () => { setSaved(true); await queryClient.invalidateQueries({ predicate: q => /avis-google/.test(String(q.queryKey[0])) }); } });
  if (!data || !draft) return <p role={isError ? "alert" : "status"} className={`py-8 ${muted}`}>{isError ? "Données indisponibles. Rechargez la page dans quelques instants." : "Chargement…"}</p>;
  const change = (v: Partial<GoogleReviewsSettings>) => { setSaved(false); setDraft({ ...draft, ...v }); };
  const none = data.source === "places" ? "À vérifier" : "—", r = data.requests;
  return <div className="space-y-6" data-testid="admin-google-reviews">
    {data.source === "demo" && <p role="note" className="rounded-lg border border-mbl-gold p-4 text-sm font-semibold">Préproduction : la note et les avis affichés sont des exemples de mise en page, pas de vrais avis.</p>}
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Figure label="Note moyenne" value={data.data?.rating != null ? `${data.data.rating.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} / 5` : none} />
      <Figure label="Nombre total d’avis" value={data.data ? String(data.data.count) : none} />
      <Figure label="Avis affichables" value={data.data ? String(data.data.displayed) : none} hint={data.data ? `dont ${data.data.withText} avec commentaire` : undefined} />
      <Figure label="Dernière récupération réussie" value={data.lastSuccessAt ? when(data.lastSuccessAt) : "Aucune"} />
    </div>
    <section className={box}><div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">Connexion Google : <span data-testid="google-state">{data.source === "demo" ? "Aucune, exemples affichés" : states[data.state]}</span></h3><p className={muted}>{data.source ? sources[data.source] : "Aucun accès enregistré. Le site affiche seulement les liens vers la fiche Google."}</p></div>
      <Button variant="outline" disabled={!data.source || check.isPending} onClick={() => check.mutate()} data-testid="button-google-check">{check.isPending ? "Vérification…" : "Vérifier et actualiser"}</Button></div>
      {(data.error || check.isError) && <p role="alert" className="mt-3 text-sm text-destructive">{check.isError ? message(check.error) : data.error}</p>}
      {data.source === "places" && <p className={`mt-3 ${muted}`}>Une vérification compte pour un appel. Google interdit de conserver ces avis : le site les relit à chaque affichage.</p>}
      {data.source === "business" && <p className={`mt-3 ${muted}`}>Lecture automatique toutes les 6 heures. En cas de panne de Google, les avis restent affichés 7 jours au plus.</p>}
      {data.usage && <div className="mt-4 text-sm"><p>Appels de {data.usage.month} : <strong>{data.usage.calls}</strong> sur {data.usage.cap}. Coût estimé : <strong>{placesCost(data.usage.calls).toLocaleString("fr-FR")} $</strong>.</p><progress className="mt-2 h-2 w-full accent-mbl-gold-dark" value={data.usage.calls} max={data.usage.cap || 1} aria-label="Appels utilisés ce mois-ci" /><p className={`mt-1 ${muted}`}>Les {placesPricing.free.toLocaleString("fr-FR")} premiers appels du mois sont gratuits. Le site s’arrête avant ce seuil et affiche alors les liens.</p></div>}
      {data.source === "business" && <p className="mt-3 text-sm">Appels facturés : aucun.</p>}
      <details className="mt-4 text-sm"><summary className="cursor-pointer font-medium">Coût mensuel selon le trafic</summary><table className="mt-3 w-full max-w-lg"><thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="py-2">Visites où un bloc d’avis s’affiche</th><th>Tarif Google Places</th><th>Avec le plafond du site</th></tr></thead><tbody>{[1000, 5000, 10000].map(n => <tr key={n} className="border-b last:border-0"><td className="py-2">{n.toLocaleString("fr-FR")}</td><td>{placesCost(n).toLocaleString("fr-FR")} $</td><td>0 $</td></tr>)}</tbody></table><p className={`mt-2 ${muted}`}>Une fois le plafond atteint, le site affiche les liens jusqu’au mois suivant. Google Business Profile ne passe pas par ces appels.</p></details>
      <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">{[["Google Business Profile", "https://business.google.com/"], ["Voir la fiche publique", data.links.profile], ["Lien pour recueillir un avis", data.links.write]].map(([label, href]) => <a key={label} href={href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center underline">{label}</a>)}</div>
    </section>

    <section className={box}><h3 className="font-semibold">QR code « Partager mon expérience »</h3><p className={`mt-1 ${muted}`}>Il ouvre le formulaire d’avis de Google. À imprimer pour l’accueil, les salles, les cabines ou vos supports : 2,5 cm de côté au minimum.</p>
      <div className="mt-4 flex flex-wrap items-center gap-6"><img src={`${root}/qr?format=svg&apercu=1&v=${encodeURIComponent(data.links.write)}`} alt="QR code vers le formulaire d’avis Google" width={176} height={176} className="rounded border bg-white" />
        <div className="flex flex-wrap gap-2"><Button asChild variant="outline"><a href={`${root}/qr?format=png`} download data-testid="link-qr-png">Télécharger en PNG</a></Button><Button asChild variant="outline"><a href={`${root}/qr?format=svg`} download data-testid="link-qr-svg">Télécharger en SVG</a></Button></div></div></section>

    <form className="space-y-6" onSubmit={e => { e.preventDefault(); save.mutate(draft); }}>
      <section className={box}><h3 className="font-semibold">Affichage sur le site</h3><div className="mt-3 grid gap-2 sm:grid-cols-2">{(Object.keys(reviewPages) as ReviewPage[]).map(k => <label key={k} className="flex min-h-10 items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5 accent-mbl-gold-dark" checked={draft.pages[k]} onChange={e => change({ pages: { ...draft.pages, [k]: e.target.checked } })} data-testid={`check-google-${k}`} />{reviewPages[k]}</label>)}</div>
        <details className="mt-4 text-sm"><summary className="cursor-pointer font-medium">Fiche Google utilisée</summary><div className="mt-3 grid gap-4 sm:grid-cols-2"><label>Identifiant de lieu (vide : fiche actuelle)<Input value={draft.placeId} placeholder={data.placeId} onChange={e => change({ placeId: e.target.value })} /></label><label>Lien de dépôt d’avis (vide : lien officiel)<Input value={draft.writeUrl} placeholder="https://g.page/r/…/review" onChange={e => change({ writeUrl: e.target.value })} /></label></div></details></section>

      <section className={box}><h3 className="font-semibold">Demander un avis après une prestation</h3><p className={`mt-1 ${muted}`}>Une seule demande par prestation terminée, et une par personne tous les 6 mois. Tout le monde la reçoit : aucun tri selon la satisfaction, aucune récompense. Les annulations sont exclues.</p>
        <label className="mt-4 flex min-h-10 items-center gap-3 text-sm font-medium"><input type="checkbox" className="h-5 w-5 accent-mbl-gold-dark" checked={draft.requestsEnabled} onChange={e => change({ requestsEnabled: e.target.checked })} data-testid="check-google-requests" />Activer les demandes pour les prestations à venir</label>
        <label className="mt-3 block max-w-xs text-sm">Délai après la fin de la prestation (heures)<Input type="number" min={1} max={720} value={draft.delayHours} onChange={e => change({ delayHours: Number(e.target.value) })} /></label>
        {(!r.hostEnabled || !r.mailReady) && <p className="mt-3 text-sm" data-testid="google-requests-blocked">Aucun e-mail ne peut partir : {!r.hostEnabled ? "l’envoi est verrouillé sur le serveur, en attente de votre validation" : "la messagerie du site n’est pas active"}.</p>}
        {r.otherInvitations && <p className="mt-3 text-sm">Les invitations à témoigner du site sont actives : elles remplacent la demande Google, pour ne pas écrire deux fois à la même personne.</p>}
        <details className="mt-4 text-sm"><summary className="cursor-pointer font-medium">Voir l’e-mail</summary><div className="mt-3 max-w-lg space-y-3 rounded border bg-background p-4"><p><strong>Objet :</strong> {mailPreview.subject}</p>{mailPreview.body("{{prénom}}").map(t => <p key={t}>{t}</p>)}<p><strong>[{mailPreview.button}]</strong></p>{mailPreview.end.map(t => <p key={t}>{t}</p>)}</div></details></section>
      <div className="flex flex-wrap items-center gap-3"><Button disabled={save.isPending} data-testid="button-google-save">Enregistrer</Button>{saved && <span role="status" className="text-sm">Enregistré.</span>}{save.isError && <span role="alert" className="text-sm text-destructive">{message(save.error)}</span>}</div>
    </form>

    <section className={box}><h3 className="font-semibold">Historique des demandes</h3>{r.rows.length ? <div className="mt-3 overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="py-2 pr-3">Prestation</th><th className="px-2">État</th><th className="px-2">Prévue</th><th className="pl-2">Envoyée</th></tr></thead><tbody>{r.rows.map(row => <tr key={row.id} className="border-b last:border-0"><td className="py-2 pr-3">{requestKinds[row.kind]}</td><td className="px-2">{requestStates[row.status]}{row.reason && skipReasons[row.reason] ? ` : ${skipReasons[row.reason]}` : ""}</td><td className="whitespace-nowrap px-2">{when(row.dueAt)}</td><td className="whitespace-nowrap pl-2">{row.sentAt ? when(row.sentAt) : "—"}</td></tr>)}</tbody></table></div> : <p className={`mt-2 ${muted}`}>Aucune demande.</p>}</section>
  </div>;
}
