// « Devenir modèle » : prestations réalisées par les stagiaires sous la supervision des formatrices.
// Sans bibliothèque de validation : ce fichier est chargé par les pages publiques.
import type { TrainingCategory } from "./training-categories";

export const MODELES_KEY = { section: "modeles", key: "reglages" } as const;
export const MODELES_PATH = "/devenir-modele";
export const RENDEZVOUS_PATH = "/rendez-vous-modele";
/** Conservation des réponses au questionnaire après le rendez-vous. */
export const ANSWERS_DAYS = 30;

export interface ModelSettings { published: boolean; intro: string; practical: string; reminderHours: number; lastMinuteHours: number }
export const defaultModelSettings: ModelSettings = { published: false, intro: "", practical: "", reminderHours: 48, lastMinuteHours: 72 };
export function readModelSettings(value?: string | null): ModelSettings {
  try {
    const data = JSON.parse(value || "{}");
    return data && typeof data === "object" ? { ...defaultModelSettings, ...data } : defaultModelSettings;
  } catch { return defaultModelSettings; }
}

/** Question fermée ; « check » : un « oui » demande l'avis de la formatrice avant confirmation. */
export interface ModelQuestion { id: string; label: string; check: boolean }
export const bookingStates = {
  review: "À vérifier", confirmed: "Confirmé", offered: "Place proposée", waitlist: "Liste d’attente",
  cancelled: "Annulé", attended: "Venu·e", absent: "Absent·e",
} as const;
export type BookingState = keyof typeof bookingStates;
/** États qui occupent une place. */
export const holdingStates: BookingState[] = ["review", "confirmed", "offered", "attended", "absent"];
export const activeStates: BookingState[] = ["review", "confirmed", "offered", "waitlist"];

export interface PublicModelSlot {
  id: string; startAt: string; endAt: string; title: string; technique: TrainingCategory; description: string; conditions: string;
  duration: number; price: string; lastMinutePrice: string | null; places: number; questions: ModelQuestion[]; training: { slug: string; title: string } | null;
}
export interface PublicModeles { intro: string; practical: string; slots: PublicModelSlot[] }
export interface ModelAppointment {
  status: BookingState; firstName: string; title: string; startAt: string; endAt: string; location: string; price: string; practical: string; conditions: string;
  offeredUntil: string | null; position: number | null; past: boolean; reason: string | null;
}

/** Délai laissé pour accepter une place libérée : 24 h, moins si le rendez-vous est proche (1 h au minimum). */
export const offerDelay = (startAt: Date, now: Date) => Math.max(3600_000, Math.min(24 * 3600_000, (startAt.getTime() - now.getTime()) / 3));
/** Tarif de dernière minute : seulement s'il est inférieur au tarif modèle et dans le délai choisi. */
export const lastMinute = (slot: { startAt: Date; lastMinutePrice: string | null }, price: string, hours: number, now = new Date()) =>
  slot.lastMinutePrice != null && Number(slot.lastMinutePrice) < Number(price) && slot.startAt.getTime() - now.getTime() <= hours * 3600_000 ? slot.lastMinutePrice : null;

const common = ["Êtes-vous enceinte ou allaitez-vous ?", "Avez-vous une allergie connue (cosmétiques, colles, latex, parfums…) ?", "Suivez-vous un traitement ou avez-vous un problème de peau dont la formatrice doit tenir compte ?"];
const byTechnique: Partial<Record<TrainingCategory, string[]>> = {
  regard: ["Avez-vous les yeux sensibles, une infection ou une irritation en ce moment ?", "Portez-vous des lentilles ?", "Avez-vous eu une opération des yeux récemment ?"],
  onglerie: ["Avez-vous une mycose, une blessure ou un ongle abîmé ?", "Portez-vous actuellement une pose (gel, résine, semi-permanent) ?"],
  maquillage: ["Avez-vous déjà un maquillage permanent sur la zone ?", "Prenez-vous un traitement anticoagulant ?", "Êtes-vous diabétique ?", "Avez-vous tendance à faire des cicatrices épaisses (chéloïdes) ?"],
  visage: ["Avez-vous reçu un peeling, un laser ou une injection récemment ?", "Avez-vous un bouton de fièvre ou une lésion sur le visage ?", "Utilisez-vous des produits à base de rétinol ou d’acides ?"],
  corps: ["Avez-vous des problèmes de circulation (phlébite, varices importantes) ?", "Avez-vous été opéré·e récemment ?"],
  capillaire: ["Avez-vous une irritation ou une plaie du cuir chevelu ?", "Avez-vous coloré, décoloré ou lissé vos cheveux récemment ?"],
  "bien-etre": ["Avez-vous des problèmes de circulation, cardiaques ou rénaux ?", "Avez-vous été opéré·e récemment ?"],
};
/** Point de départ proposé dans l'administration : à relire et valider par la formatrice avant d'ouvrir la prestation. */
export const suggestedQuestions = (technique: TrainingCategory) => [...common, ...(byTechnique[technique] ?? byTechnique.maquillage!)];
