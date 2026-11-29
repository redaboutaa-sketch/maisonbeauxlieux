import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supportApi, supportDate, supportError } from "@/lib/support-api";
import { categories, categoryKeys, statuses, statusKeys } from "@shared/support";
import { Conversation, PageButtons, StateText, ThreadRows, type MailJob, type Thread, type ThreadList } from "./conversation";

const root = "/api/team/support";
const base = `${root}/threads`;
const listKey = ["support-team"] as const;
const selectClass = "h-10 w-full min-w-0 rounded-md border bg-background px-2 text-sm focus-visible:outline focus-visible:outline-primary";
type Member = { id: number; firstName: string; lastName: string; email: string; role: "admin" | "client" };
type Settings = {
  reviewDays?: number | null;
  mode: "admin" | "agent"; members: Member[];
  mail: { enabled: boolean; smtpConfigured: boolean; siteConfigured: boolean; teamConfigured: boolean };
};
const mailKind: Record<string, string> = { receipt: "Accusé de réception", claim: "Code de suivi", team: "Alerte équipe", reply: "Nouvelle réponse", status: "Changement de statut", review: "Invitation à donner un avis" };
const mailStatus: Record<string, string> = { queued: "En file d’attente", sending: "En cours", sent: "Accepté par le serveur e-mail", failed: "Échec confirmé", uncertain: "Livraison à vérifier", expired: "Lien expiré ou indisponible", manual_retry: "Relance manuelle" };
const mailReason: Record<string, string> = {
  smtp_temporary: "Refus temporaire du serveur e-mail", smtp_rejected: "Refus du serveur e-mail",
  smtp_unreachable: "Serveur e-mail inaccessible", delivery_unconfirmed: "État de livraison indéterminé",
  worker_interrupted: "Interruption pendant l’envoi", code_expired: "Code expiré ou révoqué", code_rotated: "Code invalidé",
  test_neutralized: "Demande de test neutralisée", "legacy_digest_2026-11-29": "Ancienne alerte regroupée dans un récapitulatif",
};

function Attribute({ thread, settings, refresh }: { thread: Thread; settings: Settings; refresh: () => void }) {
  const mutation = useMutation({
    mutationFn: (data: object) => supportApi(`${base}/${thread.id}`, "PATCH", data),
    onSuccess: refresh,
  });
  return <div className="grid gap-3 rounded-lg border bg-muted/40 p-3 sm:grid-cols-2">
    <div className="space-y-1.5">
      <Label htmlFor="thread-status">Statut de la conversation</Label>
      <select id="thread-status" className={selectClass} value={thread.status} disabled={mutation.isPending}
        onChange={e => mutation.mutate({ status: e.target.value })}>
        {statusKeys.map(key => <option key={key} value={key}>{statuses[key]}</option>)}
      </select>
    </div>
    {settings.mode === "admin" && <div className="space-y-1.5">
      <Label htmlFor="thread-assignee">Responsable du dossier</Label>
      <select id="thread-assignee" className={selectClass} value={thread.assigneeId ?? ""} disabled={mutation.isPending}
        onChange={e => mutation.mutate({ assigneeId: e.target.value ? Number(e.target.value) : null })}>
        <option value="">Non attribué</option>
        {thread.assigneeId && !settings.members.some(m => m.id === thread.assigneeId) && <option value={thread.assigneeId} disabled>Ancien membre</option>}
        {settings.members.map(m => <option key={m.id} value={m.id}>{m.firstName} {m.lastName}</option>)}
      </select>
    </div>}
    {mutation.isError && <p role="alert" className="text-sm text-destructive sm:col-span-2">{supportError(mutation.error)}</p>}
  </div>;
}

export function MailRow({ job, admin, refresh }: { job: MailJob; admin: boolean; refresh: () => void }) {
  const [show, setShow] = useState(false);
  const history = useQuery({
    queryKey: ["support-mail-events", job.id],
    queryFn: () => supportApi<{ id: number; status: string; reason: string | null; at: string }[]>(`${root}/mail/${job.id}/events`),
    enabled: admin && show, staleTime: 0,
  });
  const retry = useMutation({
    mutationFn: () => supportApi(`${root}/mail/${job.id}/retry`, "POST"),
    onSuccess: () => { refresh(); if (show) history.refetch(); },
  });
  return <li className="space-y-2 rounded-md border p-3">
    <p><strong>{mailKind[job.kind] ?? job.kind}</strong> · {mailStatus[job.status] ?? job.status}</p>
    <p className="text-xs text-muted-foreground">{supportDate(job.createdAt)} · {job.attempts} tentative(s){job.errorKind ? ` · ${mailReason[job.errorKind] ?? "Échec de livraison"}` : ""}</p>
    {admin && <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" onClick={() => setShow(v => !v)} aria-expanded={show}>
        {show ? "Masquer le journal" : "Journal de l’envoi"}
      </Button>
      {job.status === "failed" && <Button size="sm" variant="outline" onClick={() => retry.mutate()} disabled={retry.isPending}>Relancer l’e-mail</Button>}
    </div>}
    {retry.isError && <p role="alert" className="text-destructive">{supportError(retry.error)}</p>}
    {show && <>
      <StateText loading={history.isPending} error={history.error} onRetry={() => history.refetch()} />
      <ul className="text-xs text-muted-foreground">
        {history.data?.length === 0 && <li>Aucun résultat d’envoi enregistré.</li>}
        {history.data?.map(e => <li key={e.id}>{supportDate(e.at)} · {mailStatus[e.status] ?? e.status}{e.reason ? ` · ${mailReason[e.reason] ?? "Erreur"}` : ""}</li>)}
      </ul>
    </>}
  </li>;
}

function Members({ settings, refresh }: { settings: Settings; refresh: () => void }) {
  const [email, setEmail] = useState("");
  const [verified, setVerified] = useState(false);
  const [removing, setRemoving] = useState<Member | null>(null);
  const grant = useMutation({
    mutationFn: () => supportApi(`${root}/agents`, "POST", { email, verified }),
    onSuccess: () => { setEmail(""); setVerified(false); refresh(); },
  });
  const revoke = useMutation({
    mutationFn: (id: number) => supportApi(`${root}/agents/${id}`, "DELETE"),
    onSuccess: () => { setRemoving(null); refresh(); },
  });
  return <details className="space-y-3 rounded-lg border p-4 text-sm">
    <summary className="cursor-pointer font-medium">Accès à la messagerie d’équipe</summary>
    <p className="text-muted-foreground">Un membre ne voit que les conversations qui lui sont attribuées. Vérifiez avec la personne, hors du site, qu’elle contrôle le compte avant de lui donner accès.</p>
    <form className="space-y-2" onSubmit={e => { e.preventDefault(); if (verified && !grant.isPending) grant.mutate(); }}>
      <Label htmlFor="agent-email">E-mail d’un compte existant</Label>
      <Input id="agent-email" type="email" value={email} onChange={e => { setEmail(e.target.value); setVerified(false); }} required />
      <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={verified} onChange={e => setVerified(e.target.checked)} /> J’ai vérifié le compte avec ce membre de l’équipe.</label>
      <Button type="submit" size="sm" disabled={!verified || grant.isPending}>Donner accès à la messagerie</Button>
      {grant.isError && <p role="alert" className="text-destructive">{supportError(grant.error)}</p>}
      {grant.isSuccess && <p role="status">Accès enregistré.</p>}
    </form>
    <ul className="space-y-2">
      {settings.members.map(member => <li key={member.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/60 p-2">
        <span className="break-all">{member.firstName} {member.lastName} · {member.email}</span>
        {member.role === "admin" ? <span>Administration</span>
          : <Button size="sm" variant="outline" onClick={() => setRemoving(member)}>Retirer l’accès</Button>}
      </li>)}
    </ul>
    {removing && <div className="space-y-2 rounded-md border border-destructive p-3">
      <p>Retirer l’accès à {removing.firstName} {removing.lastName} ? Les dossiers et l’historique sont conservés.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="destructive" disabled={revoke.isPending} onClick={() => revoke.mutate(removing.id)}>Confirmer le retrait</Button>
        <Button size="sm" variant="outline" disabled={revoke.isPending} onClick={() => setRemoving(null)}>Annuler</Button>
      </div>
      {revoke.isError && <p role="alert" className="text-destructive">{supportError(revoke.error)}</p>}
    </div>}
  </details>;
}

export function TeamInbox({ userId, initialThread = null }: { userId: number; initialThread?: string | null }) {
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [assignee, setAssignee] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string | null>(() => initialThread && /^[0-9a-f-]{36}$/i.test(initialThread) ? initialThread : null);
  const cache = useQueryClient();
  const settings = useQuery({
    queryKey: ["support-team-settings", userId], queryFn: () => supportApi<Settings>(`${root}/settings`),
    staleTime: 0, refetchInterval: 30_000,
  });
  const list = useQuery({
    queryKey: [...listKey, userId, q, category, status, assignee, page],
    queryFn: () => supportApi<ThreadList>(`${root}/search`, "POST", {
      search: q || undefined, page, category: category || undefined, status: status || undefined,
      assignee: assignee === "none" ? assignee : assignee ? Number(assignee) : undefined,
    }),
    staleTime: 0, refetchInterval: 30_000,
  });
  const detail = useQuery({
    queryKey: [base, selected, userId], queryFn: () => supportApi<Thread>(`${base}/${selected}`),
    enabled: Boolean(selected), staleTime: 0, refetchInterval: 30_000,
  });
  const refresh = () => {
    cache.invalidateQueries({ queryKey: listKey });
    detail.refetch();
  };
  const generalMail = settings.data?.mail;
  const reviewThreshold = settings.data?.mode === "admin" && settings.data.reviewDays
    ? Date.now() - settings.data.reviewDays * 86_400_000 : null;
  return <div className="space-y-4">
    <div className="flex flex-wrap justify-between gap-3">
      <div><h2 className="font-serif text-xl font-bold">Messagerie d’équipe</h2>
        <p className="text-sm text-muted-foreground" aria-live="polite">{list.data ? `${list.data.unreadThreads ?? 0} demande(s) avec un message client non lu` : "Demandes et échanges clients"}</p>
      </div>
      <Button size="sm" variant="outline" onClick={() => { list.refetch(); settings.refetch(); if (selected) detail.refetch(); }}>Actualiser</Button>
    </div>
    <StateText loading={settings.isPending} error={settings.error} onRetry={() => settings.refetch()} />
    {reviewThreshold != null && <p className="text-sm text-muted-foreground">
      Les dossiers archivés depuis plus de {settings.data?.reviewDays} jours sans activité sont signalés dans cette liste pour examen. Aucun dossier n’est supprimé automatiquement.
    </p>}
    {generalMail && (!generalMail.enabled || !generalMail.smtpConfigured || !generalMail.siteConfigured || !generalMail.teamConfigured) && (
      <p className="rounded-lg border bg-muted/60 p-3 text-sm" role="status">
        <strong>Notifications e-mail : {generalMail.enabled ? "configuration incomplète" : "envoi désactivé"}.</strong>{" "}
        {[
          !generalMail.smtpConfigured && "SMTP / expéditeur",
          !generalMail.siteConfigured && "adresse du site",
          !generalMail.teamConfigured && "destinataire équipe",
        ].filter(Boolean).join(" · ")} Les messages et notifications internes restent enregistrés.
      </p>
    )}
    {settings.data?.mode === "admin" && <Members settings={settings.data} refresh={() => settings.refetch()} />}
    <form onSubmit={e => { e.preventDefault(); setQ(search.trim()); setPage(0); }} className="grid gap-3 rounded-lg border bg-card p-3 sm:grid-cols-2 lg:grid-cols-4">
      <div className="space-y-1.5"><Label htmlFor="team-search">Rechercher</Label>
        <div className="flex gap-1">
          <Input id="team-search" className="min-w-0" placeholder="Nom, e-mail, référence" value={search} maxLength={160} onChange={e => setSearch(e.target.value)} />
          <Button type="submit" size="sm" variant="outline" className="h-10" aria-label="Lancer la recherche">OK</Button>
        </div></div>
      <div className="space-y-1.5"><Label htmlFor="team-category">Catégorie</Label>
        <select id="team-category" className={selectClass} value={category} onChange={e => { setCategory(e.target.value); setPage(0); }}>
          <option value="">Toutes</option>{categoryKeys.map(key => <option key={key} value={key}>{categories[key]}</option>)}
        </select></div>
      <div className="space-y-1.5"><Label htmlFor="team-status">Statut</Label>
        <select id="team-status" className={selectClass} value={status} onChange={e => { setStatus(e.target.value); setPage(0); }}>
          <option value="">Tous</option>{statusKeys.map(key => <option key={key} value={key}>{statuses[key]}</option>)}
        </select></div>
      {settings.data?.mode === "admin" && <div className="space-y-1.5"><Label htmlFor="team-assignee">Responsable</Label>
        <select id="team-assignee" className={selectClass} value={assignee} onChange={e => { setAssignee(e.target.value); setPage(0); }}>
          <option value="">Tous</option><option value="none">Non attribué</option>
          {settings.data.members.map(m => <option key={m.id} value={m.id}>{m.firstName} {m.lastName}</option>)}
        </select></div>}
    </form>
    <div className="grid gap-6 lg:grid-cols-[minmax(16rem,1fr)_minmax(0,2fr)]">
      <div className="min-w-0 space-y-3">
        <StateText loading={list.isPending} error={list.error} onRetry={() => list.refetch()} />
        {list.data && !list.isError && (list.data.rows.length
          ? <ThreadRows rows={list.data.rows} selected={selected} onSelect={setSelected} reviewThreshold={reviewThreshold} />
          : <p className="text-sm text-muted-foreground">Aucune conversation pour ces filtres.</p>)}
        <PageButtons page={page} setPage={setPage} hasMore={Boolean(list.data?.hasMore)} />
      </div>
      <div className="min-w-0 space-y-4">
        {selected && <StateText loading={detail.isPending} error={detail.error} onRetry={() => detail.refetch()} />}
        {detail.data && !detail.isError && settings.data && !settings.isError && <>
          <Attribute key={`${detail.data.id}:attribute`} thread={detail.data} settings={settings.data} refresh={refresh} />
          <Conversation key={detail.data.id} thread={detail.data} base={base} team listKey={listKey} />
          <details className="space-y-3 rounded-lg border p-3 text-sm" key={`${selected}:mail`}>
            <summary className="cursor-pointer font-medium">Suivi des e-mails</summary>
            <p className="text-muted-foreground">Un envoi à vérifier n’est pas relancé automatiquement, pour éviter un doublon.</p>
            <ul className="space-y-2">
              {detail.data.mail?.length === 0 && <li>Aucun e-mail associé.</li>}
              {detail.data.mail?.map(job => <MailRow key={job.id} job={job} admin={settings.data.mode === "admin"} refresh={refresh} />)}
            </ul>
          </details>
        </>}
      </div>
    </div>
  </div>;
}
