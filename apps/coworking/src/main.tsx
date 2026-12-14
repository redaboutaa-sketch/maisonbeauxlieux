import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App } from "./app";
import { ApiError, native } from "./api";
import { basePath, SearchProvider } from "./lib";
import "./styles.css";

const client = new QueryClient({
  defaultOptions: {
    // Actualisation à la reprise (retour au premier plan, réseau retrouvé) : le planning affiché n'est jamais figé.
    queries: { networkMode: "always", retryOnMount: false, refetchOnWindowFocus: true, refetchOnReconnect: true, retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2 },
    mutations: { retry: false, networkMode: "always" },
  },
});
createRoot(document.getElementById("root")!).render(<StrictMode><QueryClientProvider client={client}><SearchProvider><App /></SearchProvider></QueryClientProvider></StrictMode>);

if (!native && "serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => { navigator.serviceWorker.register(`${basePath}/sw.js`, { scope: `${basePath}/` }).catch(() => undefined); });
}
// Natif (Capacitor) : bouton retour Android = historique de l'application ; reprise = actualisation des données.
const plugins = window.Capacitor?.Plugins;
plugins?.App?.addListener?.("backButton", ({ canGoBack }: { canGoBack: boolean }) => { if (canGoBack || window.history.length > 1) window.history.back(); else plugins.App.exitApp?.(); });
plugins?.App?.addListener?.("resume", () => client.invalidateQueries());
// Lien https ouvert dans l'application native (e-mail, site) : seule l'origine de l'application est acceptée, chemin interne uniquement.
// Schéma maisonbeauxlieux://chemin?… : retour depuis la page de paiement ouverte dans Safari / Chrome (même chemins internes).
plugins?.App?.addListener?.("appUrlOpen", ({ url }: { url: string }) => {
  try {
    const target = new URL(url);
    const internal = target.protocol === "maisonbeauxlieux:" ? `/${target.host}${target.pathname === "/" ? "" : target.pathname}`
      : target.origin === new URL(import.meta.env.VITE_API_ORIGIN ?? "https://app.maisonbeauxlieux.com").origin ? target.pathname : null;
    if (!internal || !/^\/(paiement|reservations|espaces|forfaits|compte)(\/|$)/.test(internal)) return;
    window.history.pushState(null, "", `${internal}${target.search}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
    client.invalidateQueries();
  } catch { /* lien invalide ignoré */ }
});
