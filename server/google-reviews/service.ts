// Avis Google : réglages, compteur d'appels et mémoire courte.
// Places interdit toute conservation : un affichage = un appel, plafonné sous le seuil gratuit. Business Profile autorise 30 jours :
// les avis restent en mémoire (jamais en base), sont relus toutes les 6 heures et abandonnés après 7 jours sans réponse de Google.
import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, lt, sql } from "drizzle-orm";
import { googleSettings, googleUsage } from "@shared/schema";
import { DEFAULT_PLACE_ID, defaultSettings, placesPricing, reviewLinks, type GoogleReviewsConfig, type GoogleReviewsData, type GoogleReviewsSettings, type ReviewLinks } from "@shared/google-reviews";
import { db } from "../db";
import { activeSource, demoReviews, fetchBusiness, fetchPlaces, GoogleError, type Fetched } from "./sources";

const refreshAfter = 6 * 3600_000, dropAfter = 7 * 86400_000, retryAfter = 10 * 60_000;
let settingsCache: { row: { value: GoogleReviewsSettings; since: Date | null }; at: number } | null = null;
let memory: (Fetched & { at: number }) | null = null, attempted = 0, running: Promise<void> | null = null;
export function resetMemory() { memory = null; attempted = 0; settingsCache = null; }

export async function currentSettings(fresh = false) {
  if (!fresh && settingsCache && Date.now() - settingsCache.at < 60_000) return settingsCache.row;
  const [row] = await db.select().from(googleSettings).where(eq(googleSettings.id, 1));
  const value = { ...defaultSettings, ...row?.value, pages: { ...defaultSettings.pages, ...row?.value.pages } };
  settingsCache = { row: { value, since: row?.requestsSince ?? null }, at: Date.now() };
  return settingsCache.row;
}
export async function saveSettings(value: GoogleReviewsSettings, actor: number) {
  await db.transaction(async tx => {
    const [before] = await tx.select().from(googleSettings).where(eq(googleSettings.id, 1)).for("update");
    // Chaque activation repart de maintenant : aucune prestation passée n'est relancée.
    const requestsSince = value.requestsEnabled ? (before?.value.requestsEnabled && before.requestsSince) || new Date() : null;
    const set = { value, requestsSince, updatedBy: actor, updatedAt: new Date() };
    await tx.insert(googleSettings).values({ id: 1, ...set }).onConflictDoUpdate({ target: googleSettings.id, set });
  });
  resetMemory();
}

// Google remet ses compteurs à zéro à minuit, heure du Pacifique.
export const usageMonth = (at = new Date()) => new Intl.DateTimeFormat("fr-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit" }).format(at).slice(0, 7);
/** Plafond mensuel : 900 par défaut, jamais plus que le volume gratuit. Aucun réglage ne permet de dépasser. */
export function monthlyCap() {
  const wanted = Number(process.env.GOOGLE_PLACES_MONTHLY_CAP ?? 900);
  return Number.isInteger(wanted) && wanted >= 0 ? Math.min(wanted, placesPricing.free) : 900;
}
async function spend() {
  const month = usageMonth(), cap = monthlyCap();
  const refused = new GoogleError("cap", "Plafond mensuel d’appels gratuits atteint : reprise le mois prochain.");
  if (cap < 1) throw refused;
  const [row] = await db.insert(googleUsage).values({ month, source: "places", calls: 1 })
    .onConflictDoUpdate({ target: [googleUsage.month, googleUsage.source], set: { calls: sql`${googleUsage.calls} + 1` }, setWhere: lt(googleUsage.calls, cap) }).returning();
  if (!row) throw refused;
}
async function note(source: "places" | "business", error: string | null) {
  const month = usageMonth(), set = error ? { lastError: error } : { lastError: null, lastSuccessAt: new Date() };
  await db.insert(googleUsage).values({ month, source, ...set }).onConflictDoUpdate({ target: [googleUsage.month, googleUsage.source], set });
}
export async function usage(source: "places" | "business") {
  const month = usageMonth();
  const [row] = await db.select().from(googleUsage).where(and(eq(googleUsage.month, month), eq(googleUsage.source, source)));
  const [last] = await db.select({ at: sql<string | null>`max(${googleUsage.lastSuccessAt})` }).from(googleUsage).where(eq(googleUsage.source, source));
  return { month, calls: row?.calls ?? 0, lastError: row?.lastError ?? null, lastSuccessAt: last?.at ? new Date(last.at).toISOString() : null };
}

async function live(): Promise<Fetched> {
  const { value } = await currentSettings();
  try {
    await spend();
    const result = await fetchPlaces(value.placeId || DEFAULT_PLACE_ID);
    await note("places", null);
    return result;
  } catch (error) {
    if (error instanceof GoogleError) await note("places", error.message);
    throw error;
  }
}
async function refreshBusiness() {
  running ??= (async () => {
    attempted = Date.now();
    try { memory = { ...await fetchBusiness(), at: Date.now() }; await note("business", null); }
    catch (error) { await note("business", error instanceof GoogleError ? error.message : "Erreur inattendue."); throw error; }
  })().finally(() => { running = null; });
  return running;
}
function remembered() {
  if (memory && Date.now() - memory.at > dropAfter) memory = null;
  return memory;
}

/** Avis à afficher maintenant, ou null : la page montre alors seulement les liens vers Google. */
export async function currentReviews(force = false): Promise<Fetched | null> {
  const source = activeSource();
  if (!source) return null;
  if (source === "demo") return demoReviews();
  if (source === "places") return live();
  const stale = !remembered() || Date.now() - memory!.at > refreshAfter;
  if (force || (stale && Date.now() - attempted > retryAfter)) {
    const work = refreshBusiness();
    if (force || !memory) await work; else work.catch(() => undefined);
  }
  return remembered();
}
/** Pour le rendu de la page : uniquement ce qui est déjà en mémoire, sans jamais attendre Google. */
export function reviewsInMemory(): GoogleReviewsData | null {
  const source = activeSource();
  if (source === "demo") return signPhotos(demoReviews().data);
  if (source !== "business") return null;
  const now = remembered();
  if ((!now || Date.now() - now.at > refreshAfter) && Date.now() - attempted > retryAfter) refreshBusiness().catch(() => undefined);
  return now && signPhotos(now.data);
}
export async function publicConfig(): Promise<GoogleReviewsConfig> {
  const { value } = await currentSettings();
  const links: ReviewLinks = reviewLinks(value);
  return { source: activeSource(), links, pages: value.pages };
}

// Photos des auteurs : relayées par le site (sans copie) pour ne pas transmettre l'adresse IP des visiteurs à Google.
const sign = (url: string) => createHmac("sha256", process.env.SESSION_SECRET ?? "").update(`avis-google-photo:${url}`).digest("base64url").slice(0, 32);
export const signPhotos = (data: GoogleReviewsData): GoogleReviewsData => ({ ...data, reviews: data.reviews.map(r => ({ ...r, photo: r.photo && process.env.SESSION_SECRET ? `/api/avis-google/photo?u=${encodeURIComponent(r.photo)}&s=${sign(r.photo)}` : null })) });
export function validPhoto(url: string, signature: string) {
  const expected = Buffer.from(sign(url)), given = Buffer.from(signature);
  return Boolean(process.env.SESSION_SECRET) && /^https:\/\/lh\d\.googleusercontent\.com\//.test(url) && expected.length === given.length && timingSafeEqual(expected, given);
}
