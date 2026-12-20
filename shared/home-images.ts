// Les trois photos de l'accueil, gérées dans Administration › Contenu du site › Images › Page d'accueil.
// Référence propre à chaque emplacement : site_content (section « images », clé ci-dessous) = /media/site/<id>.<ext>.
// Sans image personnalisée, l'accueil garde son repli : la photo réelle d'un espace (choisie par homeDefaultPhotos).
import type { Space } from "./schema";

export const HOME_IMAGES = [
  { key: "hero-main", label: "Accueil — Photo principale", where: "Grande photo à droite du titre « Formez-vous. Lancez-vous. Développez votre activité. »", aspect: "5 / 4" },
  { key: "home-path-training", label: "Accueil — Carte Je souhaite me former", where: "Photo de la carte qui mène aux formations.", aspect: "2.2 / 1" },
  { key: "home-path-space", label: "Accueil — Carte Je souhaite louer un espace", where: "Photo de la carte qui mène aux espaces coworking.", aspect: "2.2 / 1" },
] as const;
export type HomeImageKey = (typeof HOME_IMAGES)[number]["key"];
export const HOME_IMAGE_KEYS: readonly string[] = HOME_IMAGES.map(i => i.key);
export const isHomeImageKey = (key: string): key is HomeImageKey => HOME_IMAGE_KEYS.includes(key);
/** Section du contenu du site qui porte le texte alternatif de chaque emplacement (même clé). */
export const HOME_IMAGE_ALT_SECTION = "images-alt";

const SITE_MEDIA = /^\/media\/site\/[0-9a-f-]{36}\.(?:jpg|png|webp)$/;
/** Seules les références envoyées par l'administration (fichier vérifié par le serveur) sont affichées ; une ancienne
 *  valeur base64 éventuellement présente sous la même clé est ignorée. */
export const isSiteMedia = (value: string | undefined | null): value is string => !!value && SITE_MEDIA.test(value);

/** Repli de chaque emplacement : photos réelles des espaces actifs (logique de l'accueil depuis la refonte du 16/12/2026). */
export function homeDefaultPhotos(spaces: Space[]) {
  const photo = (s?: Space) => s?.imageUrl || null;
  const rooms = [...spaces].filter(s => s.isActive).sort((a, b) => Number(a.hourlyPrice ?? 0) - Number(b.hourlyPrice ?? 0) || a.surface - b.surface);
  const largest = [...rooms].sort((a, b) => b.surface - a.surface)[0];
  const cabin = rooms.find(s => s.id !== largest?.id && photo(s)) ?? largest;
  const training = rooms.find(s => s.id !== largest?.id && s.id !== cabin?.id && photo(s) && s.usageTypes.some(u => /formation/i.test(u)))
    ?? rooms.find(s => s.id !== largest?.id && s.id !== cabin?.id && photo(s)) ?? largest;
  return { rooms, "hero-main": largest, "home-path-training": training, "home-path-space": cabin } as const;
}
