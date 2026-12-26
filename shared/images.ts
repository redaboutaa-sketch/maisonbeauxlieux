import type { Space } from "./schema";

/** Visuels d'illustration de l'ancienne charte : conservés pour l'administration et les liens déjà indexés, plus affichés sur le site. */
const optimizedNames = new Set([
  "hero-main", "hero-spaces", "hero-formations", "section-accueil",
  "section-beauty-products", "section-cabin", "section-formation",
  "section-location", "section-studio",
]);
/** Photos réelles de Maison Beaux Lieux recadrées au format paysage (originaux : médiathèque). */
export const placeNames = ["accueil", "eclat", "essentiel", "equilibre", "prestige", "elegance", "signature"] as const;
export type PlaceName = typeof placeNames[number];
const placeWidths: Record<PlaceName, number> = { accueil: 656, eclat: 668, essentiel: 688, equilibre: 660, prestige: 676, elegance: 640, signature: 652 };
export const placeImage = (name: PlaceName) => `/images/lieu-${name}.webp`;
export const placeAlt = (name: PlaceName) => name === "accueil" ? "Accueil de Maison Beaux Lieux à Vendeville" : `Espace ${({ eclat: "Éclat", essentiel: "Essentiel", equilibre: "Équilibre", prestige: "Prestige", elegance: "Élégance", signature: "Signature" })[name]} de Maison Beaux Lieux à Vendeville`;
/** Largeurs servies pour les photos de l'administration (/media/…?w=…). */
export const mediaWidths = [420, 700, 1100, 1600] as const;

/** Lieu réel où la pratique est possible : photo d'une fiche formation tant qu'aucune photo de formation n'est fournie. */
const trainingPlaces: Record<string, PlaceName> = {
  "head-spa": "prestige", "extensions-de-cils": "equilibre", "pose-gel-capsules": "elegance", "rehaussement-cils-browlift": "equilibre",
  "maderotherapie-visage-corps": "essentiel", "drainage-lymphatique": "essentiel", "pack-signature-corps": "essentiel", "hydra-face-peeling-nano": "equilibre",
  "blanchiment-dentaire": "eclat", "maquillage-permanent": "eclat", "lissage-bresilien-botox-capillaire": "signature",
};
export const trainingPlace = (slug: string): PlaceName => trainingPlaces[slug] ?? "accueil";
export function trainingPhoto(training: { slug: string; title: string; imageUrl?: string | null }) {
  const place = trainingPlace(training.slug);
  return training.imageUrl ? { src: training.imageUrl, alt: `Formation ${training.title} chez Maison Beaux Lieux`, place: null } : { src: placeImage(place), alt: placeAlt(place), place };
}
export type RoomPhoto = Pick<Space, "imageUrl" | "slug">;

export function optimizedImageSource(src: string) {
  const match = /^\/images\/([^/]+)\.(?:png|webp)$/.exec(src);
  return match && optimizedNames.has(match[1]) ? `/images/${match[1]}.webp` : src;
}

export function responsiveImageSources(src: string) {
  if (/^\/media\/(?:espaces|site)\/[0-9a-f-]{36}\.(?:jpg|png|webp)$/.test(src)) return mediaWidths.map(w => `${src}?w=${w} ${w}w`).join(", ");
  const place = /^\/images\/lieu-([a-z]+)\.webp$/.exec(src)?.[1] as PlaceName | undefined;
  if (place && placeWidths[place]) return `/images/lieu-${place}-420.webp 420w, ${src} ${placeWidths[place]}w`;
  const optimized = optimizedImageSource(src);
  const match = /^\/images\/([^/]+)\.webp$/.exec(optimized);
  return match && optimizedNames.has(match[1])
    ? `/images/${match[1]}-640.webp 640w, ${optimized} 1408w`
    : undefined;
}
/** Dimensions d'affichage connues, pour réserver la place avant le chargement. */
export function imageSize(src: string): [number, number] | undefined {
  if (src.startsWith("/images/lieu-")) return [660, 495];
  if (src.startsWith("/media/")) return undefined;
  return responsiveImageSources(src) ? [1408, 768] : undefined;
}
