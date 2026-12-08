import { useQuery } from "@tanstack/react-query";
import { durationText, type PublicTarifs, type TarifFormat } from "@shared/tarif";

/** Grille publique commune (site et application) : prix TTC calculés et servis par le serveur, jamais recopiés ici. */
export function useTarifs() {
  return useQuery<PublicTarifs>({ queryKey: ["/api/tarifs"], refetchOnWindowFocus: true });
}
export const euros = (value: string | number) => `${Number(value).toLocaleString("fr-FR", { minimumFractionDigits: Number(value) % 1 ? 2 : 0, maximumFractionDigits: 2 })} €`;
const order = { hour: 0, half_day: 1, full_day: 2 } as const;
/** Libellé d'une formule avec sa durée réelle (règles de l'espace) : « 1 heure », « Demi-journée · 4 h », « Journée · 7 h ». */
export function formatLabel(f: TarifFormat) {
  if (f.formula === "hour") return f.min === 60 ? "1 heure" : `À l’heure (dès ${durationText(f.min)})`;
  return `${f.formula === "half_day" ? "Demi-journée" : "Journée"} · ${durationText(f.min)}${f.min === f.max ? "" : ` à ${durationText(f.max)}`}`;
}
export const pricedFormats = (formats: TarifFormat[]) => formats.filter(f => f.price != null).sort((a, b) => order[a.formula] - order[b.formula]);
