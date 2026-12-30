import type { Training } from "./schema";

type TrainingPricing = Pick<Training, "price"> & Partial<Pick<Training, "priceOptions" | "kitIncluded">>;

export function trainingPriceOptions(training: TrainingPricing) {
  return training.priceOptions?.length
    ? training.priceOptions
    : [{ label: "Fonds propres", price: training.price }];
}

export const NO_DURATION = "À définir";
/** Informations manquantes avant de publier une formation préparée en brouillon. */
export function trainingGaps(t: Pick<Training, "description" | "duration" | "audience" | "program" | "price">) {
  return [t.description.trim().length < 40 && "la description", (!t.duration.trim() || t.duration === NO_DURATION) && "la durée", !t.audience.trim() && "le public et les prérequis",
    !t.program?.length && "le programme", !(Number(t.price) > 0) && "le tarif"].filter((v): v is string => !!v);
}

export function trainingPriceLabel(training: TrainingPricing) {
  return trainingPriceOptions(training)
    .map(option => `${Number(option.price).toLocaleString("fr-FR")} €`)
    .join(" / ");
}
