// Offre 2027 « formation + heures de coworking » : réglages de l'administration et version publique.
// Sans bibliothèque de validation : ce fichier est chargé par les pages publiques.
export const OFFER_KEY = { section: "offre", key: "formation_2027" } as const;

export type OfferScope = "poste" | "salle";
export interface OfferSettings {
  enabled: boolean; popup: boolean; banner: boolean;
  eyebrow: string; title: string; button: string; conditions: string;
  hours: number; validityDays: number; startDate: string; endDate: string;
  /** Formations concernées (slugs du catalogue). */
  trainings: string[];
  /** Étendue des heures dans les espaces à postes ; à décider par la direction avant l'activation. */
  scope: OfferScope | "";
  /** Inscriptions financées par le CPF comprises : à n'autoriser qu'après vérification des règles applicables. */
  cpf: boolean;
}
export const defaultOffer: OfferSettings = {
  enabled: false, popup: true, banner: true,
  eyebrow: "Offre exclusive 2027", title: "Votre formation, votre espace, votre avenir.", button: "Je profite de l’offre", conditions: "",
  hours: 20, validityDays: 30, startDate: "", endDate: "", trainings: [], scope: "", cpf: false,
};
export const offerPoints = ["Espaces professionnels équipés", "Accueil de vos premières clientes", "Aucun bail commercial"];

/** Ce que reçoit le visiteur : uniquement une offre active, complète et dans ses dates. */
export interface PublicOffer extends Pick<OfferSettings, "popup" | "banner" | "eyebrow" | "title" | "button" | "hours" | "validityDays" | "startDate" | "endDate"> {
  trainings: { slug: string; title: string }[]; conditions: string[];
}

export function readOffer(value?: string | null): OfferSettings {
  try {
    const data = JSON.parse(value || "{}");
    return data && typeof data === "object" && !Array.isArray(data) ? { ...defaultOffer, ...data } : defaultOffer;
  } catch { return defaultOffer; }
}
/** Décisions manquantes avant de pouvoir afficher l'offre. */
export function offerGaps(o: OfferSettings) {
  return [
    !o.trainings.length && "les formations concernées", !(o.startDate && o.endDate) && "les dates de l’offre",
    !o.scope && "l’étendue des heures (un poste ou la salle entière)", !(o.hours > 0) && "le nombre d’heures", !(o.validityDays > 0) && "la durée de validité",
  ].filter((v): v is string => !!v);
}
export const offerLive = (o: OfferSettings, today: string) => o.enabled && !offerGaps(o).length && o.startDate <= today && today <= o.endDate;

const day = (v: string) => v.split("-").reverse().join("/");
export const offerSentence = (o: Pick<OfferSettings, "hours">) => `Pour toute inscription à une formation éligible, bénéficiez de ${o.hours} heure${o.hours > 1 ? "s" : ""} de coworking offerte${o.hours > 1 ? "s" : ""} pour commencer votre activité professionnelle.`;
export function publicOffer(o: OfferSettings, today: string, catalogue: { slug: string; title: string }[]): PublicOffer | null {
  if (!offerLive(o, today)) return null;
  const trainings = catalogue.filter(t => o.trainings.includes(t.slug)).map(({ slug, title }) => ({ slug, title }));
  if (!trainings.length) return null;
  const { popup, banner, eyebrow, title, button, hours, validityDays, startDate, endDate } = o;
  return { popup, banner, eyebrow, title, button, hours, validityDays, startDate, endDate, trainings, conditions: [
    `Offre valable pour une inscription du ${day(startDate)} au ${day(endDate)}, aux formations indiquées.`,
    `Heures à utiliser dans les ${validityDays} jours qui suivent la fin de la formation, sur réservation et selon les disponibilités.`,
    o.scope === "poste" ? "Dans les espaces Élégance et Signature, les heures offertes donnent accès à un poste." : "Les heures offertes donnent accès à la salle entière.",
    ...(o.cpf ? [] : ["Les inscriptions financées par le CPF ne sont pas concernées."]),
    ...o.conditions.split("\n").map(l => l.trim()).filter(Boolean),
  ] };
}
