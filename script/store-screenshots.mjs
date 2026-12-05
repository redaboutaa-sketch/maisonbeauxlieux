// Captures d’écran pour les stores (Google Play 1080×1920, iPhone 6,9 po 1320×2868), sur un serveur de test à données fictives.
//   node script/store-screenshots.mjs <origine> <comptes.json> <dossier>
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "/opt/qa/node_modules/playwright/index.mjs");
import { readFileSync, mkdirSync } from "node:fs";
const [base, accountsFile, out] = process.argv.slice(2);
const acc = JSON.parse(readFileSync(accountsFile, "utf8")).accounts.ambre;
const parisDay = n => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date(Date.now() + n * 86_400_000));
let t = 3; while (new Date(`${parisDay(t)}T12:00:00Z`).getUTCDay() === 0) t++;
const b = await chromium.launch();
for (const [name, w, h] of [["google-play", 360, 640], ["iphone-6.9", 440, 956]]) {
  const dir = `${out}/${name}`; mkdirSync(dir, { recursive: true });
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: "fr-FR", timezoneId: "Europe/Paris" });
  const p = await ctx.newPage();
  const shot = async n => { await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(400); await p.screenshot({ path: `${dir}/${n}.png` }); };
  await p.goto(`${base}/app/`); await p.getByRole("button", { name: "Commencer" }).waitFor(); await p.waitForLoadState("networkidle"); await shot("1-bienvenue");
  await p.goto(`${base}/app/connexion?retour=/`); await p.fill("#email", acc.email); await p.fill("#password", acc.password);
  await p.getByRole("button", { name: "Se connecter" }).click(); await p.waitForURL(u => !u.pathname.endsWith("/connexion"));
  await p.evaluate(d => sessionStorage.setItem("mbl-search", JSON.stringify({ date: d, formula: "half_day", minutes: 240, spaceId: null })), parisDay(t));
  await p.goto(`${base}/app/`); await p.locator(".card").first().waitFor(); await p.waitForLoadState("networkidle"); await shot("2-accueil");
  await p.goto(`${base}/app/espaces/demo-planning-salle-b`); await p.locator(".chip").first().waitFor(); await p.waitForLoadState("networkidle"); await shot("3-fiche-espace");
  await p.locator(".chip").last().click(); await p.getByText(/Créneau choisi/).waitFor(); await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await shot("4-creneau");
  await p.goto(`${base}/app/recherche`); await p.locator(".card, .notice").first().waitFor(); await p.waitForLoadState("networkidle"); await shot("5-disponibilites");
  await p.goto(`${base}/app/reservations`); await p.locator(".item, .notice").first().waitFor(); await shot("6-reservations");
  await p.goto(`${base}/app/forfaits`); await p.locator("article.panel, .notice").first().waitFor(); await shot("7-forfaits");
  await ctx.close();
}
await b.close(); console.log("captures OK");
