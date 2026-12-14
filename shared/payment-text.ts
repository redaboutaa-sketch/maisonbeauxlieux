// Textes du règlement présentés au client, communs au site et à l'application. Ils dépendent de l'état réel renvoyé par
// /api/payments/config (réglage de la direction « paiement des réservations confirmées » + interrupteur général des paiements) :
// aucun texte ne promet ni n'exclut le paiement en ligne indépendamment de la configuration.
export type SettlementMode = "open" | "paused" | "off";

/** Récapitulatif d'une demande : jamais de paiement exigé à l'envoi ; ce qui se passe après la confirmation. */
export function requestPaymentText(mode: SettlementMode | undefined, training = false) {
  const thing = training ? "inscription" : "réservation";
  const after = `Après confirmation de votre ${thing} par notre équipe`;
  if (mode === "open") return {
    text: `${after}, vous pourrez régler votre ${thing} directement depuis votre espace client.`,
    secure: "Paiement sécurisé par Stripe",
    short: "Aucun paiement à l’envoi de la demande : vous réglez en ligne après confirmation.",
  };
  if (mode === "paused") return {
    text: `${after}, le règlement se fait auprès de l’équipe : le paiement en ligne est momentanément indisponible.`,
    secure: null,
    short: "Aucun paiement à l’envoi de la demande. Règlement auprès de l’équipe après confirmation.",
  };
  if (mode === "off") return {
    text: `${after}, le règlement se fait auprès de l’équipe.`,
    secure: null,
    short: "Aucun paiement à l’envoi de la demande. Règlement auprès de l’équipe après confirmation.",
  };
  // Configuration pas encore lue : rien d'affirmé sur le mode de règlement.
  return { text: `Aucun paiement n’est demandé à l’envoi : votre ${thing} est d’abord confirmée par notre équipe.`, secure: null,
    short: "Demande soumise à la confirmation de l’équipe. Aucun paiement à l’envoi." };
}
