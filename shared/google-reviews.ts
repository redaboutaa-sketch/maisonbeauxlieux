// Avis Google de l'établissement. Aucun avis n'est écrit ici ni enregistré en base : ils viennent de Google, ou l'écran n'en montre pas.
import { z } from "zod";

/** Fiche « Maison Beaux Lieux », 21B Rue de Faches, 59175 Vendeville. Identifiant relevé avec l'outil officiel Place ID Finder le 31/12/2026. */
export const DEFAULT_PLACE_ID = "ChIJ1-KcpvzVwkcRcYSyt3Dd81M";

export const reviewPages = { accueil: "Accueil", formations: "Page Formations", fiches: "Fiches formation", espaces: "Espaces", tarifs: "Tarifs", apropos: "À propos", pied: "Pied de page" } as const;
export type ReviewPage = keyof typeof reviewPages;
export type ReviewSource = "places" | "business" | "demo";

export type GoogleReview = {
  id: string; author: string; authorUrl: string | null; photo: string | null; rating: number;
  /** Date ISO de publication, telle que fournie par Google. */
  publishedAt: string;
  /** Mois de visite « AAAA-MM » : affichage obligatoire pour les lieux situés en France quand Google le fournit. */
  visit: string | null;
  text: string; url: string | null; reportUrl: string | null;
};
export type GoogleReviewsData = { rating: number | null; count: number; reviews: GoogleReview[]; order: "relevance" | "recent" };
export type ReviewLinks = { profile: string; all: string; write: string };
/** Servi avec chaque page : ne déclenche aucun appel à Google. */
export type GoogleReviewsConfig = { source: ReviewSource | null; links: ReviewLinks; pages: Record<ReviewPage, boolean> };
export type GoogleReviewsAnswer = { data: GoogleReviewsData | null; links?: Partial<ReviewLinks> };

const googleHost = /^https:\/\/(?:maps\.app\.goo\.gl|g\.page|share\.google|(?:www\.|maps\.|search\.)?google\.(?:com|fr))\//;
export const isGoogleLink = (value: string) => googleHost.test(value);
const link = z.string().trim().max(500).refine(v => !v || isGoogleLink(v), "Collez un lien Google (https://g.page/…, https://maps.app.goo.gl/… ou https://www.google.com/…).");
export const placeIdPattern = /^[A-Za-z0-9_-]{20,255}$/;

export const settingsInput = z.object({
  pages: z.object(Object.fromEntries(Object.keys(reviewPages).map(k => [k, z.boolean()])) as Record<ReviewPage, z.ZodBoolean>).strict(),
  placeId: z.string().trim().refine(v => !v || placeIdPattern.test(v), "Identifiant de lieu Google invalide."),
  writeUrl: link,
  requestsEnabled: z.boolean(),
  delayHours: z.number().int().min(1, "Délai : 1 heure au minimum.").max(720, "Délai : 30 jours au maximum."),
}).strict();
export type GoogleReviewsSettings = z.infer<typeof settingsInput>;
export const defaultSettings: GoogleReviewsSettings = {
  pages: { accueil: true, formations: true, fiches: true, espaces: true, tarifs: true, apropos: true, pied: true },
  placeId: "", writeUrl: "", requestsEnabled: false, delayHours: 24,
};

/** Adresses documentées par Google (Maps URLs et formulaire « writereview ») : aucune clé nécessaire. */
export function reviewLinks(settings: Pick<GoogleReviewsSettings, "placeId" | "writeUrl">): ReviewLinks {
  const id = settings.placeId || DEFAULT_PLACE_ID;
  const profile = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent("Maison Beaux Lieux Vendeville")}&query_place_id=${id}`;
  return {
    profile, all: profile,
    write: settings.writeUrl || `https://search.google.com/local/writereview?placeid=${id}`,
  };
}

export const requestStates = { queued: "Programmée", sending: "Envoi en cours", sent: "Envoyée", skipped: "Non envoyée", failed: "Échec", uncertain: "Envoi non confirmé" } as const;
export type RequestState = keyof typeof requestStates;
export const skipReasons: Record<string, string> = {
  state_changed: "prestation annulée ou corrigée", opted_out: "la personne ne souhaite pas recevoir ces demandes", recent: "demande déjà envoyée à cette personne depuis moins de 6 mois",
  other_invitation: "invitation à témoigner déjà envoyée par le site", erased: "coordonnées effacées", too_old: "prestation trop ancienne",
};
export const requestKinds = { training: "Formation", rental: "Location d’espace", model: "Prestation modèle" } as const;
export type RequestKind = keyof typeof requestKinds;
export type ReviewRequestRow = { id: string; kind: RequestKind; status: RequestState; reason: string | null; dueAt: string; sentAt: string | null; createdAt: string };

/** Tarif public Google « Place Details Enterprise + Atmosphere » relevé le 31/12/2026 : 1 000 appels gratuits par mois, puis 25 $ les 1 000. */
export const placesPricing = { free: 1000, perThousandUsd: 25 };
export const placesCost = (calls: number) => Math.max(0, calls - placesPricing.free) / 1000 * placesPricing.perThousandUsd;

export type GoogleReviewsDashboard = {
  settings: GoogleReviewsSettings; links: ReviewLinks; placeId: string; source: ReviewSource | null;
  configured: { places: boolean; business: boolean };
  state: "missing" | "ready" | "ok" | "error"; error: string | null; lastSuccessAt: string | null;
  data: { rating: number | null; count: number; displayed: number; withText: number } | null;
  usage: { month: string; calls: number; cap: number } | null;
  requests: { rows: ReviewRequestRow[]; hostEnabled: boolean; mailReady: boolean; otherInvitations: boolean };
};
export const mailPreview = { subject: "Comment s’est passée votre expérience chez Maison Beaux Lieux ?",
  body: (name: string) => [`Bonjour ${name},`, "Nous avons été ravis de vous accueillir chez Maison Beaux Lieux.", "Votre retour nous est précieux et nous permet d’améliorer continuellement votre expérience.",
    "Si vous disposez d’une minute, nous serions heureux de découvrir votre avis sur Google."], button: "Partager mon expérience",
  end: ["Merci pour votre confiance et à très bientôt.", "L’équipe Maison Beaux Lieux"] };
