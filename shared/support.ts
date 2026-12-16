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

export const contactRequest = z.object({
  key: z.string().uuid(),
  name: z.string().trim().min(2, "Indiquez votre nom.").max(120),
  email: z.string().trim().max(254).email("Adresse e-mail invalide.").transform(v => v.toLowerCase()),
  phone: z.string().trim().max(35).regex(/^[+\d().\s-]*$/, "Numéro de téléphone invalide.").optional(),
  category: z.enum(categoryKeys, { required_error: "Choisissez une catégorie.", invalid_type_error: "Choisissez une catégorie." }),
  subject: z.string().trim().max(160).optional(),
  message: z.string().trim().min(10, "Saisissez au moins 10 caractères.").max(4000, "4000 caractères maximum."),
  website: z.string().max(0).optional(), // honeypot
  training: z.string().regex(/^[a-z0-9-]{1,100}$/).optional(),
  space: z.string().regex(/^[a-z0-9-]{1,100}$/).optional(),
}).refine(v => !(v.training && v.space), { message: "Contexte de demande ambigu." });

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
