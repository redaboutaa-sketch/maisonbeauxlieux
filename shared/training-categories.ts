// Catégories des formations (refonte du 16/12/2026). Aucune classification n'existait en base : rattachement par slug,
// à valider par la direction (DECISIONS-DIRECTION.md). Une formation non rattachée apparaît dans « Autres formations ».
export const trainingCategories = {
  regard: "Beauté du regard",
  onglerie: "Onglerie",
  maquillage: "Maquillage permanent",
  visage: "Soins du visage",
  corps: "Soins du corps",
  capillaire: "Beauté capillaire",
  "bien-etre": "Bien-être",
  perfectionnement: "Perfectionnement professionnel",
} as const;
export type TrainingCategory = keyof typeof trainingCategories;

const bySlug: Record<string, TrainingCategory> = {
  "extensions-de-cils": "regard",
  "rehaussement-cils-browlift": "regard",
  "maquillage-permanent": "maquillage",
  "pose-gel-capsules": "onglerie",
  "hydra-face-peeling-nano": "visage",
  "blanchiment-dentaire": "visage",
  "maderotherapie-visage-corps": "corps",
  "pack-signature-corps": "corps",
  "lissage-bresilien-botox-capillaire": "capillaire",
  "head-spa": "capillaire",
  "drainage-lymphatique": "bien-etre",
  "lash-lift-coreen": "regard",
  "epilation-au-fil": "regard",
  "restructuration-sourcils-henne": "regard",
  "nail-art": "onglerie",
  "perfectionnement-maquillage-permanent": "perfectionnement",
};
export const trainingCategory = (slug: string): TrainingCategory | null => bySlug[slug] ?? null;
/** Formations complémentaires : même univers d'abord, puis univers voisins. */
const near: Record<TrainingCategory, TrainingCategory[]> = {
  regard: ["maquillage", "visage"], onglerie: ["regard"], maquillage: ["perfectionnement", "regard"], visage: ["regard", "corps"],
  corps: ["bien-etre", "visage"], capillaire: ["bien-etre"], "bien-etre": ["corps", "capillaire"], perfectionnement: ["maquillage", "regard"],
};
export function relatedTrainings<T extends { slug: string }>(slug: string, catalogue: T[], max = 3): T[] {
  const own = trainingCategory(slug);
  if (!own) return [];
  return [own, ...near[own]].flatMap(c => catalogue.filter(t => t.slug !== slug && trainingCategory(t.slug) === c)).slice(0, max);
}
export const isTrainingCategory = (value: string | null): value is TrainingCategory => value != null && Object.prototype.hasOwnProperty.call(trainingCategories, value);
