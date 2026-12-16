// Catégories des formations (refonte du 16/12/2026). Aucune classification n'existait en base : rattachement par slug,
// à valider par la direction (DECISIONS-DIRECTION.md). Une formation non rattachée apparaît dans « Autres formations ».
export const trainingCategories = {
  regard: "Beauté du regard",
  onglerie: "Onglerie",
  visage: "Soins du visage",
  corps: "Soins du corps",
  capillaire: "Beauté capillaire",
  "bien-etre": "Bien-être",
} as const;
export type TrainingCategory = keyof typeof trainingCategories;

const bySlug: Record<string, TrainingCategory> = {
  "extensions-de-cils": "regard",
  "rehaussement-cils-browlift": "regard",
  "maquillage-permanent": "regard",
  "pose-gel-capsules": "onglerie",
  "hydra-face-peeling-nano": "visage",
  "blanchiment-dentaire": "visage",
  "maderotherapie-visage-corps": "corps",
  "pack-signature-corps": "corps",
  "lissage-bresilien-botox-capillaire": "capillaire",
  "head-spa": "capillaire",
  "drainage-lymphatique": "bien-etre",
};
export const trainingCategory = (slug: string): TrainingCategory | null => bySlug[slug] ?? null;
export const isTrainingCategory = (value: string | null): value is TrainingCategory => value != null && Object.prototype.hasOwnProperty.call(trainingCategories, value);
