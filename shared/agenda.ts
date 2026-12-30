import { z } from "zod";
import type { TaxBreakdown } from "./vat";
import { sourceKeys } from "./commercial";

export const trainingStates = { received: "Reçue", review: "En étude", incomplete: "Informations à compléter", waitlist: "Liste d’attente", confirmed: "Confirmée", refused: "Refusée", cancelled: "Annulée", completed: "Terminée" } as const;
export const rentalStates = { received: "Reçue", review: "En étude", proposed: "Créneau proposé", payment: "Acceptée, paiement attendu", confirmed: "Confirmée", refused: "Refusée", cancelled: "Annulée", completed: "Terminée" } as const;
export const fundingModes = { personal: "Fonds propres", employer: "Employeur", opco: "OPCO", fafcea: "FAFCEA", aif: "France Travail / AIF", cpf: "CPF à étudier", other: "Autre", help: "Besoin d’accompagnement" } as const;
export const fundingStates = { pending: "À étudier", review: "En étude", documents: "Informations à compléter", accepted: "Accord reçu", declined: "Refusé", not_needed: "Sans prise en charge" } as const;
export const situations = { professional: "Professionnel·le", employee: "Salarié·e", transition: "En reconversion", jobseeker: "En recherche d’emploi", beginner: "En début d’activité", other: "Autre" } as const;
export const formulas = { hour: "À l’heure", half_day: "Demi-journée", full_day: "Journée" } as const;
export const sessionStates = { draft: "Brouillon", published: "Publiée", cancelled: "Annulée", completed: "Terminée" } as const;
export function keys<T extends Record<string, string>>(source: T) { return Object.keys(source) as [keyof T & string, ...(keyof T & string)[]]; }
export const agendaId = z.number().int().positive().max(2147483647);
export const dateKey = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/);
export const monthKey = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);
export const calendarFilterKeys = ["mois", "formation", "disponibilite", "vue"] as const;
const local = z.string().regex(/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}$/);
const hhmm = z.string().regex(/^(0\d|1\d|2[0-3]):[0-5]\d$/);
const note = z.string().trim().max(1400).optional();
export const slotInput = z.object({ start: local, end: local }).strict();
export const minutes = z.number().int().min(0).max(10080);
export const money = z.string().regex(/^(0|[1-9]\d{0,7})(\.\d{1,2})?$/);
const variant = z.string().trim().min(1).max(180);
const person = z.object({
  key: z.string().uuid(),
  firstName: z.string().trim().min(2).max(80), lastName: z.string().trim().min(2).max(80),
  email: z.string().trim().max(254).email().transform(email => email.toLowerCase()),
  phone: z.string().trim().min(6).max(35).regex(/^[+\d().\s-]+$/),
  organisation: z.string().trim().max(140).optional(), message: note,
  source: z.enum(sourceKeys).or(z.literal("")).optional().transform(v => v || undefined),
  website: z.string().max(0).optional(),
});
export const trainingForm = person.extend({
  trainingId: agendaId, sessionId: z.string().uuid().nullable(), variant,
  situation: z.enum(keys(situations)), funding: z.enum(keys(fundingModes)), quote: z.string().length(64),
}).strict();
export const rentalForm = person.extend({
  spaceId: agendaId, slot: slotInput, formula: z.enum(keys(formulas)),
  offer: z.literal("lancement").optional(), use: z.string().trim().min(3).max(240),
  guests: z.number().int().min(1).max(200), needs: note, quote: z.string().length(64),
  /** Nombre de postes réservés à l'heure (espaces à postes individuels, réservation par poste ouverte). Absent : 1 poste. Sans effet pour les autres formules. */
  seats: z.number().int().min(1).max(20).optional(),
  /** Réglée avec un pack d'heures : les packs portent sur la salle entière (décision du 28/12/2026). */
  pack: z.boolean().optional(),
}).strict();
export const rentalQuoteInput = rentalForm.pick({ spaceId: true, slot: true, formula: true, offer: true, guests: true, seats: true, pack: true });
export const sessionInput = z.object({
  trainingId: agendaId, variant: variant.nullable(), spaceId: agendaId.nullable(),
  capacity: z.number().int().min(1).max(200), slots: z.array(slotInput).min(1).max(40),
  location: z.string().trim().min(3).max(220), trainer: z.string().trim().max(140).optional(),
  deadline: local.nullable(), status: z.enum(keys(sessionStates)),
  priceOverride: money.nullable(), overrideReason: z.string().trim().max(400).optional(),
  /** Ancien motif de dérogation de plage : accepté pour compatibilité, sans effet (aucune dérogation par motif). */
  scheduleReason: z.string().trim().max(400).optional(),
  /** Intervenant·e·s présent·e·s (formateur·rice, assistant·e·s) ; capacity = places apprenant. */
  staff: z.number().int().min(1).max(20).nullable().optional(),
}).strict();
/**
 * Règles d'un espace. Une valeur absente (null) reste « à compléter » : elle n'est jamais lue comme zéro ni comme
 * une autorisation (disponibilité « à confirmer », confirmation et proposition refusées tant qu’elles manquent).
 * appointmentDays : jours « sur rendez-vous » (D1 : dimanche) — jamais réservables automatiquement.
 */
export const scheduleInput = z.object({
  capacity: z.number().int().min(1).max(200).nullable(),
  before: minutes.nullable(), after: minutes.nullable(), lead: minutes.nullable(),
  openings: z.array(z.object({ day: z.number().int().min(0).max(6), start: hhmm, end: hhmm })).max(42)
    .refine(rows => rows.every(row => row.start < row.end), "Les plages sont bornées sur une journée."),
  appointmentDays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  /** Pas des heures de début (minutes, ex. 15 : 09:15, 09:30…). Absent : aucune contrainte. */
  startStep: z.number().int().min(1).max(60).optional(),
  /** Offre horaire publiée au catalogue. Absent ou faux : aucun prix horaire n'est calculé (tarif à valider ou forfait). */
  hourlyOffer: z.boolean().optional(),
  /**
   * Marges aux bornes d'ouverture. Absent ou vrai : préparation et nettoyage tiennent dans la plage (09:00–20:00 ⇒ client 09:15–19:45).
   * Faux (décision du 07/12/2026) : les horaires sont ceux du client ; les marges ne s'appliquent qu'entre deux occupations.
   */
  edgeMargins: z.boolean().optional(),
  /**
   * Formations (décision du 13/12/2026) : places apprenant maximum par session dans cette salle, intervenant·e·s non
   * compté·e·s. Absent : règle générale (capacité totale = apprenant·e·s + intervenant·e·s). Les locations restent à `capacity`.
   */
  trainingSeats: z.number().int().min(1).max(50).optional(),
  /**
   * Postes individuels d'un espace partagé (ex. onglerie, mission du 15/12/2026) : le tarif du catalogue est alors « par poste ».
   * count : nombre réel de postes (null tant qu'il n'est pas confirmé ; jamais déduit d'une photographie).
   * open : réservation par poste ouverte pour cet espace (plusieurs locations simultanées dans la limite de count) ; sans effet
   * tant que la décision de la direction « Réservation par poste » est désactivée. Fermé : une location privatise la salle.
   */
  seats: z.object({ unit: z.literal("poste"), count: z.number().int().min(1).max(20).nullable(), open: z.boolean() }).strict()
    .refine(v => !v.open || v.count != null, "Indiquez le nombre réel de postes avant d’ouvrir la réservation par poste.").optional(),
  rates: z.array(z.object({
    formula: z.enum(keys(formulas)), min: z.number().int().min(1).max(1440), max: z.number().int().min(1).max(1440),
    /** Pas de durée au-delà du minimum (ex. 30 : 60, 90, 120 min…). Absent : toute durée entre les bornes. */
    step: z.number().int().min(1).max(1440).optional(),
  }).refine(v => v.min <= v.max, "Bornes de durée invalides.")).max(3)
    .refine(rows => new Set(rows.map(row => row.formula)).size === rows.length, "Une règle au maximum par formule."),
  reason: z.string().trim().min(4).max(400),
}).strict();
export const trainingQuoteInput = trainingForm.pick({ trainingId: true, sessionId: true, variant: true });
export type Schedule = z.infer<typeof scheduleInput>;
export const agreementChannels = { phone: "Téléphone", email: "E-mail", onsite: "Sur place", other: "Autre" } as const;
/**
 * D1 · Jour « sur rendez-vous » : accord daté du client, canal, et plage explicitement convenue ce jour-là (heure de Paris).
 * La plage doit couvrir le créneau client et ses marges ; le reste de la journée reste fermé.
 */
export const appointmentInput = z.object({
  date: dateKey, channel: z.enum(keys(agreementChannels)), note: z.string().trim().min(4).max(300), start: hhmm, end: hhmm,
}).strict().refine(v => v.start < v.end, "La plage convenue doit finir après son début.");
export type Appointment = z.infer<typeof appointmentInput>;

/**
 * Proposition métier du 29/11/2026 pour les six espaces (capacité fixée par l'utilisateur, autres paramètres proposés).
 * Durées de location uniquement : les durées des formations ne sont pas concernées.
 */
export const proposedSpaceRules: Omit<Schedule, "reason"> = {
  capacity: 5, before: 15, after: 15, lead: 60, startStep: 15, hourlyOffer: false,
  openings: [1, 2, 3, 4, 5, 6].map(day => ({ day, start: "09:00", end: "20:00" })), appointmentDays: [0],
  rates: [{ formula: "hour", min: 60, max: 630, step: 30 }, { formula: "half_day", min: 240, max: 240 }, { formula: "full_day", min: 480, max: 480 }],
};
/** Texte public de capacité des six espaces (fiche espace, réservation, méta-description, FAQ structurée). */
/** Nom court d’un espace pour le planning : « Espace Essentiel - Pour les professionnels(les)… » → « Espace Essentiel ». Affichage seulement. */
export const shortSpaceName = (name: string) => name.split(/\s+-\s+/)[0].trim() || name;
/** Saisie rétroactive (suivi) : réservation déjà réalisée, enregistrée par la direction ou le responsable planning, sans e-mail au client. */
export const RETRO_DAYS = 30;
/** Décision du 28/12/2026 : participant·e·s maximum par formation, formateur·rice non compté·e (remplace 6). Le plafond appliqué reste `trainingSeats` de la salle. */
export const trainingGroupMax = 4;
export const spaceCapacityText = "5 personnes au total (professionnel·le et intervenant·e·s compris)";
/** Durée conforme à la règle de la formule (bornes et pas). */
export const durationFits = (rate: { min: number; max: number; step?: number }, elapsed: number) =>
  elapsed >= rate.min && elapsed <= rate.max && (!rate.step || (elapsed - rate.min) % rate.step === 0);
export const scheduleGapLabels = { openings: "plages d’ouverture", capacity: "capacité", margins: "marges de préparation et de nettoyage", lead: "délai minimum", rates: "durées autorisées des formules" } as const;
/** Paramètres encore à renseigner (aucun n'est remplacé par une valeur par défaut). */
export function scheduleGaps(policy: Schedule | null | undefined): (keyof typeof scheduleGapLabels)[] {
  if (!policy) return ["openings", "capacity", "margins", "lead", "rates"];
  return [
    !policy.openings.length && !policy.appointmentDays?.length && "openings",
    policy.capacity == null && "capacity",
    (policy.before == null || policy.after == null) && "margins",
    policy.lead == null && "lead",
    !policy.rates.length && "rates",
  ].filter(Boolean) as (keyof typeof scheduleGapLabels)[];
}
export const margins = (policy: Schedule | null | undefined) => ({ before: policy?.before ?? 0, after: policy?.after ?? 0 });
/** Marges comptées contre les horaires d'ouverture (aucune si edgeMargins est faux). Les marges entre occupations restent `margins`. */
export const edgeMargins = (policy: Schedule | null | undefined) => policy?.edgeMargins === false ? { before: 0, after: 0 } : margins(policy);
export type SlotInput = z.infer<typeof slotInput>;
export type Slot = { start: string; end: string };
export type PublicSession = {
  id: string; trainingId: number; title: string; slug: string; duration: string; location: string; trainer: string | null;
  slots: Slot[]; seats: number; availability: "open" | "waitlist" | "closed" | "cancelled"; variant: string | null; deadline: string | null;
  /** Tarif de la session (dérogation, variante imposée, sinon le plus bas des variantes du catalogue) ; priceFrom : plusieurs variantes possibles. */
  price?: string | null; priceFrom?: boolean; capacity?: number;
  /** Jours de la session (heure de Paris, sans horaire affiché) : premier, dernier, nombre de jours. */
  firstDay?: string; lastDay?: string; days?: number;
};
export type AgendaQuote = {
  fingerprint: string; price: string | null; currency: "EUR"; availability: string;
  title: string; duration: string; dateSlots: Slot[]; location?: string; variant?: string;
  /**
   * Tarif horaire HT (décision de la direction et taux confirmés) : décomposition calculée une seule fois par le serveur.
   * `price` reste toujours le montant TTC à régler (celui transmis à Stripe). Absent : montant TTC du catalogue, comme avant.
   */
  tax?: TaxBreakdown;
  /** Postes réservés (réservation par poste ouverte) : le montant couvre ce nombre de postes. */
  seats?: number;
  /** Espace à postes individuels, formule ou pack portant sur toute la salle. */
  wholeRoom?: boolean;
};
export type DossierEvent = { id: number; field: string; from: string | null; to: string | null; reason: string | null; at: string };
export type DossierDetail = {
  threadId: string; kind: "training" | "interest" | "rental"; reference: string; status: string;
  funding: string | null; fundingStatus: string | null; snapshot: Omit<AgendaQuote, "fingerprint">;
  proposalQuote: Omit<AgendaQuote, "fingerprint"> | null; current: Slot | null;
  session?: { slots: Slot[]; location: string; status: string }; events: DossierEvent[];
  form: Record<string, string | number | null>; validatedPrice: string | null;
  name?: string; email?: string; phone?: string;
};
export const paris = "Europe/Paris";
const formatter = new Intl.DateTimeFormat("sv-SE", {
  timeZone: paris, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
export const parisLocal = (instant: Date | string) => formatter.format(typeof instant === "string" ? new Date(instant) : instant).replace(" ", "T");
export const formatParis = (instant: string, style: "date" | "time" | "both" = "both") =>
  new Intl.DateTimeFormat("fr-FR", { timeZone: paris, ...(style !== "time" && { dateStyle: "medium" }), ...(style !== "date" && { timeStyle: "short" }) }).format(new Date(instant));
export function parseParis(local: string): Date {
  const utc = Date.parse(`${local}:00Z`);
  if (!Number.isFinite(utc)) throw new Error("Date ou heure invalide.");
  const matches = [1, 2].map(offset => new Date(utc - offset * 3600_000)).filter(d => parisLocal(d) === local);
  if (matches.length !== 1) throw new Error("Cette heure n’existe pas ou est ambiguë à cause du changement d’heure. Choisissez une autre heure.");
  return matches[0];
}
export const yyyyMm = () => parisLocal(new Date()).slice(0, 7);
export const priceEUR = (price: string | null) => price == null ? "Tarif à confirmer par l’équipe" : Number(price).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
export const calendarHref = (slug?: string) => `/calendrier${slug ? `?formation=${encodeURIComponent(slug)}` : ""}`;
export const enrollmentHref = (id?: number, session?: string) => `/inscription-formation${id ? `?formation=${id}${session ? `&session=${encodeURIComponent(session)}` : ""}` : ""}`;
export const rentalHref = (id?: number, offer = false) => `/reservation-espace${id || offer ? `?${new URLSearchParams({ ...(id ? { espace: String(id) } : {}), ...(offer ? { offre: "lancement" } : {}) })}` : ""}`;
