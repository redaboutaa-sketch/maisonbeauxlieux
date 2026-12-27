import { z } from "zod";

export const categories = {
  formation: "Formation",
  financement: "Financement",
  location: "Location d’espace",
  visite: "Visite",
  projet: "Projet d’installation",
  autre: "Autre",
} as const;
export const categoryKeys = ["formation", "financement", "location", "visite", "projet", "autre"] as const;
export const statuses = {
  new: "Nouveau",
  active: "En cours",
  waiting: "En attente du client",
  resolved: "Résolu",
  archived: "Archivé",
} as const;
export const statusKeys = ["new", "active", "waiting", "resolved", "archived"] as const;
export const requestKinds = ["question", "training_application", "training_date_interest", "space_request"] as const;
export type RequestKind = typeof requestKinds[number];
export type SupportCategory = keyof typeof categories;
export type SupportStatus = keyof typeof statuses;
export type SupportContext = {
  trainingId?: number;
  spaceId?: number;
  sessionId?: number;
  label?: string;
};


export const replyRequest = z.object({
  key: z.string().uuid(),
  message: z.string().trim().min(1, "Écrivez un message.").max(4000, "4000 caractères maximum."),
});
export const referenceSchema = z.string().trim().toUpperCase().regex(/^MB-[A-F0-9]{16}$/, "Référence invalide.");
export const claimRequest = z.object({
  reference: referenceSchema,
  code: z.string().trim().regex(/^[A-Za-z0-9_-]{43}$/, "Code invalide."),
});

export function questionHref(context?: { training?: string; space?: string; category?: SupportCategory }) {
  const params = new URLSearchParams();
  if (context?.training) params.set("formation", context.training);
  if (context?.space) params.set("espace", context.space);
  if (context?.category) params.set("categorie", context.category);
  return `/contact${params.size ? `?${params}` : ""}#message`;
}
