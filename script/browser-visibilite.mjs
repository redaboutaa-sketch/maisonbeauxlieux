// Recette navigateur du référencement : pages publiques et écran d'administration, 390 px et 1440 px. Lecture seule.
// Usage : BASIC_AUTH_FILE=<fichier d’accès> node script/browser-visibilite.mjs <origine> <demo.json> <dossier captures>
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(process.env.PLAYWRIGHT_MODULES ?? "/opt/qa/node_modules/");
const { chromium } = require("playwright-core");
const [base, demoFile, out] = process.argv.slice(2);
// Fichier à libellés : « Utilisateur : … » puis « Mot de passe : … ».
const labels = process.env.BASIC_AUTH_FILE ? Object.fromEntries(readFileSync(process.env.BASIC_AUTH_FILE, "utf8").trim().split("\n").map(l => { const i = l.indexOf(" : "); return [l.slice(0, i).trim(), l.slice(i + 3).trim()]; })) : null;
const httpCredentials = labels ? { username: labels["Utilisateur"], password: labels["Mot de passe"] } : undefined;
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/root/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome" });
let failed = 0;
const check = (ok, label) => { if (!ok) failed++; console.log(`${ok ? "OK " : "KO "} ${label}`); };
const views = [["mobile", { width: 390, height: 844 }], ["ordinateur", { width: 1440, height: 1000 }]];
const watch = (page, errors) => { page.on("pageerror", e => errors.push(String(e))); page.on("console", m => { if (m.type() === "error" && !/status of 40[134]|favicon/.test(m.text())) errors.push(m.text()); }); };
const layout = page => page.evaluate(() => ({
  h1: [...document.querySelectorAll("h1")].map(e => e.textContent.trim()), overflow: document.documentElement.scrollWidth - innerWidth,
  broken: [...document.images].filter(i => i.complete && !i.naturalWidth).map(i => i.src), noAlt: [...document.images].filter(i => !i.hasAttribute("alt")).length,
}));
// Une interface réseau qui change sur la machine de test (démarrage d'un conteneur) coupe Chromium : seul ce cas est rejoué.
async function visit(page, url, errors) {
  for (let attempt = 1; ; attempt++) {
    errors.length = 0;
    let response, failure;
    try { response = await page.goto(url, { waitUntil: "load" }); await page.waitForTimeout(250); } catch (e) { failure = e; }
    const interrupted = /ERR_NETWORK_CHANGED/.test(`${failure ?? ""} ${errors.join(" ")}`);
    if (interrupted && attempt < 4) { console.log(`..  réseau interrompu, page rejouée : ${new URL(url).pathname}`); await page.waitForTimeout(1500); continue; }
    if (failure) throw failure;
    return response;
  }
}
try {
  const ctx0 = await browser.newContext({ httpCredentials });
  const sitemap = await (await ctx0.request.get(`${base}/sitemap.xml`)).text();
  const paths = [...sitemap.matchAll(/<loc>https:\/\/[^/<]+([^<]*)<\/loc>/g)].map(m => m[1] || "/");
  await ctx0.close();
  check(paths.length >= 30, `Sitemap lu : ${paths.length} pages`);
  await Promise.all(views.map(async ([name, viewport]) => {
    const ctx = await browser.newContext({ viewport, httpCredentials, locale: "fr-FR", timezoneId: "Europe/Paris" });
    const page = await ctx.newPage(); const errors = []; watch(page, errors);
    for (const path of paths) {
      const r = await visit(page, base + path, errors);
      const l = await layout(page);
      const ok = r.status() === 200 && l.h1.length === 1 && l.overflow <= 1 && !l.broken.length && !l.noAlt && !errors.length;
      check(ok, `${name} ${path}${ok ? "" : ` ${JSON.stringify({ ...l, status: r.status(), errors: errors.slice(0, 2) })}`}`);
      if (/^\/$|location-cabine-de-soins|head-spa$|onglerie|^\/formations$/.test(path)) await page.screenshot({ path: `${out}/${name}${path.replace(/\W+/g, "-")}.png`, fullPage: true });
    }
    await ctx.close();
  }));
  const demo = JSON.parse(readFileSync(demoFile, "utf8"));
  const ctx = await browser.newContext({ viewport: views[1][1], httpCredentials, locale: "fr-FR", timezoneId: "Europe/Paris" });
  let role = "";
  for (const [key, a] of Object.entries(demo.accounts)) {
    const r = await ctx.request.post(`${base}/api/auth/login`, { data: { email: a.email, password: a.password }, headers: { "X-Site-Request": "1" } });
    if (r.ok() && (await ctx.request.get(`${base}/api/admin/visibilite/pages`)).ok()) { role = key; break; }
  }
  check(role, "Compte de démonstration administrateur disponible");
  if (role) for (const [name, viewport] of views) {
    const page = await ctx.newPage(); const errors = []; watch(page, errors);
    await page.setViewportSize(viewport);
    await visit(page, `${base}/admin?section=plus&sous=visibilite`, errors);
    await page.locator('[data-testid="admin-visibility"]').waitFor({ timeout: 15000 });
    for (const tab of ["performances", "suivi", "pages", "formations", "articles", "redirections"]) {
      await page.locator(`[data-testid="visibility-${tab}"]`).click();
      await page.waitForTimeout(700);
      const l = await layout(page);
      check(l.overflow <= 1 && !errors.length, `admin ${name} ${tab} (débordement ${l.overflow}, erreurs ${errors.length}${errors[0] ? ` : ${errors[0].slice(0, 160)}` : ""})`);
      await page.screenshot({ path: `${out}/admin-${name}-${tab}.png` });
    }
    await page.close();
  }
} finally { await browser.close(); }
console.log(failed ? `${failed} contrôle(s) en échec` : "Navigateur : tous les contrôles sont passés.");
process.exit(failed ? 1 : 0);
