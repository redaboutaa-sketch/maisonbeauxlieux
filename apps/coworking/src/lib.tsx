import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { parisLocal } from "@shared/agenda";
import { api, endpoints, type Me } from "./api";

/** Base de l'application : « /app » en prévisualisation sur l'hôte du site, racine sur app.maisonbeauxlieux.com et en natif. */
export const basePath = (() => {
  if (typeof document === "undefined") return "";
  const meta = document.querySelector('meta[name="coworking-base"]')?.getAttribute("content");
  return meta ?? "";
})();

export const todayParis = () => parisLocal(new Date()).slice(0, 10);
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", ...opts });
export const dayShort = (day: string) => fmt({ weekday: "short" }).format(new Date(`${day}T12:00:00Z`)).replace(".", "");
export const dayNumber = (day: string) => Number(day.slice(8, 10));
export const monthYear = (day: string) => fmt({ month: "long", year: "numeric" }).format(new Date(`${day}T12:00:00Z`));
export const dayLong = (day: string) => fmt({ weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${day}T12:00:00Z`));
export const timeParis = (iso: string) => parisLocal(iso).slice(11, 16).replace(":", " h ").replace(/ h 00$/, " h");
export const dayOfIso = (iso: string) => parisLocal(iso).slice(0, 10);
export const hmToLabel = (hm: string) => hm.replace(":", " h ").replace(/ h 00$/, " h");
export const addMinutes = (hm: string, minutes: number) => {
  const t = Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3)) + minutes;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};
export const durationLabel = (minutes: number) => `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60}` : ""}`;
export const euro = (price: string | null | undefined) => price == null ? null
  : Number(price).toLocaleString("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: Number(price) % 1 ? 2 : 0 });
export const uuid = () => crypto.randomUUID?.() ?? "10000000-1000-4000-8000-100000000000".replace(/[018]/g, c =>
  (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16));

export const formulaOrder = ["half_day", "full_day", "hour"] as const;
export const formulaNames: Record<string, string> = { half_day: "Demi-journée", full_day: "Journée", hour: "À l’heure" };
export const unitNames: Record<string, string> = { half_day: "demi-journée", full_day: "journée", hour: "heure" };

// ——— Recherche : conservée pendant la navigation (fiche ↔ résultats) et la session de l'onglet ———
export type Search = { date: string | null; formula: "half_day" | "full_day" | "hour" | null; minutes: number | null; spaceId: number | null };
const SearchContext = createContext<{ search: Search; setSearch: (s: Partial<Search>) => void } | null>(null);
function stored<T>(key: string, fallback: T, store: Storage | null = typeof sessionStorage !== "undefined" ? sessionStorage : null): T {
  try { const raw = store?.getItem(key); return raw ? JSON.parse(raw) as T : fallback; } catch { return fallback; }
}
export function SearchProvider({ children }: { children: ReactNode }) {
  const [search, set] = useState<Search>(() => {
    const s = stored<Search>("mbl-search", { date: null, formula: null, minutes: null, spaceId: null });
    return s.date && s.date < todayParis() ? { ...s, date: null } : s;
  });
  const setSearch = useCallback((patch: Partial<Search>) => set(prev => {
    const next = { ...prev, ...patch };
    try { sessionStorage.setItem("mbl-search", JSON.stringify(next)); } catch { /* stockage indisponible */ }
    return next;
  }), []);
  return <SearchContext.Provider value={{ search, setSearch }}>{children}</SearchContext.Provider>;
}
export const useSearch = () => useContext(SearchContext)!;

// ——— Session ———
export function useMe() {
  return useQuery({ queryKey: ["me"], queryFn: endpoints.me, staleTime: 60_000, select: d => d.user as Me });
}
export function useLogout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api("/api/auth/logout", "POST", {}),
    onSettled: () => {
      client.clear();
      navigator.serviceWorker?.controller?.postMessage("logout");
      try { sessionStorage.removeItem("mbl-draft"); } catch { /* */ }
    },
  });
}

// ——— Favoris : compte (API) si connecté, sinon appareil (localStorage), comportement affiché dans l'interface ———
export function useFavorites() {
  const me = useMe();
  const client = useQueryClient();
  const logged = Boolean(me.data);
  const [local, setLocal] = useState<number[]>(() => stored<number[]>("mbl-favorites", [], typeof localStorage !== "undefined" ? localStorage : null));
  const remote = useQuery({ queryKey: ["favorites"], queryFn: endpoints.favorites, enabled: logged });
  useEffect(() => { try { localStorage.setItem("mbl-favorites", JSON.stringify(local)); } catch { /* */ } }, [local]);
  const ids = useMemo(() => logged ? remote.data?.ids ?? [] : local, [logged, remote.data, local]);
  const toggle = useMutation({
    mutationFn: async (id: number) => {
      if (!logged) { setLocal(l => l.includes(id) ? l.filter(x => x !== id) : [...l, id]); return; }
      await api(`/api/coworking/favorites/${id}`, ids.includes(id) ? "DELETE" : "PUT", {});
    },
    onMutate: id => { if (logged) client.setQueryData(["favorites"], { ids: ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id] }); },
    onSettled: () => { if (logged) client.invalidateQueries({ queryKey: ["favorites"] }); },
  });
  // Connexion : les favoris de l'appareil rejoignent le compte une seule fois.
  useEffect(() => {
    if (!logged || !local.length || !remote.isSuccess) return;
    const pending = local.filter(id => !remote.data.ids.includes(id));
    setLocal([]);
    Promise.all(pending.map(id => api(`/api/coworking/favorites/${id}`, "PUT", {}).catch(() => null))).then(() => client.invalidateQueries({ queryKey: ["favorites"] }));
  }, [logged, remote.isSuccess]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ids, logged, toggle: (id: number) => toggle.mutate(id) };
}

// ——— Brouillon de demande (récapitulatif) : clé d'idempotence conservée jusqu'à l'envoi réussi ———
export type Draft = { spaceId: number; date: string; start: string; minutes: number; formula: "half_day" | "full_day" | "hour"; key: string };
export const readDraft = () => stored<Draft | null>("mbl-draft", null);
export const saveDraft = (d: Draft | null) => { try { d ? sessionStorage.setItem("mbl-draft", JSON.stringify(d)) : sessionStorage.removeItem("mbl-draft"); } catch { /* */ } };

export function useOnline() {
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine !== false);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  return online;
}
