// Gestion rétroactive des réservations (administration) : libellés partagés par le serveur et l'interface d'équipe.
// Aucune règle métier ici : les contrôles (permission, réglage de la direction, conflits, forfaits, paiements) sont faits côté serveur.

/** Motifs proposés avant toute opération rétroactive (« Autre motif » exige un commentaire). */
export const retroMotives = {
  late_confirmation: "Prestation réalisée, confirmation administrative tardive",
  unprocessed: "Demande ancienne non traitée",
  phone: "Réservation prise par téléphone",
  onsite: "Réservation prise directement à l’accueil",
  payment: "Régularisation d’un règlement",
  correction: "Correction d’une erreur de saisie",
  other: "Autre motif",
} as const;
export type RetroMotive = keyof typeof retroMotives;

/** Opérations rétroactives possibles sur une location dont le créneau est passé. */
export const retroActions = {
  confirm: "Confirmer rétroactivement",
  move: "Modifier le créneau ou l’espace",
  complete: "Marquer la prestation comme réalisée",
  forfait: "Régulariser une consommation de forfait",
  cancel: "Annuler la réservation",
  close: "Clôturer la demande",
} as const;
export type RetroAction = keyof typeof retroActions;

/** Situation du règlement déclarée à la confirmation rétroactive (jamais « payée » par défaut). */
export const retroSettlementModes = {
  unpaid: "Règlement non reçu",
  received: "Règlement déjà reçu (total ou partiel)",
  forfait: "Couvert par un forfait du client",
  none: "Aucun règlement requis (justification obligatoire)",
  verify: "Règlement à vérifier",
} as const;
export type RetroSettlementMode = keyof typeof retroSettlementModes;

export const retroNotice = "Ce créneau est antérieur à la date actuelle. Vous pouvez régulariser cette demande en tant qu’administrateur autorisé.";
