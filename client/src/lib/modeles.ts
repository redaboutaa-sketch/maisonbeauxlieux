import { parisLocal } from "@shared/agenda";
export const modelDay = (iso: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
export const modelTime = (iso: string) => parisLocal(iso).slice(11, 16).replace(":", " h ");
