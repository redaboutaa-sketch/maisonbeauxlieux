import type { Training } from "./schema";

type TrainingPricing = Pick<Training, "price"> & Partial<Pick<Training, "priceOptions" | "kitIncluded">>;

export function trainingPriceOptions(training: TrainingPricing) {
  return training.priceOptions?.length
    ? training.priceOptions
    : [{ label: "Fonds propres", price: training.price }];
}

export function trainingPriceLabel(training: TrainingPricing) {
  return trainingPriceOptions(training)
    .map(option => `${Number(option.price).toLocaleString("fr-FR")} €`)
    .join(" / ");
}
