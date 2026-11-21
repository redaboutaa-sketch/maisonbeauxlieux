import { z } from "zod";

export const trainingStates = { received: "Reçue", review: "En étude", incomplete: "Informations à compléter", waitlist: "Liste d’attente", confirmed: "Confirmée", refused: "Refusée", cancelled: "Annulée", completed: "Terminée" } as const;
export const rentalStates = { received: "Reçue", review: "En étude", proposed: "Créneau proposé", confirmed: "Confirmée", refused: "Refusée", cancelled: "Annulée", completed: "Terminée" } as const;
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
}).strict();
export const rentalQuoteInput = rentalForm.pick({ spaceId: true, slot: true, formula: true, offer: true, guests: true });
export const sessionInput = z.object({
  trainingId: agendaId, variant: variant.nullable(), spaceId: agendaId.nullable(),
  capacity: z.number().int().min(1).max(200), slots: z.array(slotInput).min(1).max(40),
  location: z.string().trim().min(3).max(220), trainer: z.string().trim().max(140).optional(),
  deadline: local.nullable(), status: z.enum(keys(sessionStates)),
  priceOverride: money.nullable(), overrideReason: z.string().trim().max(400).optional(),
  scheduleReason: z.string().trim().max(400).optional(),
}).strict();
export const scheduleInput = z.object({
  capacity: z.number().int().min(1).max(200).nullable(),
  before: minutes, after: minutes, lead: minutes,
  openings: z.array(z.object({ day: z.number().int().min(0).max(6), start: hhmm, end: hhmm })).max(42)
    .refine(rows => rows.every(row => row.start < row.end), "Les plages sont bornées sur une journée."),
  rates: z.array(z.object({
    formula: z.enum(keys(formulas)), min: z.number().int().min(1).max(1440), max: z.number().int().min(1).max(1440),
  }).refine(v => v.min <= v.max, "Bornes de durée invalides.")).max(3)
    .refine(rows => new Set(rows.map(row => row.formula)).size === rows.length, "Une règle au maximum par formule."),
  reason: z.string().trim().min(4).max(400),
}).strict();
export const trainingQuoteInput = trainingForm.pick({ trainingId: true, sessionId: true, variant: true });
export type Schedule = z.infer<typeof scheduleInput>;
export type SlotInput = z.infer<typeof slotInput>;
export type Slot = { start: string; end: string };
export type PublicSession = {
  id: string; trainingId: number; title: string; slug: string; duration: string; location: string; trainer: string | null;
  slots: Slot[]; seats: number; availability: "open" | "waitlist" | "closed" | "cancelled"; variant: string | null; deadline: string | null;
};
export type AgendaQuote = {
  fingerprint: string; price: string | null; currency: "EUR"; availability: string;
  title: string; duration: string; dateSlots: Slot[]; location?: string; variant?: string;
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
