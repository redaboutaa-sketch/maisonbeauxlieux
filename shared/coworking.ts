import { z } from "zod";
import { agendaId, dateKey, formulas, keys, slotInput } from "./agenda";

/** Application coworking (app.maisonbeauxlieux.com, PWA, Capacitor) · contrats de l'API /api/coworking. Version de contrat : */
export const COWORKING_API_VERSION = 1;

export const availabilityQuery = z.object({
  date: dateKey,
  formula: z.enum(keys(formulas)),
  /** Durée en minutes (formule « à l'heure » uniquement). */
  minutes: z.coerce.number().int().min(15).max(1440).optional(),
  space: z.coerce.number().pipe(agendaId).optional(),
}).strict();
export type AvailabilityQuery = z.infer<typeof availabilityQuery>;

export type SpaceAvailability = {
  spaceId: number;
  /** open : au moins un début possible · full : aucun créneau libre · appointment : jour sur rendez-vous · closed : fermé ce jour
   * · unsupported : formule non proposée · incomplete : règles de l'espace à compléter (disponibilité à confirmer par l'équipe). */
  status: "open" | "full" | "appointment" | "closed" | "unsupported" | "incomplete";
  /** Débuts possibles (heure de Paris, HH:MM) ; la fin = début + minutes. */
  starts: string[];
  minutes: number | null;
  /** Prix calculé par le serveur pour cette formule (null : tarif à confirmer par l'équipe). */
  price: string | null;
};

/** Demande de location déposée depuis l'application par un compte connecté (identité reprise du compte). */
export const appRequestInput = z.object({
  key: z.string().uuid(),
  spaceId: agendaId, slot: slotInput, formula: z.enum(keys(formulas)),
  guests: z.number().int().min(1).max(200),
  /** Postes réservés (espaces à postes individuels, réservation par poste ouverte). */
  seats: z.number().int().min(1).max(20).optional(),
  use: z.string().trim().min(3).max(240),
  needs: z.string().trim().max(1400).optional(),
  /** Téléphone : requis si le compte n'en a pas. */
  phone: z.string().trim().min(6).max(35).regex(/^[+\d().\s-]+$/).optional(),
  /** Souhait de régler avec un forfait : indication pour l'équipe, jamais un débit (le débit n'a lieu qu'à la confirmation). */
  /** true (ancien client) ou identifiant du pack choisi : solde, validité et espace vérifiés au dépôt, débit à la confirmation. */
  forfait: z.union([z.boolean(), z.number().int().positive()]).optional(),
  quote: z.string().length(64),
}).strict();
export type AppRequestInput = z.infer<typeof appRequestInput>;

export const deletionRequestInput = z.object({ key: z.string().uuid(), reason: z.string().trim().max(600).optional() }).strict();

export type AppReservation = {
  threadId: string; reference: string; status: string; spaceId: number | null; spaceName: string | null;
  formula: string | null; slot: { start: string; end: string } | null; price: string | null;
  proposal: { start: string; end: string } | null; createdAt: string; updatedAt: string; unread: number;
  /** Statut de paiement calculé par le serveur (même calcul que le site) ; null si sans objet. */
  payment?: ClientPayment | null;
};
export type ClientPayment = { key: string; label: string; dueCents: number; paidCents: number; remainingCents: number; refundedCents: number; paidAt: string | null; eligible: boolean };
