import { z } from "zod";
import { landingPage } from "./landing-pages";

export const measureRoutes = {
  home: ["/", "Accueil"], trainings: ["/formations", "Formations"], training: ["/formations", "Fiche formation"],
  spaces: ["/espaces", "Espaces"], space: ["/espaces", "Fiche espace"], calendar: ["/calendrier", "Calendrier"],
  pricing: ["/tarifs", "Tarifs"], contact: ["/contact", "Contact"], about: ["/a-propos", "À propos"],
  career: ["/reconversion-esthetique-lille", "Reconversion"], nails: ["/formation-prothesiste-ongulaire-lille", "Parcours onglerie"],
  launch: ["/lancez-votre-activite-beaute", "Lancer son activité"], models: ["/devenir-modele", "Devenir modèle"],
  offer: ["/offre-lancement", "Offre de lancement"], reviews: ["/temoignages", "Témoignages"],
  landing: ["/coworking-beaute-lille", "Location par activité"], advice: ["/conseils", "Conseils"],
  enrollment: ["/inscription-formation", "Demande de formation"], rental: ["/reservation-espace", "Demande de location"],
} as const;
export type MeasureRoute = keyof typeof measureRoutes;
export function measureRoute(path: string): MeasureRoute | undefined {
  if (/^\/formations\/[a-z0-9-]+$/.test(path)) return "training";
  if (/^\/espaces\/[a-z0-9-]+$/.test(path)) return "space";
  if (landingPage(path)) return "landing";
  if (/^\/conseils\/[a-z0-9-]+$/.test(path)) return "advice";
  return (Object.keys(measureRoutes) as MeasureRoute[]).find(key => measureRoutes[key][0] === path);
}
export const measureNames = [
  "page_view", "view_formation", "view_espace", "view_calendar", "select_session",
  "start_training_application", "start_space_request", "submit_training_application", "submit_training_date_interest",
  "submit_space_request", "submit_contact", "send_first_message", "click_phone", "click_email", "click_directions", "click_whatsapp",
  "download_program", "request_financing", "use_simulator", "click_offer",
] as const;
export type MeasureName = typeof measureNames[number];
export const conversionReceipts = z.enum(["submit_training_application", "submit_training_date_interest", "submit_space_request", "submit_contact", "send_first_message"]);
export const conversionTicket = z.object({
  nonce: z.string().uuid(), until: z.number().int(), name: conversionReceipts,
  trainingId: z.number().int().positive().optional(), spaceId: z.number().int().positive().optional(), sessionId: z.string().uuid().optional(),
}).strict();
export const measureRequest = z.object({
  name: z.enum(measureNames),
  route: z.enum(Object.keys(measureRoutes) as [MeasureRoute, ...MeasureRoute[]]),
  session: z.number().int().min(1_700_000_000).max(4_500_000_000),
  trainingId: z.number().int().min(1).max(2147483647).optional(),
  spaceId: z.number().int().min(1).max(2147483647).optional(),
  sessionId: z.string().uuid().optional(),
  placement: z.enum(["form", "calendar", "next_sessions", "footer", "access", "contact", "simulator", "mobile_bar"]).optional(),
  ticket: z.string().max(640).regex(/^[A-Za-z0-9_-]+\.[a-f0-9]{64}$/).optional(),
}).strict();
export type MeasureFields = Pick<z.infer<typeof measureRequest>, "trainingId" | "spaceId" | "sessionId" | "placement">;
export type MeasureChoice = "unset" | "refused" | "accepted";
