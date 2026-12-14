// E-mails du règlement d'une réservation confirmée (texte brut, comme les autres e-mails du site) : reçu de paiement et lien
// « Payer ma réservation ». Aucun lien Stripe figé : le lien mène à l'espace client, où le montant et l'éligibilité sont relus.
import { and, eq, gt, isNull } from "drizzle-orm";
import { paymentOrders, spaces, supportClaims } from "@shared/schema";
import { formatParis, parisLocal, shortSpaceName } from "@shared/agenda";
import { db } from "../db";
import { claimCode, digest } from "../support/service";
import { settlementState } from "./settlement-state";

const money = (cents: number) => `${(cents / 100).toFixed(2).replace(".", ",")} €`;
const slotText = (slot: { start: string; end: string }) => {
  const day = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(slot.start));
  return `${day}, ${parisLocal(slot.start).slice(11, 16)}–${parisLocal(slot.end).slice(11, 16)}`;
};
/** Formation : dates seules (aucun horaire communiqué, décision du 13/12/2026). */
const datesText = (slots: { start: string }[]) => {
  const days = Array.from(new Set(slots.map(s => parisLocal(s.start).slice(0, 10)))).sort();
  const f = (d: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${d}T12:00:00Z`));
  return days.length > 1 ? `du ${f(days[0])} au ${f(days[days.length - 1])}` : f(days[0]);
};
const link = (origin: string, threadId: string) => `${origin}/mon-compte?vue=messages&fil=${threadId}`;

async function spaceName(id: number | null | undefined) {
  if (!id) return "Espace";
  const [space] = await db.select({ name: spaces.name }).from(spaces).where(eq(spaces.id, id));
  return space ? shortSpaceName(space.name) : "Espace";
}

/** Paragraphe ajouté à l'e-mail de changement de statut quand la réservation confirmée est payable en ligne. */
export async function payableNotice(threadId: string, origin: string) {
  const state = await settlementState(db, threadId);
  if (!state.payableAfterClaim || state.remainingCents <= 0) return null;
  const training = state.dossier?.kind === "training";
  return [
    training ? "Votre inscription est confirmée. Vous pouvez dès maintenant la régler en ligne." : "Votre réservation est confirmée. Vous pouvez dès maintenant régler votre réservation en ligne.",
    `Montant à régler : ${money(state.remainingCents)} TTC`,
    `${training ? "Payer mon inscription" : "Payer ma réservation"} : ${link(origin, threadId)}`,
    state.clientId ? "" : "Pour payer en ligne, connectez-vous ou créez un compte avec cette adresse e-mail, puis rattachez la demande (Mon compte → Mes messages).",
  ].filter(Boolean).join("\n");
}

type Job = { kind: string; threadId: string; eventKey: string; claimId: string | null };

export async function paymentMail(job: Job, reference: string, origin: string): Promise<{ subject: string; body: string } | { skip: string }> {
  const state = await settlementState(db, job.threadId);
  const dossier = state.dossier;
  const training = dossier?.kind === "training";
  const slots = training ? state.sessionSlots ?? [] : dossier?.current ? [dossier.current] : [];
  if (!dossier || !slots.length) return { skip: "dossier_missing" };
  const space = training ? dossier.snapshot.title : await spaceName(dossier.spaceId);
  const when = training ? datesText(slots) : slotText(slots[0]);
  const what = training ? "Formation" : "Espace";
  const noun = training ? "inscription" : "réservation";
  if (job.kind === "payment") {
    const orderId = job.eventKey.replace(/^payment-mail:/, "");
    const [order] = await db.select().from(paymentOrders).where(eq(paymentOrders.id, orderId));
    if (!order || order.payment !== "succeeded" || order.threadId !== job.threadId) return { skip: "payment_missing" };
    return {
      subject: state.remainingCents === 0 ? `Paiement reçu : votre ${noun} est réglée` : `Paiement reçu pour votre ${noun}`,
      body: [
        `Référence : ${reference}`,
        `${what} : ${space}`,
        `${training ? "Dates" : "Date et créneau"} : ${when}`,
        `Montant réglé : ${money(order.amountCents)} TTC`,
        `Date du paiement : ${order.paidAt ? formatParis(order.paidAt.toISOString()) : "—"}`,
        `Statut du règlement : ${state.remainingCents === 0 ? "réglée" : `partiellement réglée (reste ${money(state.remainingCents)})`}`,
        `Référence du paiement : ${order.reference}`,
        "",
        `Votre ${noun} reste confirmée ; ce message ne la modifie pas.`,
        `Votre espace client : ${link(origin, job.threadId)}`,
      ].join("\n"),
    };
  }
  // Lien de paiement envoyé par l'équipe : seulement si la réservation est encore payable au moment de l'envoi.
  if (!state.payableAfterClaim || state.remainingCents <= 0) return { skip: "not_payable" };
  let code: string | null = null;
  if (job.claimId) {
    const [claim] = await db.select({ id: supportClaims.id, digest: supportClaims.digest }).from(supportClaims)
      .where(and(eq(supportClaims.id, job.claimId), isNull(supportClaims.revokedAt), gt(supportClaims.expiresAt, new Date())));
    if (claim && digest(claimCode(claim.id)) === claim.digest) code = claimCode(claim.id);
  }
  return {
    subject: training ? "Votre inscription est confirmée : réglez-la en ligne" : "Votre réservation est confirmée : réglez-la en ligne",
    body: [
      training ? "Votre inscription est confirmée. Vous pouvez dès maintenant la régler en ligne." : "Votre réservation est confirmée. Vous pouvez dès maintenant régler votre réservation en ligne.",
      "",
      `Référence : ${reference}`,
      `${what} : ${space}`,
      `${training ? "Dates" : "Date et créneau"} : ${when}`,
      `Montant à régler : ${money(state.remainingCents)} TTC`,
      "",
      `${training ? "Payer mon inscription" : "Payer ma réservation"} : ${link(origin, job.threadId)}`,
      "Le montant est vérifié de nouveau avant le paiement, sur la page sécurisée de Stripe.",
      ...(state.clientId ? [] : ["", "Pour payer en ligne, connectez-vous ou créez un compte avec cette adresse e-mail, puis, dans Mon compte → Mes messages, rattachez la demande avec la référence ci-dessus et ce code personnel valable 24 heures :", code ?? "(demandez un nouveau code depuis Mon compte → Mes messages)"]),
    ].join("\n"),
  };
}
