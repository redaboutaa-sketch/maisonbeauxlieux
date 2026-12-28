// Simulateur de location : comparaison des formules publiées (grille servie par /api/tarifs). Aucun prix ni règle propre au simulateur.
import { z } from "zod";
import { durationFits } from "./agenda";
import { durationText, type PublicTarifs } from "./tarif";
import { fromCents, toCents, vatFromHt } from "./vat";

export const simulationInput = z.object({
  espace: z.coerce.number().int().positive().max(2147483647),
  /** Durée d'une venue, en minutes, installation et remise en ordre comprises. */
  duree: z.coerce.number().int().min(30).max(720),
  /** Nombre de venues prévues. */
  venues: z.coerce.number().int().min(1).max(60).default(1),
}).strict();
export type SimulationInput = z.output<typeof simulationInput>;
export type SimulationOption = {
  key: string; formula: "hour" | "half_day" | "full_day" | "pack"; label: string; detail: string;
  /** HT et TVA : seulement quand la grille publie un prix HT ; les autres formules sont publiées TTC, sans décomposition supposée. */
  ht: string | null; vat: string | null; ttc: string; vatRateBp: number | null;
  /** Coût TTC d'une heure utile (total ÷ heures prévues). */
  hourly: string; packHours: number | null; unusedHours: number;
};
export type Simulation = {
  spaceId: number; slug: string; name: string; minutes: number; visits: number; totalHours: number;
  options: SimulationOption[]; best: string | null; saving: string | null;
  /** Postes individuels : l'heure couvre un poste, les autres formules la salle entière. Prix non comparables, aucune recommandation. */
  perSeat: boolean;
};

export function simulate(tarifs: PublicTarifs, input: SimulationInput): Simulation | null {
  const space = tarifs.spaces.find(s => s.id === input.espace);
  if (!space) return null;
  const { duree: minutes, venues: visits } = input;
  const total = minutes * visits, perSeat = Boolean(space.seats);
  const hourly = (cents: number) => fromCents(Math.round(cents * 60 / total));
  const each = visits > 1 ? `${visits} venues de ${durationText(minutes)}` : durationText(minutes);
  const options: SimulationOption[] = [];
  for (const f of space.formats) {
    if (f.price == null) continue;
    if (f.formula === "hour") {
      if (!durationFits({ min: f.min, max: f.max, step: f.step ?? undefined }, minutes)) continue;
      const units = toCents(f.price) * minutes;
      if (units % 60) continue; // montant non entier au centime : tarif confirmé par l'équipe, comme pour le devis
      const base = units / 60;
      const rate = f.taxes === "HT" ? tarifs.tax.vatRateBp : null;
      const tax = rate != null ? vatFromHt(base, rate) : null;
      const ttc = (tax?.ttcCents ?? base) * visits;
      options.push({ key: "hour", formula: "hour", label: perSeat ? "À l’heure, par poste" : "À l’heure", detail: each, ht: tax && fromCents(tax.htCents * visits), vat: tax && fromCents(tax.vatCents * visits), vatRateBp: rate, ttc: fromCents(ttc), hourly: hourly(ttc), packHours: null, unusedHours: 0 });
    } else if (minutes <= f.max) {
      const ttc = toCents(f.price) * visits, name = f.formula === "half_day" ? "Demi-journée" : "Journée";
      options.push({ key: f.formula, formula: f.formula, label: perSeat ? `${name}, salle entière` : name, detail: `${visits > 1 ? `${visits} × ` : ""}${durationText(f.max)} sur place au maximum`, ht: null, vat: null, vatRateBp: null, ttc: fromCents(ttc), hourly: hourly(ttc), packHours: null, unusedHours: (f.max - minutes) * visits / 60 });
    }
  }
  const pack = [...space.packs].sort((a, b) => a.hours - b.hours).find(p => p.hours * 60 >= total);
  if (pack) {
    const ttc = toCents(pack.price);
    options.push({ key: `pack-${pack.hours}`, formula: "pack", label: `Pack ${pack.hours} h${perSeat ? ", salle entière" : ""}`, detail: `${pack.hours} h prépayées dans cet espace`, ht: null, vat: null, vatRateBp: null, ttc: fromCents(ttc), hourly: hourly(ttc), packHours: pack.hours, unusedHours: pack.hours - total / 60 });
  }
  options.sort((a, b) => toCents(a.ttc) - toCents(b.ttc));
  const best = !perSeat && options.length ? options[0] : null;
  const dearest = options.length > 1 ? options[options.length - 1] : null;
  const reference = options.find(o => o.formula === "hour") ?? dearest;
  const saving = best && reference && reference.key !== best.key ? toCents(reference.ttc) - toCents(best.ttc) : 0;
  return { spaceId: space.id, slug: space.slug, name: space.name, minutes, visits, totalHours: total / 60, options, best: best?.key ?? null, saving: saving > 0 ? fromCents(saving) : null, perSeat };
}
