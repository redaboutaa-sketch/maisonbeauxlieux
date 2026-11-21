import { z } from "zod";
import { agendaId, dateKey } from "./agenda";

export const indicatorScope = z.object({
  start: dateKey, end: dateKey,
  training: z.coerce.number().pipe(agendaId).optional(),
  space: z.coerce.number().pipe(agendaId).optional(),
}).strict();
export type IndicatorScope = z.infer<typeof indicatorScope>;
export const indicatorKinds = { question: "Contacts (généraux ou liés à une fiche)", training: "Inscriptions à une session",
  interest: "Demandes de prochaines dates", rental: "Demandes de location" } as const;
export type IndicatorKind = keyof typeof indicatorKinds;
export type IndicatorGroup = { kind: IndicatorKind; count: number };
export type IndicatorResult = {
  scope: IndicatorScope;
  created: IndicatorGroup[];
  statuses: (IndicatorGroup & { status: string })[];
  transitions: (IndicatorGroup & { status: string })[];
  cohort: (IndicatorGroup & { confirmed: number })[];
  funding: { funding: string; count: number }[];
  replies: { answered: number; averageMinutes: number | null };
  upcomingSeats: number;
  webConfigured: boolean;
};
export type IndicatorOptions = { trainings: { id: number; title: string }[]; spaces: { id: number; name: string }[] };
