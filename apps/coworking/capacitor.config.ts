import type { CapacitorConfig } from "@capacitor/cli";

// Application native : bundle local (dist/coworking), jamais un simple server.url vers le site distant.
// API HTTPS commune : https://app.maisonbeauxlieux.com (VITE_API_ORIGIN au build). Identifiant à confirmer avant publication.
const config: CapacitorConfig = {
  appId: "com.maisonbeauxlieux.coworking",
  appName: "Maison Beauxlieux",
  webDir: "../../dist/coworking",
  android: { allowMixedContent: false, captureInput: false, webContentsDebuggingEnabled: false },
  ios: { contentInset: "never", limitsNavigationsToAppBoundDomains: false },
  plugins: {
    // Requêtes HTTP natives : pas de CORS ouvert côté serveur ; cookie de session httpOnly conservé dans le stockage natif.
    CapacitorHttp: { enabled: true },
    CapacitorCookies: { enabled: true },
    SplashScreen: { backgroundColor: "#FBF3EE" },
  },
};
export default config;
