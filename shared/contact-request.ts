// À part de support.ts : les pages publiques lisent les catégories sans charger la bibliothèque de validation.
import { z } from "zod";
import { categoryKeys } from "./support";
import { sourceKeys } from "./commercial";

export const contactRequest = z.object({
  key: z.string().uuid(),
  name: z.string().trim().min(2, "Indiquez votre nom.").max(120),
  email: z.string().trim().max(254).email("Adresse e-mail invalide.").transform(v => v.toLowerCase()),
  phone: z.string().trim().max(35).regex(/^[+\d().\s-]*$/, "Numéro de téléphone invalide.").optional(),
  category: z.enum(categoryKeys, { required_error: "Choisissez une catégorie.", invalid_type_error: "Choisissez une catégorie." }),
  subject: z.string().trim().max(160).optional(),
  message: z.string().trim().min(10, "Saisissez au moins 10 caractères.").max(4000, "4000 caractères maximum."),
  /** « Comment nous avez-vous connus ? » : réponse facultative. */
  source: z.enum(sourceKeys).or(z.literal("")).optional().transform(v => v || undefined),
  website: z.string().max(0).optional(), // honeypot
  training: z.string().regex(/^[a-z0-9-]{1,100}$/).optional(),
  space: z.string().regex(/^[a-z0-9-]{1,100}$/).optional(),
}).refine(v => !(v.training && v.space), { message: "Contexte de demande ambigu." });
