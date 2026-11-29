// D4 · Modèles dédiés : rappel à 48 h et expiration à 72 h, distincts pour une proposition initiale et un déplacement.
// Aucune donnée personnelle ni détail de créneau dans l'e-mail : la référence, l'échéance et le lien vers le compte.
// L'expiration d'un déplacement ne parle jamais d'annulation : la réservation existante est conservée.
import { formatParis } from "@shared/agenda";

export const proposalDelays = { reminderHours: 48, expiryHours: 72 } as const;

export type ProposalMailKind = "reminder" | "expired";

export function proposalMail(kind: ProposalMailKind, move: boolean, expiresAt: Date, reference: string, follow: string) {
  const until = formatParis(expiresAt.toISOString());
  const account = `Mon compte → Mes messages : ${follow}`;
  if (kind === "reminder" && !move) return {
    subject: "Rappel : une proposition de créneau attend votre réponse",
    body: `Référence : ${reference}\n\nNous vous avons proposé un créneau pour votre demande. Cette proposition reste valable jusqu’au ${until} (heure de Paris).\n\nPour l’accepter ou la refuser : ${account}\n\nSans réponse à cette échéance, la proposition expirera et votre demande repassera en étude ; l’équipe reviendra vers vous.`,
  };
  if (kind === "reminder") return {
    subject: "Rappel : une proposition de déplacement attend votre réponse",
    body: `Référence : ${reference}\n\nNous vous avons proposé de déplacer votre réservation. Cette proposition reste valable jusqu’au ${until} (heure de Paris).\n\nVotre réservation actuelle reste confirmée tant que vous n’avez pas accepté le nouveau créneau.\n\nPour accepter ou refuser le déplacement : ${account}\n\nSans réponse à cette échéance, la proposition expirera et votre réservation actuelle sera simplement conservée.`,
  };
  if (!move) return {
    subject: "Votre proposition de créneau a expiré",
    body: `Référence : ${reference}\n\nLa proposition de créneau faite pour votre demande est arrivée à échéance le ${until} (heure de Paris) sans réponse. Elle ne peut plus être acceptée.\n\nVotre demande reste ouverte : elle repasse en étude et l’équipe revient vers vous avec une nouvelle proposition.\n\nPour suivre le dossier : ${account}`,
  };
  return {
    subject: "Proposition de déplacement expirée : votre réservation est maintenue",
    body: `Référence : ${reference}\n\nLa proposition de déplacement de votre réservation est arrivée à échéance le ${until} (heure de Paris) sans réponse. Elle ne peut plus être acceptée.\n\nVotre réservation actuelle est conservée, sans aucun changement de date, d’horaire ni d’espace.\n\nPour suivre le dossier : ${account}`,
  };
}

/** Clé de file d'attente « agenda-mail:proposal-reminder:<id> » ou « agenda-mail:proposal-expired:<id> ». */
export function proposalMailKey(eventKey: string) {
  const match = /^agenda-mail:proposal-(reminder|expired):(\d+)$/.exec(eventKey);
  return match ? { kind: match[1] as ProposalMailKind, proposalEvent: Number(match[2]) } : null;
}
