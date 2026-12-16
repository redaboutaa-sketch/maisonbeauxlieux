import { shortSpaceName } from "@shared/agenda";
import { useEffect, useState, type FormEvent } from "react";
import { Link } from "wouter";
import { reviewDate, reviewToken, type ReviewContext } from "@shared/reviews";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, RequestShell } from "@/components/agenda/forms";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supportApi } from "@/lib/support-api";

const unavailable = "Ce lien est invalide, a expiré ou a déjà été utilisé.";

function captureToken() {
  const token = reviewToken.safeParse(new URLSearchParams(location.hash.slice(1)).get("invitation"));
  return token.success ? token.data : null;
}

export default function DonnerUnAvis() {
  const [token, setToken] = useState(captureToken);
  const [context, setContext] = useState<ReviewContext>();
  const [checking, setChecking] = useState(Boolean(token));
  const [failed, setFailed] = useState<string | undefined>(token ? undefined : unavailable);
  const [retry, setRetry] = useState(0);
  const [note, setNote] = useState(0);
  const [comment, setComment] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [profession, setProfession] = useState("");
  const [consent, setConsent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>();
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (location.hash) history.replaceState(history.state, "", location.pathname);
  }, []);
  useEffect(() => {
    if (!token) return;
    let current = true;
    setChecking(true);
    setFailed(undefined);
    supportApi<ReviewContext>("/api/avis/invitation", "POST", { token })
      .then(data => { if (current) setContext(data); })
      .catch(e => { if (current) setFailed(e instanceof Error ? e.message : "Impossible de vérifier le lien."); })
      .finally(() => { if (current) setChecking(false); });
    return () => { current = false; };
  }, [token, retry]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !context || saving || note < 1) return;
    setSaving(true);
    setError(undefined);
    try {
      await supportApi("/api/avis/depot", "POST", { token, note, comment, displayName, profession, consent });
      setToken(null);
      setSent(true);
    } catch (e) { setError(e); }
    finally { setSaving(false); }
  }

  return <RequestShell heading="Donner votre avis" paragraph="Votre retour est facultatif. Vous pouvez le transmettre à l’équipe sans autoriser sa publication.">
    {checking && <p role="status">Vérification de l’invitation…</p>}
    {sent ? <div role="status" data-testid="review-received" className="space-y-2 rounded-lg border bg-card p-5">
      <p className="font-semibold">Merci, votre avis a été enregistré.</p>
      <p>{consent ? "Il sera relu avant toute publication. Vous pouvez retirer votre autorisation dans le dossier correspondant (Mon compte → Mes messages) ou via la page Contact." : "Il reste interne. Vous n’avez pas autorisé sa publication."}</p>
      <Link className="inline-block text-primary underline" href="/temoignages">Voir les témoignages</Link>
    </div> : failed ? <div className="space-y-3 rounded-lg border bg-card p-5">
      <p role="alert">{failed}</p>
      {token && failed !== unavailable && <Button type="button" onClick={() => setRetry(n => n + 1)}>Réessayer</Button>}
      <p className="text-sm">Si vous avez fermé ou actualisé le formulaire, ouvrez de nouveau le lien reçu par e-mail.</p>
    </div> : context && !checking && <form className="space-y-5 rounded-lg border bg-card p-5 sm:p-7" onSubmit={submit} data-testid="review-form">
      <div>
        <p className="font-semibold">{context.kind === "training" ? "Formation" : "Location"} · {context.kind === "training" ? context.title : shortSpaceName(context.title)}</p>
        <p className="mt-1 text-sm text-muted-foreground">Expérience du {reviewDate(context.experienceDate)}. Les champs marqués d’un * sont obligatoires.</p>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Votre note (sur 5) *</legend>
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5].map(value => <label key={value} className="flex min-h-11 items-center gap-2 rounded-md border px-3 text-sm">
            <input type="radio" name="note" value={value} required checked={note === value} onChange={() => setNote(value)} aria-label={`${value} sur 5`} />
            {value}
          </label>)}
        </div>
      </fieldset>
      <div className="space-y-1"><Label htmlFor="review-comment">Votre avis *</Label><Textarea id="review-comment" value={comment} onChange={e => setComment(e.target.value)} required minLength={3} maxLength={2000} rows={5} /></div>
      <Field id="review-name" label="Prénom ou nom d’affichage *" value={displayName} change={setDisplayName} required maxLength={70} />
      <Field id="review-profession" label="Activité professionnelle (facultative)" value={profession} change={setProfession} maxLength={100} />
      <p className="text-sm text-muted-foreground">Ne saisissez pas de coordonnées, ni de données personnelles concernant d’autres personnes.</p>
      <label className="flex items-start gap-3 rounded-md border p-4 text-sm">
        <input className="mt-1" type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />
        <span>J’autorise Maison Beaux Lieux à publier sur son site ma note, mon commentaire, mon nom d’affichage, mon activité si renseignée et le contexte de mon expérience. Je peux retirer cette autorisation à tout moment.</span>
      </label>
      <p className="text-sm text-muted-foreground">Sans autorisation, l’avis reste interne. Voir la <Link className="text-primary underline" href="/confidentialite">politique de confidentialité</Link>.</p>
      <ErrorText error={error} />
      <Button type="submit" disabled={saving}>{saving ? "Enregistrement…" : consent ? "Envoyer pour modération" : "Envoyer à l’équipe uniquement"}</Button>
    </form>}
  </RequestShell>;
}
