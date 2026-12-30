// Page ouverte par le lien personnel de l'e-mail : suivre, accepter une place libérée ou annuler, sans compte.
import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { formatParis } from "@shared/agenda";
import { MODELES_PATH, type BookingState, type ModelAppointment } from "@shared/modeles";
import { GoldRule, panel, primaryButton, secondaryButton } from "@/components/premium";
import { modelDay, modelTime } from "@/lib/modeles";
import { euros } from "@/lib/tarifs";
import { supportApi, supportError } from "@/lib/support-api";

const titles: Record<BookingState, string> = { confirmed: "Votre rendez-vous est confirmé", review: "Votre demande est en cours de vérification", offered: "Une place vous est réservée", waitlist: "Vous êtes sur la liste d’attente", cancelled: "Ce rendez-vous est annulé", attended: "Merci de votre venue", absent: "Ce rendez-vous est passé" };
export default function RendezVousModele() {
  const [link, setLink] = useState<{ id: string; token: string } | null>(), [asking, setAsking] = useState(false);
  const act = useMutation({ mutationFn: ({ to, ...body }: { to: string; id: string; token: string }) => supportApi<ModelAppointment>(`/api/modeles/rendez-vous${to}`, "POST", body), onSuccess: () => setAsking(false) });
  const [shown, setShown] = useState<ModelAppointment>();
  // Le code reste après le « # » : il n'est jamais transmis dans l'adresse au serveur ni à la mesure d'audience.
  useEffect(() => {
    const read = () => { const m = /^#([0-9a-f-]{36})\.([\w-]{20,100})$/.exec(window.location.hash); const next = m ? { id: m[1], token: m[2] } : null; setLink(next); setShown(undefined); if (next) act.mutate({ to: "", ...next }, { onSuccess: setShown }); };
    window.scrollTo(0, 0); read(); window.addEventListener("hashchange", read); return () => window.removeEventListener("hashchange", read);
  }, []);
  const run = (to: string) => link && act.mutate({ to, ...link }, { onSuccess: setShown });
  const a = shown, live = a && !a.past && ["confirmed", "review", "offered", "waitlist"].includes(a.status);
  return <section className="mx-auto max-w-2xl px-5 py-12 text-mbl-ink sm:py-16">
    <h1 className="font-serif text-4xl leading-tight" data-testid="appointment-title">{a ? titles[a.status] : "Mon rendez-vous modèle"}</h1><GoldRule className="mt-4" />
    {link === null && <p className="mt-6">Ouvrez cette page avec le lien reçu par e-mail.</p>}
    {link && !a && !act.isError && <p role="status" className="mt-6">Chargement…</p>}
    {act.isError && <p role="alert" className="mt-6 font-medium text-red-800">{supportError(act.error)}</p>}
    {a && <>
      {a.status === "offered" && a.offeredUntil && !a.past && <p className="mt-6 text-lg">Acceptez-la avant le {formatParis(a.offeredUntil)}. Ensuite, elle sera proposée à la personne suivante.</p>}
      {a.status === "review" && <p className="mt-6">La formatrice relit vos réponses. Vous recevrez un e-mail dès que le rendez-vous est confirmé.</p>}
      {a.status === "waitlist" && a.position && <p className="mt-6">Votre rang : {a.position}. Si une place se libère, vous recevrez un e-mail pour l’accepter.</p>}
      {a.reason && <p className="mt-6">Message de l’équipe : {a.reason}</p>}
      <dl className={`${panel} mt-6 divide-y divide-mbl-line px-5`}>{([["Prestation", a.title], ["Date", `${modelDay(a.startAt)} à ${modelTime(a.startAt)}`], ["Lieu", a.location], ["Tarif modèle", `${euros(a.price)} TTC`]] as const).map(([k, v]) => <div key={k} className="grid gap-1 py-3 sm:grid-cols-[9rem_1fr]"><dt className="text-sm font-semibold">{k}</dt><dd className="text-mbl-body">{v}</dd></div>)}</dl>
      {live && (a.conditions || a.practical) && <p className="mt-5 whitespace-pre-line text-mbl-body">{[a.conditions, a.practical].filter(Boolean).join("\n\n")}</p>}
      {live && (asking ? <div className="mt-7 space-y-3" role="alertdialog" aria-label="Confirmer l’annulation"><p className="font-medium">{a.status === "waitlist" ? "Quitter la liste d’attente ?" : "Annuler ce rendez-vous ? Votre place sera proposée à une autre personne."}</p>
        <div className="flex flex-col gap-3 sm:flex-row"><button type="button" className={primaryButton} disabled={act.isPending} onClick={() => run("/annuler")} data-testid="appointment-cancel-confirm">{a.status === "waitlist" ? "Quitter la liste" : "Oui, annuler"}</button><button type="button" className={secondaryButton} onClick={() => setAsking(false)}>Garder</button></div></div>
        : <div className="mt-7 flex flex-col gap-3 sm:flex-row">{a.status === "offered" && <button type="button" className={primaryButton} disabled={act.isPending} onClick={() => run("/accepter")} data-testid="appointment-accept">Accepter la place</button>}
          <button type="button" className={secondaryButton} onClick={() => setAsking(true)} data-testid="appointment-cancel">{a.status === "waitlist" ? "Quitter la liste d’attente" : a.status === "offered" ? "Refuser la place" : "Annuler mon rendez-vous"}</button></div>)}
      {!live && <Link href={MODELES_PATH} className={`${secondaryButton} mt-7`}>Voir les autres rendez-vous</Link>}
    </>}
  </section>;
}
