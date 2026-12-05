// Recette navigateur des photos d'espaces : administration (envoi réel), puis site et application.
//   node script/browser-space-photos.mjs <origine> <comptes.json> <captures> <photo A> <photo B>
import { readFileSync, mkdirSync } from "node:fs";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "/opt/qa/node_modules/playwright/index.mjs");
const [base, accountsFile, out, photoA, photoB] = process.argv.slice(2);
const demo = JSON.parse(readFileSync(accountsFile, "utf8"));
mkdirSync(out, { recursive: true });
const errors = [], results = [];
const check = (c, l) => { if (!c) throw new Error(`ÉCHEC : ${l}`); results.push(l); console.log(`OK  ${l}`); };
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, locale: "fr-FR" });
ctx.on("page", p => { p.on("pageerror", e => errors.push(e.message)); });
const login = await ctx.request.post(`${base}/api/auth/login`, { data: { email: demo.accounts.direction.email, password: demo.accounts.direction.password }, headers: { "X-Site-Request": "1" } });
check(login.ok(), "Connexion de la direction (compte fictif)");
const p = await ctx.newPage();
await p.goto(`${base}/admin?section=plus&sous=contenu`);
await p.getByRole("tab", { name: "Images" }).click();
await p.getByTestId("space-photos").waitFor();
const card = slug => p.getByTestId(`space-photo-${slug}`);
const A = "demo-planning-salle-b", B = "demo-planning-salle-a"; // Équilibre, Essentiel (espaces fictifs)
check(await p.getByTestId(`space-photo-state-${A}`).innerText() === "Visuel par défaut", "Administration : chaque espace a sa carte (nom, aperçu, « Visuel par défaut »)");
await p.getByTestId(`space-photo-input-${A}`).setInputFiles(photoA);
await p.getByTestId(`space-photo-state-${A}`).getByText("Photo personnalisée").waitFor({ timeout: 20000 });
await p.getByText("Photo enregistrée ✓").first().waitFor();
await p.getByTestId(`space-photo-input-${B}`).setInputFiles(photoB);
await p.getByTestId(`space-photo-state-${B}`).getByText("Photo personnalisée").waitFor({ timeout: 20000 });
const srcA = await p.getByTestId(`space-photo-preview-${A}`).getAttribute("src"), srcB = await p.getByTestId(`space-photo-preview-${B}`).getAttribute("src");
check(/^\/media\/espaces\//.test(srcA) && /^\/media\/espaces\//.test(srcB) && srcA !== srcB, "Administration : Équilibre et Essentiel ont chacun leur photo (aperçu = fichier enregistré par le serveur)");
check(await p.getByTestId("space-photo-state-demo-planning-salle-d").innerText() === "Visuel par défaut", "Administration : les autres espaces restent sur le visuel par défaut");
// Refus côté client puis serveur : l'ancienne photo reste
await p.getByTestId(`space-photo-input-${A}`).setInputFiles({ name: "faux.png", mimeType: "image/png", buffer: Buffer.from("pas une image") });
await p.getByText(/Photo non enregistrée/).first().waitFor({ timeout: 15000 });
check(await p.getByTestId(`space-photo-preview-${A}`).getAttribute("src") === srcA, "Fichier invalide : message d’erreur, ancienne photo conservée");
await p.getByTestId(`space-photo-${A}`).scrollIntoViewIfNeeded();
await p.screenshot({ path: `${out}/admin-photos-espaces.png`, fullPage: false });
await p.reload(); await p.getByRole("tab", { name: "Images" }).click(); await p.getByTestId("space-photos").waitFor();
check(await p.getByTestId(`space-photo-preview-${A}`).getAttribute("src") === srcA, "Après rechargement : photos toujours enregistrées");
// Site public
const site = await ctx.newPage();
await site.goto(`${base}/espaces`); await site.waitForLoadState("networkidle");
const imgs = await site.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-testid^="card-space-"]')].map(c => [c.querySelector("h2")?.textContent?.trim(), c.querySelector("img")?.getAttribute("src")])));
check(imgs["Espace Équilibre"] === srcA && imgs["Espace Essentiel"] === srcB && imgs["Espace Éclat"] !== srcA, "Site, liste des espaces : chaque carte affiche la photo de son espace");
check(await site.evaluate(() => [...document.images].filter(i => i.src.includes("/media/espaces/")).every(i => i.complete && i.naturalWidth > 0)), "Site : photos réellement chargées depuis le stockage");
await site.screenshot({ path: `${out}/site-espaces.png`, fullPage: true });
const slugs = await site.evaluate(() => [...document.querySelectorAll('a[href^="/espaces/"]')].map(a => a.getAttribute("href")));
const detailA = slugs.find(h => h.endsWith(A));
await site.goto(`${base}${detailA}`); await site.waitForLoadState("networkidle");
check(await site.locator("section img").first().getAttribute("src") === srcA, "Site, fiche d’Équilibre : sa photo");
await site.screenshot({ path: `${out}/site-fiche-equilibre.png` });
// Application coworking (prévisualisation /app)
const app = await ctx.newPage();
await app.addInitScript(() => localStorage.setItem("mbl-welcome-seen", "1"));
const has = await app.goto(`${base}/app/espaces`).then(r => r?.ok()).catch(() => false);
if (has) {
  await app.locator(".card").first().waitFor();
  const appImgs = await app.evaluate(() => Object.fromEntries([...document.querySelectorAll(".card")].map(c => [c.querySelector("h3")?.textContent, c.querySelector("img.photo")?.getAttribute("src")])));
  check(appImgs["Équilibre"] === srcA && appImgs["Essentiel"] === srcB, "Application : même photo que le site pour chaque espace");
  await app.setViewportSize({ width: 390, height: 844 }); await app.screenshot({ path: `${out}/app-espaces.png` });
}
await b.close();
if (errors.length) throw new Error(`Erreurs JavaScript : ${errors.join(" | ")}`);
console.log(`\n${results.length} contrôles navigateur réussis, 0 erreur JavaScript.`);
