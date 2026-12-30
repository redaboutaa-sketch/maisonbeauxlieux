// Suivi commercial : provenance déclarée, relances et heures offertes. Sans bibliothèque de validation (chargé par les formulaires publics).
export const sources = {
  google: "Recherche Google", assistant: "Assistant IA (ChatGPT…)", instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", recommandation: "Recommandation",
  organisme: "France Travail ou financeur", passage: "En passant devant", client: "Déjà client·e ou stagiaire", autre: "Autre",
} as const;
export type Source = keyof typeof sources;
export const sourceKeys = Object.keys(sources) as [Source, ...Source[]];

export const actionKinds = { call: "Appel", email: "E-mail", sms: "SMS", visit: "Rendez-vous ou visite", note: "Note interne" } as const;
export type ActionKind = keyof typeof actionKinds;
export const actionKeys = Object.keys(actionKinds) as [ActionKind, ...ActionKind[]];
export const outcomes = { open: "En cours", won: "Devenu client", lost: "Sans suite" } as const;
export type Outcome = keyof typeof outcomes;

/** Sans date de relance choisie, un prospect resté sans nouvelle est à relancer après ce délai. */
export const FOLLOW_UP_DAYS = 3;
export const prospectStates = { reply: "À répondre", due: "À relancer", planned: "Relance prévue", recent: "Contacté récemment" } as const;
export type ProspectState = keyof typeof prospectStates;
/** Le dernier message du prospect prime ; une relance datée par l'équipe prime ensuite sur le délai habituel. */
export function prospectState(p: { lastClientAt: Date; lastTeamAt: Date | null; nextOn: string | null }, today: string, now = new Date()): ProspectState {
  if (!p.lastTeamAt || p.lastClientAt > p.lastTeamAt) return "reply";
  if (p.nextOn) return p.nextOn <= today ? "due" : "planned";
  return now.getTime() - p.lastTeamAt.getTime() >= FOLLOW_UP_DAYS * 86_400_000 ? "due" : "recent";
}
/** Dernier jour d'utilisation des heures offertes : fin de la formation (jour de Paris) + durée de validité. */
export const hoursUntil = (lastDay: string, validityDays: number) => new Date(Date.parse(`${lastDay}T12:00:00Z`) + validityDays * 86_400_000).toISOString().slice(0, 10);
