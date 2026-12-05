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
