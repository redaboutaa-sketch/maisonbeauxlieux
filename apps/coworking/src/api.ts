// Client de l'API commune. Web : même origine (cookie de session de l'hôte). Natif (Capacitor) : origine HTTPS configurée au build
// (VITE_API_ORIGIN) ; CapacitorHttp effectue les requêtes nativement (cookie de session dans le stockage natif, jamais dans le bundle).
import type { AgendaQuote, DossierDetail, Slot } from "@shared/agenda";
import type { AppReservation, SpaceAvailability } from "@shared/coworking";

declare global { interface Window { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: Record<string, any> } } }
export const native = typeof window !== "undefined" && Boolean(window.Capacitor?.isNativePlatform?.());
export const origin = native ? (import.meta.env.VITE_API_ORIGIN as string | undefined) ?? "https://app.maisonbeauxlieux.com" : "";
export const asset = (src: string | null | undefined) => !src ? "" : /^(https?:|data:)/.test(src) ? src : `${origin}${src}`;

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export const offline = () => typeof navigator !== "undefined" && navigator.onLine === false;

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  if (offline()) throw new ApiError(0, "Vous êtes hors connexion. Les disponibilités et les demandes nécessitent une connexion.");
  let res: Response;
  // Délai maximal : une requête bloquée (réseau instable) devient une erreur explicite, jamais un chargement sans fin.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    res = await fetch(`${origin}${path}`, {
      method, credentials: "include", cache: "no-store", signal: controller.signal,
      headers: { Accept: "application/json", ...(method !== "GET" ? { "Content-Type": "application/json", "X-Site-Request": "1" } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, method === "GET" ? "Connexion impossible. Vérifiez votre réseau puis réessayez."
      : "Connexion interrompue. Votre demande a peut-être été reçue : réessayez, elle ne sera pas envoyée deux fois.");
  } finally { clearTimeout(timer); }
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* réponse non JSON */ }
  if (!res.ok) throw new ApiError(res.status, data?.message ?? (res.status >= 500 ? "Service momentanément indisponible." : "La demande n’a pas pu aboutir."));
  return data as T;
}

export type Format = { formula: "hour" | "half_day" | "full_day"; label: string; min: number; max: number; step: number | null; price: string | null;
  /** Régime servi par le serveur : « HT » pour le tarif horaire seulement si la direction l'a confirmé ; priceTtc = équivalent TTC. */
  taxes?: "HT" | "TTC"; priceTtc?: string | null };
export type Space = {
  id: number; slug: string; name: string; description: string; surface: number; equipment: string[]; uses: string[]; image: string; imageAlt: string;
  formats: Format[]; forfaits: { hours: number; price: string }[]; rulesComplete: boolean; startStep: number | null; appointmentDays: number[];
  openings: { day: number; start: string; end: string }[]; margins: { before: number | null; after: number | null }; leadMinutes: number | null; capacity: number | null;
  /** Postes individuels (tarif horaire « par poste ») ; booking : réservation de plusieurs postes ouverte. */
  seats?: { perSeat: true; count: number | null; booking: boolean } | null;
};
export type Me = { id: number; firstName: string; lastName: string; email: string; hasPhone: boolean } | null;
export type Forfait = {
  id: number; type: string; hours: number; space: string | null; spaceId: number | null; active: boolean; totalMinutes: number; usedMinutes: number;
  remainingMinutes: number; availableMinutes: number; state?: string; createdAt?: string;
  payment?: { reference: string; paidAt: string | null; amountCents: number; refund: string; refundedCents: number } | null;
  validity: { status: "unknown"; note: string } | { status: "valid" | "expired"; purchasedOn: string; expiresOn: string; validUntil: string; daysLeft: number };
  uses: { threadId: string; minutes: number; startsAt: string; status: string; space: string | null }[];
};
export type ReservationDetail = DossierDetail & { space?: { id: number; slug: string; name: string; image: string; active: boolean }; proposal?: Slot | null; updatedAt: string };
export type { AgendaQuote, AppReservation, SpaceAvailability };

export const endpoints = {
  me: () => api<{ user: Me }>("/api/coworking/me"),
  catalog: () => api<Space[]>("/api/coworking/catalog"),
  availability: (q: { date: string; formula: string; minutes?: number; space?: number }) =>
    api<{ results: SpaceAvailability[]; checkedAt: string }>(`/api/coworking/availability?${new URLSearchParams(Object.entries(q).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]))}`),
  quote: (body: { spaceId: number; slot: { start: string; end: string }; formula: string; guests: number; seats?: number }) => api<AgendaQuote>("/api/agenda/rental/quote", "POST", body),
  reservations: () => api<{ rows: AppReservation[] }>("/api/coworking/reservations"),
  reservation: (id: string) => api<ReservationDetail>(`/api/coworking/reservations/${id}`),
  favorites: () => api<{ ids: number[] }>("/api/coworking/favorites"),
  forfaits: () => api<{ rows: Forfait[] }>("/api/coworking/forfaits"),
};
