// Parcours ongulaire en trois niveaux : réglages de l'administration et version publique.
// Sans bibliothèque de validation : ce fichier est chargé par les pages publiques.
export const PARCOURS_KEY = { section: "parcours", key: "onglerie" } as const;
export const PARCOURS_PATH = "/formation-prothesiste-ongulaire-lille";

export interface ParcoursLevel {
  name: string; summary: string;
  /** Formation du catalogue liée : sa durée et son prix font alors foi. Vide : durée et prix saisis ici. */
  training: string;
  duration: string; price: string; skills: string[]; kit: string; prerequisites: string;
}
export interface ParcoursSettings { published: boolean; intro: string; note: string; levels: ParcoursLevel[] }

const level = (name: string): ParcoursLevel => ({ name, summary: "", training: "", duration: "", price: "", skills: [], kit: "", prerequisites: "" });
/** Niveau 3 : « Expertise », aucune certification correspondante n'étant établie. */
export const defaultParcours: ParcoursSettings = { published: false, intro: "", note: "", levels: [level("Initiation"), level("Professionnalisation"), level("Expertise")] };

export function readParcours(value?: string | null): ParcoursSettings {
  try {
    const data = JSON.parse(value || "{}");
    if (!data || typeof data !== "object" || !Array.isArray(data.levels) || data.levels.length !== 3) return defaultParcours;
    return { ...defaultParcours, ...data, levels: data.levels.map((l: Partial<ParcoursLevel>, i: number) => ({ ...defaultParcours.levels[i], ...l })) };
  } catch { return defaultParcours; }
}

type CatalogueItem = { id: number; slug: string; title: string; duration: string; price: string; priceOptions?: { label: string; price: string }[] };
export interface PublicLevel extends Omit<ParcoursLevel, "training" | "price"> { training: { id: number; slug: string; title: string } | null; prices: string[] }
export interface PublicParcours { intro: string; note: string; levels: PublicLevel[] }

function resolve(l: ParcoursLevel, catalogue: CatalogueItem[]): PublicLevel {
  const { training: slug, price, ...rest } = l, t = catalogue.find(x => x.slug === slug);
  return { ...rest, duration: t ? (t.duration === "À définir" ? "" : t.duration) : l.duration,
    prices: (t ? t.priceOptions?.length ? t.priceOptions.map(o => o.price) : [t.price] : [price]).filter(p => Number(p) > 0),
    training: t ? { id: t.id, slug: t.slug, title: t.title } : null };
}
/** Informations manquantes avant de pouvoir afficher le comparatif. */
export function parcoursGaps(p: ParcoursSettings, catalogue: CatalogueItem[]) {
  return p.levels.flatMap((l, i) => {
    const r = resolve(l, catalogue);
    const missing = [!l.name && "nom", l.training && !r.training && "formation publiée", !r.duration && "durée", !r.prices.length && "tarif", !l.skills.length && "compétences", !l.kit && "kit", !l.prerequisites && "prérequis"].filter(Boolean);
    return missing.length ? [`niveau ${i + 1} (${missing.join(", ")})`] : [];
  });
}
export const publicParcours = (p: ParcoursSettings, catalogue: CatalogueItem[]): PublicParcours | null =>
  p.published && !parcoursGaps(p, catalogue).length ? { intro: p.intro, note: p.note, levels: p.levels.map(l => resolve(l, catalogue)) } : null;
