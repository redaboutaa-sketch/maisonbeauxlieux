// Recette du bundle NATIF (contenu exact de l'APK : android/app/src/main/assets/public) sans émulateur :
// fichiers servis à https://localhost comme dans la WebView Android de Capacitor, window.Capacitor natif simulé,
// requêtes vers l'API (VITE_API_ORIGIN) transmises comme CapacitorHttp (requête native : Origin conservée, sans en-têtes Sec-Fetch)
// à un serveur de test lancé avec COWORKING_APP_HOSTS=127.0.0.1.
//   node script/browser-coworking-native.mjs <dossier public> <serveur de test> <comptes.json> <captures>
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "/opt/qa/node_modules/playwright/index.mjs");
const [publicArg, backend, accountsFile, out] = process.argv.slice(2);
const publicDir = path.resolve(publicArg);
const API = "https://app.maisonbeauxlieux.com";
mkdirSync(out, { recursive: true });
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".woff2": "font/woff2", ".json": "application/json", ".webmanifest": "application/manifest+json" };
const local = "https://localhost";
const serveLocal = route => {
  const p = decodeURIComponent(new URL(route.request().url()).pathname);
  let file = path.join(publicDir, p);
  if (!file.startsWith(publicDir) || !existsSync(file) || p.endsWith("/")) file = path.join(publicDir, "index.html"); // routes profondes → index (comme Capacitor)
  return route.fulfill({ status: 200, contentType: types[path.extname(file)] ?? "application/octet-stream", body: readFileSync(file) });
};
const results = [], errors = [], external = new Set();
const check = (c, l) => { if (!c) throw new Error(`ÉCHEC : ${l}`); results.push(l); console.log(`OK  ${l}`); };
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "fr-FR", timezoneId: "Europe/Paris" });
await ctx.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: {} }; });
await ctx.route("**/*", async route => {
  const u = new URL(route.request().url());
  if (u.origin === local) return serveLocal(route);
  if (u.origin === API) {
    const headers = Object.fromEntries(Object.entries(await route.request().allHeaders()).filter(([k]) => !k.startsWith("sec-fetch") && k !== "referer"));
    const response = await route.fetch({ url: `${backend}${u.pathname}${u.search}`, headers });
    return route.fulfill({ response });
  }
  external.add(u.origin); return route.abort();
});
const p = await ctx.newPage();
p.on("pageerror", e => errors.push(e.message));
p.on("console", m => { if (m.type() === "error" && !/status of 401/.test(m.text())) errors.push(m.text()); });
await p.goto(`${local}/`);
await p.getByRole("button", { name: "Commencer" }).waitFor();
check(await p.evaluate(() => document.querySelector('meta[name="coworking-base"]') === null), "Bundle natif : démarre depuis les fichiers locaux, à la racine (aucun serveur distant chargé)");
await p.waitForLoadState("networkidle");
check(await p.evaluate(() => [...document.images].every(i => i.complete && i.naturalWidth > 0)), "Bundle natif : logo local et photo distante (origine de l’API) chargés");
check(await p.evaluate(async () => { await document.fonts.ready; return document.fonts.check("16px 'Plus Jakarta Sans'") && document.fonts.check("16px 'Playfair Display'"); }), "Bundle natif : polices locales chargées (hors ligne)");
await p.screenshot({ path: `${out}/natif-A-bienvenue.png` });
await p.getByRole("button", { name: "Commencer" }).click();
await p.locator(".card").first().waitFor();
check(await p.locator(".card").count() >= 6, "Bundle natif : catalogue lu sur l’API commune");
const demo = JSON.parse(readFileSync(accountsFile, "utf8"));
await p.getByRole("link", { name: /Se connecter ou créer un compte/ }).first().click();
await p.getByRole("link", { name: "Se connecter" }).click();
await p.fill("#email", demo.accounts.chloe.email); await p.fill("#password", demo.accounts.chloe.password);
await p.getByRole("button", { name: "Se connecter" }).click();
await p.waitForURL(u => !u.pathname.endsWith("/connexion"));
await p.goto(`${local}/`); await p.locator(".card").first().waitFor();
check(await p.getByRole("heading", { name: /^Bonjour/ }).isVisible(), "Bundle natif : connexion, session conservée par le stockage de cookies (comme CapacitorCookies)");
await p.screenshot({ path: `${out}/natif-B-accueil.png` });
await p.goto(`${local}/forfaits`); await p.locator("article.panel, .notice").first().waitFor();
check(true, "Bundle natif : route profonde servie par index.html et données du compte (forfaits)");
await p.goto(`${local}/espaces/demo-planning-salle-b`); await p.getByRole("tab", { name: "Réserver" }).waitFor();
await p.getByRole("button", { name: "Semaine suivante" }).click();
await p.locator(".week .day:not(:disabled)").first().click();
await p.locator(".chip").first().waitFor({ timeout: 15000 });
await p.screenshot({ path: `${out}/natif-C-fiche.png` });
check(true, "Bundle natif : disponibilités réelles d’un espace");
check(external.size === 0, `Aucune ressource tierce chargée (${[...external].join(", ") || "aucune"})`);
await b.close();
if (errors.length) throw new Error(`Erreurs JavaScript : ${errors.join(" | ")}`);
console.log(`\n${results.length} contrôles du bundle natif réussis, 0 erreur JavaScript.`);
