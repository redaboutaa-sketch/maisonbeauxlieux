import type { Training } from "@shared/schema";
import { trainingPriceLabel } from "@shared/training-pricing";

export function TrainingPrice({ training }: { training: Training }) {
  return (
    <span className="inline-flex flex-col gap-1" data-testid={`training-pricing-${training.slug}`}>
      <span>{trainingPriceLabel(training)}</span>
      {!!training.priceOptions?.length && <span className="text-xs font-normal text-muted-foreground">Deux forfaits possibles</span>}
      {training.kitIncluded && <span className="text-xs font-medium text-primary">Kit de démarrage offert</span>}
    </span>
  );
}
