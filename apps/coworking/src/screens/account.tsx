import { useState, type FormEvent } from "react";
import { Link, useLocation, useSearch as useQueryString } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, ChevronRight, FileText, HelpCircle, Link2, LogOut, Mail, Phone, Trash2, UserRound } from "lucide-react";
import { api } from "../api";
import { basePath, useLogout, useMe, uuid } from "../lib";
import { ErrorBox, icon, Notice, PageHead, Shell, Skeleton, SessionError } from "../ui";

type Meta = { contact: { address: string; phone: string; email: string }; instantBooking: boolean };
export const useMeta = () => useQuery({ queryKey: ["meta"], queryFn: () => api<Meta>("/api/coworking/meta"), staleTime: 30 * 60_000 });
const safeReturn = (value: string | null) => value && /^\/[a-z0-9/_-]*$/i.test(value) && !value.startsWith("//") ? value : "/";

export function LoginPrompt({ reason, retour }: { reason: string; retour: string }) {
  return <div className="panel stack" style={{ padding: 20, maxWidth: 520 }}>
    <p style={{ margin: 0 }}>{reason}</p>
    <div className="row" style={{ flexWrap: "wrap" }}>
      <Link href={`/connexion?retour=${encodeURIComponent(retour)}`} className="btn btn-primary btn-sm">Se connecter</Link>
      <Link href={`/inscription?retour=${encodeURIComponent(retour)}`} className="btn btn-ghost btn-sm">Créer un compte</Link>
    </div>
  </div>;
}

function useAuthSubmit(path: string) {
  const client = useQueryClient();
  const [, navigate] = useLocation();
  const params = new URLSearchParams(useQueryString());
  return useMutation({
    mutationFn: (body: Record<string, string>) => api(path, "POST", body),
    onSuccess: async () => { await client.invalidateQueries(); navigate(safeReturn(params.get("retour")), { replace: true }); },
  });
}

export function Login() {
  const submit = useAuthSubmit("/api/auth/login");
  const params = useQueryString();
  const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const go = (e: FormEvent) => { e.preventDefault(); submit.mutate({ email: email.trim(), password }); };
  return <Shell><PageHead title="Se connecter" back />
    <form className="stack" style={{ maxWidth: 460 }} onSubmit={go}>
      <p className="muted" style={{ margin: 0 }}>Utilisez le même compte que sur maisonbeauxlieux.com.</p>
      <div className="field"><label htmlFor="email">Adresse e-mail</label><input id="email" className="input" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} /></div>
      <div className="field"><label htmlFor="password">Mot de passe</label><input id="password" className="input" type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></div>
      <ErrorBox error={submit.error} />
      <button className="btn btn-primary btn-block" disabled={submit.isPending || !email || !password}>{submit.isPending ? "Connexion…" : "Se connecter"}</button>
      <Link href="/mot-de-passe-oublie" className="btn-text">Mot de passe oublié ?</Link>
      <p>Pas encore de compte ? <Link href={`/inscription?${params}`} style={{ fontWeight: 700 }}>Créer un compte</Link></p>
    </form></Shell>;
}

export function Register() {
  const submit = useAuthSubmit("/api/auth/register");
  const [f, setF] = useState({ firstName: "", lastName: "", email: "", phone: "", password: "" });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF(v => ({ ...v, [k]: e.target.value }));
  const ok = f.firstName.trim().length >= 2 && f.lastName.trim().length >= 2 && f.email.includes("@") && f.password.length >= 10;
  return <Shell><PageHead title="Créer un compte" back />
    <form className="stack" style={{ maxWidth: 460 }} onSubmit={e => { e.preventDefault(); if (ok) submit.mutate({ ...f, email: f.email.trim() }); }}>
      <div className="field"><label htmlFor="fn">Prénom</label><input id="fn" className="input" autoComplete="given-name" required value={f.firstName} onChange={set("firstName")} /></div>
      <div className="field"><label htmlFor="ln">Nom</label><input id="ln" className="input" autoComplete="family-name" required value={f.lastName} onChange={set("lastName")} /></div>
      <div className="field"><label htmlFor="em">Adresse e-mail</label><input id="em" className="input" type="email" autoComplete="email" required value={f.email} onChange={set("email")} /></div>
      <div className="field"><label htmlFor="ph">Téléphone</label><input id="ph" className="input" type="tel" autoComplete="tel" value={f.phone} onChange={set("phone")} /></div>
      <div className="field"><label htmlFor="pw">Mot de passe</label><input id="pw" className="input" type="password" autoComplete="new-password" minLength={10} required value={f.password} onChange={set("password")} aria-describedby="pw-help" />
        <span className="help" id="pw-help">10 caractères minimum.</span></div>
      <p className="help">Vos données servent à traiter vos demandes de location. <a href={`${basePath ? "" : "https://maisonbeauxlieux.com"}/confidentialite#application`} target="_blank" rel="noopener">Politique de confidentialité</a></p>
      <ErrorBox error={submit.error} />
      <button className="btn btn-primary btn-block" disabled={!ok || submit.isPending}>{submit.isPending ? "Création…" : "Créer mon compte"}</button>
    </form></Shell>;
}

export function Forgot() {
  const [email, setEmail] = useState("");
  const send = useMutation({ mutationFn: () => api<{ message: string }>("/api/auth/forgot-password", "POST", { email: email.trim() }) });
  return <Shell><PageHead title="Mot de passe oublié" back />
    <form className="stack" style={{ maxWidth: 460 }} onSubmit={e => { e.preventDefault(); send.mutate(); }}>
      <p className="muted" style={{ margin: 0 }}>Vous recevrez un lien de réinitialisation valable une heure. Il s’ouvre sur maisonbeauxlieux.com ; revenez ensuite dans l’application pour vous connecter.</p>
      <div className="field"><label htmlFor="fe">Adresse e-mail</label><input id="fe" className="input" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} /></div>
      {send.isSuccess ? <Notice tone="ok">{send.data.message}</Notice> : <ErrorBox error={send.error} />}
      <button className="btn btn-primary btn-block" disabled={!email || send.isPending}>Envoyer le lien</button>
    </form></Shell>;
}

export function Account() {
  const me = useMe();
  const logout = useLogout();
  const [, navigate] = useLocation();
  if (me.isLoading) return <Shell><PageHead title="Compte" /><Skeleton height={200} /></Shell>;
  if (me.error) return <SessionError title="Compte" error={me.error} retry={() => me.refetch()} />;
  if (!me.data) return <Shell><PageHead title="Compte" /><LoginPrompt reason="Connectez-vous pour gérer votre profil, vos réservations et vos forfaits." retour="/compte" />
    <div style={{ marginTop: 20 }}><Link href="/compte/assistance" className="item"><HelpCircle {...icon} aria-hidden /><span className="grow">Assistance et contact</span><ChevronRight size={20} aria-hidden /></Link></div></Shell>;
  const links = [
    { href: "/compte/profil", label: "Profil", Icon: UserRound },
    { href: "/compte/notifications", label: "Notifications", Icon: Bell },
    { href: "/compte/rattacher", label: "Rattacher une demande faite sur le site", Icon: Link2 },
    { href: "/compte/assistance", label: "Assistance et contact", Icon: HelpCircle },
    { href: "/compte/suppression", label: "Supprimer mon compte", Icon: Trash2 },
  ];
  return <Shell><PageHead title="Compte" />
    <p style={{ marginTop: 0 }}><strong>{me.data.firstName} {me.data.lastName}</strong><br /><span className="muted">{me.data.email}</span></p>
    <ul className="list">{links.map(({ href, label, Icon }) => <li key={href}><Link href={href} className="item"><Icon {...icon} aria-hidden /><span className="grow">{label}</span><ChevronRight size={20} aria-hidden /></Link></li>)}
      <li><a className="item" href="https://maisonbeauxlieux.com/confidentialite#application" target="_blank" rel="noopener"><FileText {...icon} aria-hidden /><span className="grow">Confidentialité et mentions</span><ChevronRight size={20} aria-hidden /></a></li></ul>
    <button type="button" className="btn btn-ghost btn-block" style={{ marginTop: 24 }} disabled={logout.isPending} onClick={() => logout.mutate(undefined, { onSettled: () => navigate("/", { replace: true }) })}>
      <LogOut size={18} aria-hidden /> Se déconnecter</button>
  </Shell>;
}

export function Profile() {
  const me = useMe();
  const client = useQueryClient();
  const user = useQuery({ queryKey: ["auth-me"], queryFn: () => api<{ firstName: string; lastName: string; phone: string | null; email: string }>("/api/auth/me"), enabled: Boolean(me.data) });
  const [f, setF] = useState<{ firstName: string; lastName: string; phone: string } | null>(null);
  const form = f ?? (user.data ? { firstName: user.data.firstName, lastName: user.data.lastName, phone: user.data.phone ?? "" } : null);
  const save = useMutation({ mutationFn: () => api("/api/users/me", "PATCH", form), onSuccess: () => { client.invalidateQueries(); setF(null); } });
  if (me.error) return <SessionError title="Profil" error={me.error} retry={() => me.refetch()} />;
  if (!me.data) return <Shell><PageHead title="Profil" back="/compte" /><LoginPrompt reason="Connectez-vous pour modifier votre profil." retour="/compte/profil" /></Shell>;
  if (!form) return <Shell><PageHead title="Profil" back="/compte" /><Skeleton height={200} /></Shell>;
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setF({ ...form, [k]: e.target.value });
  return <Shell><PageHead title="Profil" back="/compte" />
    <form className="stack" style={{ maxWidth: 460 }} onSubmit={e => { e.preventDefault(); save.mutate(); }}>
      <div className="field"><label htmlFor="pf">Prénom</label><input id="pf" className="input" value={form.firstName} onChange={set("firstName")} /></div>
      <div className="field"><label htmlFor="pl">Nom</label><input id="pl" className="input" value={form.lastName} onChange={set("lastName")} /></div>
      <div className="field"><label htmlFor="pp">Téléphone</label><input id="pp" className="input" type="tel" value={form.phone} onChange={set("phone")} /></div>
      <div className="field"><span className="label">Adresse e-mail</span><span className="muted">{user.data?.email} · modification auprès de l’équipe</span></div>
      {save.isSuccess && !f && <Notice tone="ok">Profil enregistré.</Notice>}
      <ErrorBox error={save.error} />
      <button className="btn btn-primary btn-block" disabled={!f || save.isPending}>Enregistrer</button>
    </form></Shell>;
}

export function Notifications() {
  return <Shell><PageHead title="Notifications" back="/compte" />
    <div className="stack" style={{ maxWidth: 560 }}>
      <Notice tone="info">Les confirmations, refus, propositions de créneau et rappels sont envoyés par e-mail à l’adresse de votre compte. Ils sont aussi visibles dans « Réservations ».</Notice>
      <p className="muted">Aucune notification commerciale n’est envoyée par l’application. Les notifications sur l’appareil (push) ne sont pas encore proposées : elles seront demandées avec votre accord, au moment utile.</p>
    </div></Shell>;
}

export function Assistance() {
  const meta = useMeta();
  const me = useMe();
  const [message, setMessage] = useState("");
  const [key, setKey] = useState(uuid);
  const send = useMutation({
    mutationFn: () => api<{ reference: string }>("/api/contact", "POST", { key, name: `${me.data!.firstName} ${me.data!.lastName}`, email: me.data!.email, category: "location", subject: "Question depuis l’application", message: message.trim() }),
    onSuccess: () => { setMessage(""); setKey(uuid()); },
  });
  const c = meta.data?.contact;
  return <Shell><PageHead title="Assistance" back="/compte" />
    <div className="stack" style={{ maxWidth: 560 }}>
      {c ? <ul className="list">
        <li><a className="item" href={`tel:${c.phone.replace(/[^\d+]/g, "")}`}><Phone {...icon} aria-hidden /><span className="grow">{c.phone}</span></a></li>
        <li><a className="item" href={`mailto:${c.email}`}><Mail {...icon} aria-hidden /><span className="grow">{c.email}</span></a></li>
        <li className="item"><span className="grow small">{c.address}</span></li>
      </ul> : <Skeleton height={120} />}
      {me.data ? <form className="stack" onSubmit={e => { e.preventDefault(); send.mutate(); }}>
        <div className="field"><label htmlFor="q">Votre question</label><textarea id="q" className="input" value={message} maxLength={4000} onChange={e => setMessage(e.target.value)} /></div>
        {send.isSuccess ? <Notice tone="ok">Message envoyé (référence {send.data.reference}). L’équipe vous répond par e-mail.</Notice> : <ErrorBox error={send.error} />}
        <button className="btn btn-primary btn-block" disabled={message.trim().length < 10 || send.isPending}>Envoyer</button>
      </form> : <p className="muted">Connectez-vous pour écrire à l’équipe depuis l’application, ou utilisez les coordonnées ci-dessus.</p>}
    </div></Shell>;
}

/** Suppression effective du compte, depuis l'application (App Store 5.1.1(v)) : immédiate après confirmation du mot de passe. */
export function Deletion() {
  const me = useMe();
  const client = useQueryClient();
  const [, navigate] = useLocation();
  const [password, setPassword] = useState("");
  const [understood, setUnderstood] = useState(false);
  const check = useQuery({ queryKey: ["deletion-check"], queryFn: () => api<{ blockers: string[] }>("/api/coworking/account/deletion-check"), enabled: Boolean(me.data), staleTime: 0 });
  const packs = useQuery({ queryKey: ["forfaits"], queryFn: () => api<{ rows: { availableMinutes: number }[] }>("/api/coworking/forfaits"), enabled: Boolean(me.data) });
  const remaining = (packs.data?.rows ?? []).reduce((sum, f) => sum + Math.max(0, f.availableMinutes), 0);
  const remove = useMutation({
    mutationFn: () => api<{ deleted: boolean }>("/api/coworking/account/delete", "POST", { password, confirm: true }),
    onSuccess: () => {
      client.clear();
      navigator.serviceWorker?.controller?.postMessage("logout");
      try { sessionStorage.clear(); localStorage.removeItem("mbl-favorites"); } catch { /* */ }
      navigate("/compte/supprime", { replace: true });
    },
  });
  if (me.error) return <SessionError title="Supprimer mon compte" error={me.error} retry={() => me.refetch()} />;
  if (!me.data) return <Shell><PageHead title="Supprimer mon compte" back="/compte" /><LoginPrompt reason="Connectez-vous pour supprimer votre compte." retour="/compte/suppression" /></Shell>;
  const blockers = check.data?.blockers ?? [];
  return <Shell><PageHead title="Supprimer mon compte" back="/compte" />
    <form className="stack" style={{ maxWidth: 560 }} onSubmit={(e: FormEvent) => { e.preventDefault(); if (password && understood && !blockers.length) remove.mutate(); }}>
      <p>La suppression est <strong>immédiate et définitive</strong> : votre nom, vos coordonnées, vos messages et votre accès sont effacés, sur l’application comme sur maisonbeauxlieux.com.</p>
      <p className="muted">Seules les informations que la loi impose de conserver (réservations réglées, paiements et remboursements, packs achetés) sont gardées pendant la durée légale, sans votre nom ni vos coordonnées.</p>
      {remaining > 0 && <Notice tone="warn">Il vous reste <strong>{Math.floor(remaining / 60)} h{remaining % 60 ? ` ${remaining % 60} min` : ""}</strong> sur vos packs d’heures : elles seront perdues. Contactez l’équipe avant de supprimer votre compte si vous souhaitez en discuter.</Notice>}
      {check.isLoading ? <Skeleton height={60} /> : check.error ? <ErrorBox error={check.error} retry={() => check.refetch()} />
        : blockers.length ? <Notice tone="error" ><strong>Suppression impossible pour le moment</strong>{blockers.map(b => <span key={b}><br />{b}</span>)}</Notice> : <>
        <div className="field"><label htmlFor="del-password">Mot de passe</label>
          <input id="del-password" className="input" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></div>
        <label className="check"><input type="checkbox" checked={understood} onChange={e => setUnderstood(e.target.checked)} data-testid="deletion-understood" />
          <span>Je comprends que mon compte sera supprimé définitivement.</span></label>
        <ErrorBox error={remove.error} />
        <button type="submit" className="btn btn-primary btn-block" style={{ background: "var(--danger, #9b2c2c)" }} disabled={!password || !understood || remove.isPending} data-testid="button-delete-account">Supprimer définitivement mon compte</button>
      </>}
    </form></Shell>;
}

export function DeletionDone() {
  return <Shell><PageHead title="Compte supprimé" />
    <div className="stack" style={{ maxWidth: 560 }}>
      <Notice tone="ok">Votre compte a été supprimé. Merci d’avoir utilisé Maison Beaux Lieux.</Notice>
      <Link href="/" className="btn btn-ghost btn-block">Retour à l’accueil</Link>
    </div></Shell>;
}
