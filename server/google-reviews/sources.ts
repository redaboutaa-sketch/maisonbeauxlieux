// Accès aux API officielles de Google. Aucun avis n'est écrit en base ni dans les journaux.
import { readFile } from "node:fs/promises";
import { DEFAULT_PLACE_ID, isGoogleLink, type GoogleReview, type GoogleReviewsData, type ReviewLinks, type ReviewSource } from "@shared/google-reviews";

export class GoogleError extends Error { constructor(public kind: "quota" | "denied" | "network" | "invalid" | "cap", message: string) { super(message); } }
export type Fetched = { data: GoogleReviewsData; links: Partial<ReviewLinks> };
type Http = typeof fetch;
let http: Http = (...args) => fetch(...args);
/** Recette uniquement : simule Google sans réseau. */
export function useTestHttp(fake: Http) { if (process.env.NODE_ENV !== "test") throw new Error("Réservé aux tests."); http = fake; }

export const placesConfigured = () => Boolean(process.env.GOOGLE_PLACES_API_KEY);
export const businessConfigured = () => Boolean(process.env.GOOGLE_BUSINESS_CREDENTIALS_FILE && /^accounts\/\d+\/locations\/\d+$/.test(process.env.GOOGLE_BUSINESS_LOCATION ?? ""));
/** Exemples de mise en page : refusés sur toute base autre que celles de démonstration et de test, donc jamais en production. */
export function demoAllowed() {
  let name = "";
  try { name = new URL(process.env.DATABASE_URL ?? "").pathname.slice(1); } catch { /* base absente */ }
  return process.env.GOOGLE_REVIEWS_SOURCE === "demo" && ["mbl_demo", "mbl_test", "maison_support_fixture"].includes(name);
}
/** Business Profile (tous les avis, gratuit) passe avant Places (5 avis au plus, appels comptés). */
export function activeSource(): ReviewSource | null {
  const wanted = process.env.GOOGLE_REVIEWS_SOURCE;
  if (demoAllowed()) return "demo";
  if (businessConfigured() && wanted !== "places") return "business";
  if (placesConfigured() && wanted !== "business") return "places";
  return null;
}

async function json(url: string, init: RequestInit) {
  let res: Response;
  try { res = await http(url, { ...init, redirect: "error", signal: AbortSignal.timeout(8_000) }); }
  catch { throw new GoogleError("network", "Google n’a pas répondu."); }
  if (res.status === 429) throw new GoogleError("quota", "Quota Google atteint.");
  if (res.status === 401 || res.status === 403) throw new GoogleError("denied", "Google a refusé l’accès : clé, autorisation ou facturation à vérifier.");
  if (!res.ok) throw new GoogleError(res.status >= 500 ? "network" : "invalid", `Réponse inattendue de Google (${res.status}).`);
  try { return await res.json() as any; } catch { throw new GoogleError("invalid", "Réponse illisible de Google."); }
}
const text = (v: unknown) => typeof v === "string" ? v : "";
const google = (v: unknown) => isGoogleLink(text(v)) ? text(v) : null;
const photoUrl = (v: unknown) => /^https:\/\/lh\d\.googleusercontent\.com\//.test(text(v)) ? text(v) : null;
const note = (v: unknown) => typeof v === "number" && v >= 1 && v <= 5 ? v : null;
const total = (v: unknown) => Number.isInteger(v) && Number(v) >= 0 ? Number(v) : 0;

const mask = "id,rating,userRatingCount,reviews,googleMapsUri,googleMapsLinks";
export async function fetchPlaces(placeId = DEFAULT_PLACE_ID): Promise<Fetched> {
  const body = await json(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=fr&regionCode=FR`, { headers: { "X-Goog-Api-Key": process.env.GOOGLE_PLACES_API_KEY ?? "", "X-Goog-FieldMask": mask } });
  const reviews = (Array.isArray(body.reviews) ? body.reviews : []).flatMap((r: any): GoogleReview[] => {
    const rating = note(r?.rating), author = text(r?.authorAttribution?.displayName);
    if (!rating || !author || !r.publishTime) return [];
    const visit = r.visitDate?.year && r.visitDate?.month ? `${r.visitDate.year}-${String(r.visitDate.month).padStart(2, "0")}` : null;
    // Texte d'origine, jamais la traduction automatique.
    return [{ id: text(r.name), author, authorUrl: google(r.authorAttribution.uri), photo: photoUrl(r.authorAttribution.photoUri), rating, publishedAt: text(r.publishTime), visit,
      text: text(r.originalText?.text) || text(r.text?.text), url: google(r.googleMapsUri), reportUrl: google(r.flagContentUri) }];
  });
  const links = body.googleMapsLinks ?? {}, picked: Partial<ReviewLinks> = {};
  if (google(body.googleMapsUri)) picked.profile = body.googleMapsUri;
  if (google(links.reviewsUri)) picked.all = links.reviewsUri;
  if (google(links.writeAReviewUri)) picked.write = links.writeAReviewUri;
  return { data: { rating: note(body.rating), count: total(body.userRatingCount), reviews, order: "relevance" }, links: picked };
}

/** Google ajoute parfois sa traduction au texte : on ne garde que l'original. */
export function originalComment(value: string) {
  const original = value.indexOf("(Original)");
  if (original >= 0) return value.slice(original + 10).trim();
  const translated = value.indexOf("(Translated by Google)");
  return (translated > 0 ? value.slice(0, translated) : value).trim();
}
const stars: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
let token: { value: string; until: number } | null = null;
async function businessToken() {
  if (token && token.until > Date.now()) return token.value;
  let key: { client_id: string; client_secret: string; refresh_token: string };
  try { key = JSON.parse(await readFile(process.env.GOOGLE_BUSINESS_CREDENTIALS_FILE!, "utf8")); } catch { throw new GoogleError("denied", "Fichier d’autorisation Google illisible."); }
  const body = await json("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", client_id: key.client_id, client_secret: key.client_secret, refresh_token: key.refresh_token }) });
  token = { value: text(body.access_token), until: Date.now() + (Number(body.expires_in ?? 3600) - 120) * 1000 };
  return token.value;
}
/** Une page suffit : les 50 avis les plus récents ; la moyenne et le total viennent de Google pour la fiche entière. */
export async function fetchBusiness(): Promise<Fetched> {
  const body = await json(`https://mybusiness.googleapis.com/v4/${process.env.GOOGLE_BUSINESS_LOCATION}/reviews?pageSize=50&orderBy=${encodeURIComponent("updateTime desc")}`, { headers: { Authorization: `Bearer ${await businessToken()}` } });
  const reviews = (Array.isArray(body.reviews) ? body.reviews : []).flatMap((r: any): GoogleReview[] => {
    const rating = stars[r?.starRating], anonymous = Boolean(r?.reviewer?.isAnonymous);
    if (!rating || !r.createTime) return [];
    return [{ id: text(r.reviewId), author: anonymous ? "Utilisateur de Google" : text(r.reviewer?.displayName) || "Utilisateur de Google", authorUrl: null, photo: anonymous ? null : photoUrl(r.reviewer?.profilePhotoUrl),
      rating, publishedAt: text(r.createTime), visit: null, text: originalComment(text(r.comment)), url: null, reportUrl: null }];
  });
  return { data: { rating: note(body.averageRating), count: total(body.totalReviewCount), reviews: reviews.slice(0, 12), order: "recent" }, links: {} };
}

/** Exemples de mise en page : noms et textes disent clairement qu'ils sont factices. */
export function demoReviews(): Fetched {
  const sample = (n: number, rating: number, body: string, visit: string | null): GoogleReview => ({ id: `exemple-${n}`, author: `Auteur d’exemple ${n}`, authorUrl: null, photo: null, rating, publishedAt: `2026-12-0${n}T10:00:00Z`, visit, text: body, url: null, reportUrl: null });
  const filler = "Texte d’exemple pour vérifier la mise en page. Le véritable commentaire de Google s’affichera ici, mot pour mot.";
  return { links: {}, data: { rating: 4.4, count: 5, order: "relevance", reviews: [
    sample(1, 5, filler, "2026-11"),
    sample(2, 4, `${filler} ${"Cette phrase d’exemple se répète pour montrer un commentaire long. ".repeat(7)}`, "2026-10"),
    sample(3, 5, "", "2026-11"), sample(4, 3, "Exemple d’avis court.", null), sample(5, 5, filler, "2026-09") ] } };
}
