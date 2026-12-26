// Contrôle navigateur de la refonte : node script/browser-premium.mjs <origine> <dossier> ; BASIC_AUTH_FILE facultatif.
// Lecture seule : aucun formulaire n'est envoyé.
import { createRequire } from "node:module"; import { readFileSync, mkdirSync, existsSync } from "node:fs"; import assert from "node:assert/strict";
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM ?? "/opt/qa/node_modules/")("playwright-core");
const [base, out, axePath] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const file = process.env.BASIC_AUTH_FILE;
const access = file && Object.fromEntries(readFileSync(file, "utf8").trim().split("\n").map(l => { const i = l.indexOf(" : "); return [l.slice(0, i).trim(), l.slice(i + 3).trim()]; }));
const httpCredentials = access ? { username: access["Utilisateur"], password: access["Mot de passe"] } : undefined;
const executablePath = process.env.CHROME_PATH ?? "/root/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome";
const browser = await chromium.launch({ executablePath });
const pages = ["/", "/formations", "/espaces", "/tarifs", "/calendrier", "/contact", "/a-propos", "/formations/head-spa", "/espaces/signature", "/espaces/elegance", "/coworking-beaute-lille", "/reservation-espace", "/inscription-formation"];
const failures = []; let checks = 0;
const check = (ok, text) => { checks++; if (!ok) failures.push(text); };
const open = async (page, path) => { for (let k = 0; k < 4; k++) try { const r = await page.goto(base + path, { waitUntil: "load" }); await page.waitForTimeout(150); return r; } catch (e) { if (!/NETWORK_CHANGED|chrome-error:/.test(String(e)) || k === 3) throw e; } };
await Promise.all([[360, 740], [390, 844], [430, 932], [768, 1024], [1024, 768], [1440, 900], [1920, 1080]].map(async ([width, height]) => {
  const context = await browser.newContext({ viewport: { width, height }, locale: "fr-FR", httpCredentials, reducedMotion: "reduce" }), page = await context.newPage();
  const errors = []; page.on("pageerror", e => errors.push(e.message)); page.on("console", m => { if (m.type() === "error" && !/NETWORK_CHANGED|status of 401/.test(m.text())) errors.push(m.text()); });
  for (const path of pages) {
    errors.length = 0; const r = await open(page, path); await page.locator("h1").first().waitFor({ timeout: 8000 }).catch(() => {});
    check(r.status() === 200, `${width} ${path} : statut ${r.status()}`);
    const state = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, h1: document.querySelectorAll("h1").length, noAlt: [...document.images].filter(i => !i.hasAttribute("alt")).map(i => i.src), old: [...document.images].filter(i => /\/images\/(hero|section)-/.test(i.currentSrc || i.src)).map(i => i.src),
      small: innerWidth < 500 ? [...document.querySelectorAll("header a,header button,main a.inline-flex,main button")].filter(e => { const b = e.getBoundingClientRect(); return b.width && b.height && b.height < 40; }).map(e => e.textContent.trim().slice(0, 30)) : [] }));
    check(state.over <= 0, `${width} ${path} : débordement de ${state.over} px`); check(state.h1 === 1, `${width} ${path} : ${state.h1} titres principaux`);
    check(!state.noAlt.length, `${width} ${path} : image sans texte alternatif`); check(!state.old.length, `${width} ${path} : ancien visuel ${state.old}`);
    check(!state.small.length, `${width} ${path} : cibles trop petites ${[...new Set(state.small)].slice(0, 4)}`); check(!errors.length, `${width} ${path} : ${errors[0]}`);
    if (axePath && existsSync(axePath) && (width === 390 || width === 1440)) {
      await page.addScriptTag({ path: axePath });
      const found = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] })).violations.map(v => `${v.id} ×${v.nodes.length} ${v.nodes[0].html.slice(0, 110)}`));
      for (const v of found) check(false, `${width} ${path} : axe ${v}`); check(true);
    }
    if (width !== 1920 || path === "/") await page.screenshot({ path: `${out}/${width}${path.replace(/\W+/g, "-").replace(/-$/, "") || "-accueil"}.png` });
  }
  await context.close();
}));
// Parcours : simulateur → demande préremplie, menu au clavier, liens sans JavaScript.
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-FR", httpCredentials }), page = await context.newPage();
await open(page, "/"); await page.getByTestId("sim-space").selectOption({ index: 1 }); await page.getByTestId("sim-duration").selectOption("120"); await page.getByTestId("sim-visits").fill("3");
await page.getByTestId("sim-ttc").waitFor(); await page.waitForTimeout(500);
await page.getByTestId("sim-option-hour").click(); await page.locator('[data-testid="simulator"]').screenshot({ path: `${out}/simulateur.png` });
const href = await page.getByTestId("sim-request").getAttribute("href"); check(/^\/reservation-espace\?espace=\d+&formule=hour&duree=120$/.test(href), `lien du simulateur : ${href}`);
await page.getByTestId("sim-request").click(); await page.locator("#rental-start").waitFor(); check(await page.locator("#rental-formula").inputValue().catch(() => "") === "hour" || (await page.locator("#rental-formula").textContent())?.includes("heure"), "formule reprise dans la demande");
await page.locator("#rental-start").fill("2027-02-01T10:00"); check(await page.locator("#rental-end").inputValue() === "2027-02-01T12:00", "heure de fin proposée"); await page.screenshot({ path: `${out}/demande-preremplie.png` });
await open(page, "/"); await page.getByTestId("link-nav-formations").focus(); check(await page.locator("header nav li").nth(1).locator("ul a").first().isVisible(), "sous-menu ouvert au clavier"); await page.screenshot({ path: `${out}/sous-menu.png` });
const plain = await (await browser.newContext({ javaScriptEnabled: false, httpCredentials })).newPage(); await open(plain, "/");
check(await plain.locator('header a[href^="/formations/"]').count() >= 11 && await plain.locator('header a[href^="/espaces/"]').count() >= 6, "liens du menu présents sans JavaScript");
await browser.close(); console.log(`${checks} contrôles, ${failures.length} écart(s)`); for (const f of failures) console.log(" -", f); process.exit(failures.length ? 1 : 0);
