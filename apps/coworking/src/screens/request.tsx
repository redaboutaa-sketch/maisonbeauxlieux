import { useEffect, useState } from "react";
import { amountLines } from "@shared/vat";
import { Link, useLocation } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2 } from "lucide-react";
import { api, ApiError, endpoints } from "../api";
import { addMinutes, dayLong, durationLabel, euro, formulaNames, hmToLabel, readDraft, saveDraft, useMe } from "../lib";
import { ErrorBox, Notice, PageHead, Shell, Skeleton } from "../ui";
import { useCatalog } from "./home";
import { usePaymentConfig } from "./payment";
import { requestPaymentText } from "@shared/payment-text";

type Sent = { reference: string; threadId: string; created: boolean; emailEnabled: boolean };

export function RequestScreen() {
  const [draft] = useState(readDraft);
  const me = useMe();
  const catalog = useCatalog();
  const client = useQueryClient();
  const [, navigate] = useLocation();
  const space = catalog.data?.find(s => s.id === draft?.spaceId);
  const [guests, setGuests] = useState(1);
  // Postes individuels : choix proposé seulement si la réservation par poste est ouverte pour cet espace (catalogue serveur).
  const [seats, setSeats] = useState(1);
  const [use, setUse] = useState("");
  const [needs, setNeeds] = useState("");
  const [phone, setPhone] = useState("");
  // Pack d'heures choisi : identifiant envoyé au serveur (solde, validité et espace revérifiés), débit à la confirmation.
  const [packId, setPackId] = useState<number | null>(null);
  // À l'heure : un ou plusieurs postes. Demi-journée, journée et pack : salle entière (devis demandé en conséquence).
  const seatBooking = space?.seats?.booking && draft?.formula === "hour" && packId == null ? space.seats : null;
  const seatPart = seatBooking ? { seats } : {};
  const packPart = packId != null ? { pack: true } : {};
  const [accepted, setAccepted] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);
  const slot = draft && { start: `${draft.date}T${draft.start}`, end: `${draft.date}T${addMinutes(draft.start, draft.minutes)}` };
  // Récapitulatif : devis serveur (prix, durée, disponibilité) ; l'empreinte garantit que l'envoi porte exactement sur ce devis.
  const quote = useQuery({
    queryKey: ["quote", draft?.key, guests, seatBooking ? seats : null, packId != null], enabled: Boolean(draft && slot), retry: false,
    queryFn: () => endpoints.quote({ spaceId: draft!.spaceId, slot: slot!, formula: draft!.formula, guests, ...seatPart, ...packPart }),
  });
  const forfaits = useQuery({ queryKey: ["forfaits"], queryFn: endpoints.forfaits, enabled: Boolean(me.data) });
  const usable = (forfaits.data?.rows ?? []).filter(f => (f.state ?? "Actif") === "Actif" && f.availableMinutes > 0 && (!f.spaceId || f.spaceId === draft?.spaceId));
  const pack = usable.find(f => f.id === packId);
  // Texte du règlement selon la configuration réelle (réglage de la direction + paiements actifs), lue auprès du serveur.
  const payments = usePaymentConfig();
  const paymentText = requestPaymentText(payments.data?.settlement?.rental);
  const needed = draft?.minutes ?? 0;
  const packOk = !pack || (needed >= 60 && (needed - 60) % 30 === 0 && needed <= pack.availableMinutes);
  useEffect(() => { if (space && !use) setUse(space.uses[0] ?? ""); }, [space]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = useMutation({
    mutationFn: () => api<Sent>("/api/coworking/requests", "POST", {
      key: draft!.key, spaceId: draft!.spaceId, slot, formula: draft!.formula, guests, ...seatPart, use: use.trim(), needs: needs.trim() || undefined,
      phone: me.data?.hasPhone ? undefined : phone.trim(), forfait: pack ? pack.id : undefined, quote: quote.data!.fingerprint,
    }),
    // Clé d'idempotence conservée jusqu'à la réussite : un nouvel essai après une coupure réseau renvoie la même demande, jamais une seconde.
    onSuccess: data => { setSent(data); saveDraft(null); client.invalidateQueries({ queryKey: ["reservations"] }); },
    // Tarif, durée ou disponibilité modifiés depuis le récapitulatif : nouveau devis serveur affiché et nouvel accord demandé.
    onError: error => { if (error instanceof ApiError && error.status === 409) { setAccepted(false); client.invalidateQueries({ queryKey: ["quote"] }); client.invalidateQueries({ queryKey: ["catalog"] }); } },
  });

  if (sent) return <Shell>
    <div className="stack" style={{ maxWidth: 560, margin: "24px auto 0", textAlign: "center" }}>
      <CheckCircle2 size={56} strokeWidth={1.3} color="var(--success)" style={{ margin: "0 auto" }} aria-hidden />
      <h1 className="h1">Demande envoyée</h1>
      <p><strong>Elle n’est pas encore confirmée.</strong> L’équipe vérifie le créneau et vous répond ; vous retrouverez sa réponse dans « Réservations ».</p>
      <p className="muted">Référence : <strong>{sent.reference}</strong>{sent.emailEnabled ? " · un accusé de réception est envoyé par e-mail" : ""}</p>
      <Link href={`/reservations/${sent.threadId}`} className="btn btn-primary btn-block">Suivre ma demande</Link>
      <Link href="/" className="btn btn-ghost btn-block">Retour à l’accueil</Link>
    </div>
  </Shell>;
  if (!draft) return <Shell><PageHead title="Récapitulatif" back="/" /><Notice tone="neutral">Aucun créneau sélectionné. <Link href="/espaces">Choisir un espace</Link></Notice></Shell>;
  if (catalog.isLoading || me.isLoading) return <Shell><PageHead title="Récapitulatif" back /><Skeleton height={260} /></Shell>;
  const valid = use.trim().length >= 3 && accepted && (me.data?.hasPhone || phone.trim().length >= 6) && quote.isSuccess;
  return <Shell>
    <PageHead title="Récapitulatif" back />
    <div className="stack" style={{ maxWidth: 640 }}>
      <div className="summary"><dl>
        <div className="line"><dt>Espace</dt><dd>{space?.name ?? "—"}</dd></div>
        <div className="line"><dt>Date</dt><dd>{dayLong(draft.date)}</dd></div>
        <div className="line"><dt>Horaire</dt><dd>{hmToLabel(draft.start)} – {hmToLabel(addMinutes(draft.start, draft.minutes))}</dd></div>
        <div className="line"><dt>Format</dt><dd>{formulaNames[draft.formula]} · {durationLabel(draft.minutes)}</dd></div>
        {seatBooking && <div className="line"><dt><label htmlFor="seats">Nombre de postes</label></dt><dd>
          <select id="seats" value={seats} onChange={e => { setSeats(Number(e.target.value)); setAccepted(false); }}>
            {Array.from({ length: seatBooking.count ?? 1 }, (_v, i) => i + 1).map(n => <option key={n} value={n}>{n} poste{n > 1 ? "s" : ""}</option>)}</select></dd></div>}
        {quote.data && amountLines(quote.data) ? amountLines(quote.data)!.map(line => <div key={line.key} className="line" data-testid={`quote-${line.key}`}><dt>{line.label}</dt><dd>{line.value}</dd></div>)
          : <>{quote.data?.wholeRoom && <div className="line" data-testid="quote-seats"><dt>Réservation</dt><dd>Salle entière</dd></div>}
            <div className="line"><dt>Montant</dt><dd>{quote.isLoading ? "Calcul…" : pack ? "Réglé avec votre pack" : "À confirmer par l’équipe"}</dd></div></>}
      </dl></div>
      {quote.error && <Notice tone="error">{(quote.error as Error).message}{" "}
        {(quote.error as ApiError).status === 409 || (quote.error as ApiError).status === 400 ? <Link href={space ? `/espaces/${space.slug}` : "/"}>Choisir un autre créneau</Link> : null}</Notice>}
      {!pack && <Notice tone="info"><span data-testid="request-payment-text">Le montant est calculé par la Maison Beaux Lieux. Aucun paiement n’est demandé à l’envoi de la demande. {paymentText.text}</span>
        {paymentText.secure && <><br /><strong data-testid="request-payment-secure">{paymentText.secure}</strong></>}</Notice>}

      {me.error ? <ErrorBox error={me.error} retry={() => me.refetch()} /> : !me.data ? <div className="panel" style={{ padding: 18 }}>
        <p style={{ marginTop: 0 }}><strong>Connectez-vous pour envoyer votre demande.</strong> Votre sélection est conservée.</p>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <Link href="/connexion?retour=/demande" className="btn btn-primary btn-sm">Se connecter</Link>
          <Link href="/inscription?retour=/demande" className="btn btn-ghost btn-sm">Créer un compte</Link>
        </div>
      </div> : <form className="stack" onSubmit={e => { e.preventDefault(); if (valid && !send.isPending) send.mutate(); }} noValidate>
        <div className="field"><label htmlFor="guests">Personnes présentes (vous comprise)</label>
          <input id="guests" className="input" type="number" inputMode="numeric" min={1} max={20} value={guests} onChange={e => setGuests(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} /></div>
        <div className="field"><label htmlFor="use">Activité prévue</label>
          <input id="use" className="input" value={use} maxLength={240} onChange={e => setUse(e.target.value)} placeholder="Ex. : soins du visage" aria-describedby="use-help" />
          <span className="help" id="use-help">3 caractères minimum.</span></div>
        {!me.data.hasPhone && <div className="field"><label htmlFor="phone">Téléphone</label>
          <input id="phone" className="input" type="tel" autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} />
          <span className="help">Pour que l’équipe puisse vous joindre au sujet de cette demande.</span></div>}
        <div className="field"><label htmlFor="needs">Besoins particuliers (facultatif)</label>
          <textarea id="needs" className="input" value={needs} maxLength={1400} onChange={e => setNeeds(e.target.value)} /></div>
        {usable.length > 0 && <div className="panel" style={{ padding: 14 }} data-testid="pack-choice">
          <label className="check"><input type="checkbox" checked={Boolean(pack)} onChange={e => setPackId(e.target.checked ? usable[0].id : null)} data-testid="pack-use" />
            <span>Utiliser mon pack d’heures<br /><span className="help">Rien à payer : les heures sont débitées à la confirmation par l’équipe et rendues si la réservation est annulée avant son début.</span></span></label>
          {pack && <>
            {usable.length > 1 && <select className="input" value={pack.id} onChange={e => setPackId(Number(e.target.value))} aria-label="Pack utilisé">
              {usable.map(f => <option key={f.id} value={f.id}>Pack {f.hours} h · {durationLabel(f.availableMinutes)} disponibles</option>)}</select>}
            <div className="summary" style={{ marginTop: 8 }}><dl>
              <div className="line"><dt>Solde disponible</dt><dd>{durationLabel(pack.availableMinutes)}</dd></div>
              <div className="line"><dt>Heures nécessaires</dt><dd>{durationLabel(needed)}</dd></div>
              <div className="line"><dt>Solde après</dt><dd data-testid="pack-after">{durationLabel(Math.max(pack.availableMinutes - needed, 0))}</dd></div>
            </dl></div>
            {!packOk && <p className="help" role="alert" style={{ color: "var(--bad, #a33)" }}>{needed > pack.availableMinutes ? "Solde insuffisant pour ce créneau." : "Un pack se consomme par 60 minutes au minimum, puis par pas de 30 minutes."}</p>}
          </>}
        </div>}
        <label className="check"><input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} />
          <span>J’ai compris que cette demande doit être confirmée par l’équipe avant d’être réservée.</span></label>
        <ErrorBox error={send.error} />
        {send.error instanceof ApiError && send.error.status === 409 && <p className="help" role="status">Le récapitulatif a été actualisé : vérifiez le montant affiché, puis confirmez à nouveau votre accord avant l’envoi.</p>}
        {send.error && (send.error as ApiError).status === 0 && <p className="help">Votre demande a peut-être déjà été reçue : renvoyer avec le même bouton ne crée pas de doublon.</p>}
        <button type="submit" className="btn btn-primary btn-block" disabled={!valid || !packOk || send.isPending}>{send.isPending ? "Envoi…" : "Envoyer ma demande"}</button>
        <button type="button" className="btn-text" onClick={() => navigate(space ? `/espaces/${space.slug}` : "/")}>Modifier le créneau</button>
      </form>}
    </div>
  </Shell>;
}
