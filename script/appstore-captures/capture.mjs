// Captures App Store du bundle natif réel de l'application, en points × 3 :
//   CAPTURE_VIEWPORT=402x874 (défaut, iPhone 6,3 po → 1206 × 2622) ou 440x956 (iPhone 6,9 po → 1320 × 2868).
// Lecture seule en production : seules des requêtes GET publiques (catalogue, disponibilités, photos, réglages) partent vers l'API.
// Écrans connectés : compte FICTIF simulé dans le navigateur (aucun compte, aucune demande, aucun paiement créé nulle part).
// Toute requête d'écriture (POST/PUT/PATCH/DELETE) est bloquée, sauf le devis simulé localement.
//   node script/appstore-captures/capture.mjs <dist/coworking> <dossier de sortie>
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
const { chromium } = await import("/opt/qa/node_modules/playwright/index.mjs");
const [publicArg, out] = process.argv.slice(2);
const publicDir = path.resolve(publicArg);
mkdirSync(out, { recursive: true });
const API = "https://app.maisonbeauxlieux.com", local = "capacitor://localhost".replace("capacitor:", "https:");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json", ".webmanifest": "application/manifest+json" };

// ——— Données fictives (aucune personne réelle) ———
const user = { id: 9001, firstName: "Camille", lastName: "Exemple", email: "camille.exemple@example.com", hasPhone: true };
const TH = "00000000-0000-4000-8000-000000000001";
const DAY = process.env.CAPTURE_DAY ?? "2026-12-22";            // mardi 22 décembre 2026
const iso = (hm) => new Date(`${DAY}T${hm}:00+01:00`).toISOString();
const slot = { start: iso("10:00"), end: iso("14:00") };
const created = new Date("2026-12-18T09:12:00+01:00").toISOString();
const reservation = { threadId: TH, reference: "MB-EX0001", status: "confirmed", spaceId: 10, spaceName: "Espace Essentiel", formula: "half_day", slot, price: "39.00",
  proposal: null, createdAt: created, updatedAt: created, unread: 0,
  payment: { key: "unpaid", label: "Confirmée, non réglée", dueCents: 3900, paidCents: 0, remainingCents: 3900, refundedCents: 0, paidAt: null, eligible: true } };
const detail = { threadId: TH, kind: "rental", reference: "MB-EX0001", status: "confirmed", funding: null, fundingStatus: null,
  snapshot: { price: "39.00", currency: "EUR", availability: "checked", title: "Espace Essentiel", duration: "4 h", dateSlots: [slot], variant: "Demi-journée" },
  proposalQuote: null, current: slot, events: [{ id: 1, field: "status", from: "received", to: "confirmed", reason: null, at: created }],
  form: { formula: "half_day" }, validatedPrice: "39.00", updatedAt: created,
  space: { id: 10, slug: "essentiel", name: "Espace Essentiel", image: "/media/espaces/36358d3a-3e49-4892-92ce-fd911ce7e9a4.jpg", active: true } };
const thread = { messages: [
  { id: 1, author: "client", body: "Bonjour, je souhaite réserver l’espace pour des soins du visage.", createdAt: created, authorName: null },
  { id: 2, author: "team", body: "Bonjour Camille, c’est confirmé : l’espace Essentiel vous attend mardi à 10 h.", createdAt: new Date("2026-12-18T10:05:00+01:00").toISOString(), authorName: "Maison Beaux Lieux" },
] };
const settlement = { state: "unpaid", label: "Confirmée, non réglée", dueCents: 3900, paidCents: 0, remainingCents: 3900, refundedCents: 0, currency: "EUR", paidAt: null,
  eligible: true, resume: false, message: null, test: false };
const mocks = {
  "GET /api/coworking/me": { user },
  "GET /api/auth/me": { firstName: user.firstName, lastName: user.lastName, phone: "06 00 00 00 00", email: user.email },
  "GET /api/coworking/favorites": { ids: [10] },
  "GET /api/coworking/forfaits": { rows: [] },
  "GET /api/coworking/reservations": { rows: [reservation] },
  [`GET /api/coworking/reservations/${TH}`]: detail,
  [`GET /api/support/threads/${TH}`]: thread,
  [`GET /api/payments/thread/${TH}`]: { order: null, settlement },
  "GET /api/coworking/account/deletion-check": { blockers: [] },
};

const blocked = [], external = new Set(), errors = [];
const b = await chromium.launch();
const [vw, vh] = (process.env.CAPTURE_VIEWPORT ?? "402x874").split("x").map(Number);
const ctx = await b.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: "fr-FR", timezoneId: "Europe/Paris",
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148" });
await ctx.addInitScript(() => {
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {} };
  // Zones de sécurité de l'iPhone (WKWebView : env(safe-area-inset-*)) et barre d'état iOS dessinée par-dessus.
  const css = `:root{--safe-t:62px!important;--safe-b:34px!important}`;
  const bar = `<div id="ios-status" style="position:fixed;inset:0 0 auto 0;height:56px;background:#FBF3EE;z-index:99999;pointer-events:none;display:flex;align-items:center;justify-content:space-between;padding:6px 30px 0 52px;font:600 17px/1 -apple-system,'Plus Jakarta Sans',sans-serif;color:#1d1410;letter-spacing:-.2px">
    <span>9:41</span><span style="display:flex;gap:7px;align-items:center">
    <svg width="19" height="12" viewBox="0 0 19 12"><rect x="0" y="8" width="3" height="4" rx="1" fill="#1d1410"/><rect x="5" y="5.5" width="3" height="6.5" rx="1" fill="#1d1410"/><rect x="10" y="3" width="3" height="9" rx="1" fill="#1d1410"/><rect x="15" y="0" width="3" height="12" rx="1" fill="#1d1410"/></svg>
    <svg width="17" height="12" viewBox="0 0 17 12"><path d="M8.5 2.3c2.3 0 4.4.9 6 2.4l1.2-1.2A10.2 10.2 0 0 0 8.5.6 10.2 10.2 0 0 0 1.3 3.5l1.2 1.2c1.6-1.5 3.7-2.4 6-2.4Zm0 3.4c1.4 0 2.7.5 3.6 1.4l1.2-1.2a6.8 6.8 0 0 0-9.6 0l1.2 1.2c1-.9 2.2-1.4 3.6-1.4Zm0 3.4c.5 0 1 .2 1.3.5L8.5 11 7.2 9.6c.3-.3.8-.5 1.3-.5Z" fill="#1d1410"/></svg>
    <svg width="27" height="13" viewBox="0 0 27 13"><rect x=".5" y=".5" width="23" height="12" rx="3.8" fill="none" stroke="#1d1410" opacity=".4"/><rect x="2" y="2" width="20" height="9" rx="2.5" fill="#1d1410"/><path d="M25 4.5v4c.8-.3 1.3-1.1 1.3-2s-.5-1.7-1.3-2Z" fill="#1d1410" opacity=".45"/></svg></span></div>
    <div id="ios-home" style="position:fixed;left:50%;bottom:8px;transform:translateX(-50%);width:139px;height:5px;border-radius:3px;background:#1d1410;z-index:99999;pointer-events:none"></div>`;
  addEventListener("DOMContentLoaded", () => {
    const s = document.createElement("style"); s.textContent = css; document.head.append(s);
    document.body.insertAdjacentHTML("beforeend", bar);
  });
});
await ctx.route("**/*", async route => {
  const req = route.request(), u = new URL(req.url()), key = `${req.method()} ${u.pathname}`;
  if (u.origin === local) {
    const p = decodeURIComponent(u.pathname);
    let file = path.join(publicDir, p);
    if (!file.startsWith(publicDir) || !existsSync(file) || p.endsWith("/")) file = path.join(publicDir, "index.html");
    return route.fulfill({ status: 200, contentType: types[path.extname(file)] ?? "application/octet-stream", body: readFileSync(file) });
  }
  if (u.origin === API) {
    const cors = { "access-control-allow-origin": local, "access-control-allow-credentials": "true" };
    if (mocks[key]) return route.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(mocks[key]) });
    if (key === "POST /api/agenda/rental/quote") {
      const body = JSON.parse(req.postData() ?? "{}");
      const formats = { half_day: ["39.00", "4 h", "Demi-journée"], full_day: ["69.00", "7 h", "Journée"] }[body.formula] ?? ["39.00", "4 h", "Demi-journée"];
      return route.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify({ fingerprint: "capture-fictive", price: formats[0], currency: "EUR",
        availability: "checked", title: "Espace Essentiel", duration: formats[1], dateSlots: [body.slot], variant: formats[2] }) });
    }
    if (req.method() !== "GET") { blocked.push(key); return route.abort(); }
    if (/^\/api\/(auth|users|support|payments\/thread|coworking\/(reservations|forfaits|account|requests))/.test(u.pathname)) { blocked.push(key); return route.abort(); }
    // GET public en lecture seule (catalogue, disponibilités, photos, réglages), relayé sans cookie.
    const r = await route.fetch({ headers: { accept: req.headers()["accept"] ?? "*/*" } });
    return route.fulfill({ response: r, headers: { ...r.headers(), "access-control-allow-origin": local, "access-control-allow-credentials": "true" } });
  }
  external.add(u.origin); return route.abort();
});
const p = await ctx.newPage();
p.on("pageerror", e => errors.push(e.message));
const settle = async () => {
  await p.waitForLoadState("networkidle");
  await p.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map(i => i.complete ? null : new Promise(r => { i.onload = i.onerror = r; }))); });
  await p.waitForTimeout(400);
};
const shot = async (name) => { await settle(); await p.screenshot({ path: `${out}/${name}.png` }); console.log(`capture ${name}`); };
const spa = async (to) => { await p.evaluate(t => { history.pushState(null, "", t); dispatchEvent(new PopStateEvent("popstate")); }, to); };

// 0. Démarrage du bundle local (premier lancement → écran de bienvenue → accueil).
await p.goto(`${local}/`);
await p.waitForTimeout(3000); const c = p.getByRole("button", { name: "Commencer" }); if (await c.count()) await c.click();
await p.locator(".card").first().waitFor();
// 1. Accueil
await shot("1-accueil");
// 2. Nos espaces
await spa("/espaces"); await p.locator(".card").first().waitFor();
await shot("2-nos-espaces");
// 3. Calendrier : fiche de l'espace Essentiel, onglet Réserver, disponibilités réelles du jour choisi
await spa("/espaces/essentiel"); await p.getByRole("tab", { name: "Réserver" }).click();
await p.getByRole("button", { name: "Semaine suivante" }).click().catch(() => {});
const day = p.locator(".week .day:not(:disabled)", { hasText: String(Number(DAY.slice(8))) }).first();
await day.click();
await p.locator(".chip").first().waitFor({ timeout: 15000 });
const chip = p.locator(".chip", { hasText: /^10 h$/ });
await (await chip.count() ? chip.first() : p.locator(".chip").first()).click();
await p.locator(".week").scrollIntoViewIfNeeded();
await p.evaluate(() => { const w = document.querySelector(".tabs, [role=tablist]"); if (w) window.scrollTo(0, w.getBoundingClientRect().top + scrollY - 64); });
await shot("3-calendrier");
// 4. Réservation : récapitulatif de la demande (non envoyée)
await p.getByRole("button", { name: /Demander ce créneau/ }).click();
await p.waitForURL(u => u.pathname === "/demande");
await p.fill("#use", "Soins du visage");
await p.getByText("J’ai compris que cette demande doit être confirmée").click();
await p.evaluate(() => window.scrollTo(0, 0));
await shot("4-reservation");
// 5. Paiement : réservation confirmée par l'équipe, règlement en ligne proposé (aucun paiement lancé)
await spa(`/reservations/${TH}`); await p.getByTestId("settlement-panel").waitFor();
await p.evaluate(() => {
  const top = el => el.getBoundingClientRect().top + scrollY, bottom = el => el.getBoundingClientRect().bottom + scrollY;
  const summary = document.querySelector(".summary"), help = document.querySelector('[data-testid="settlement-panel"] .help');
  const visibleBottom = innerHeight - 68 - 34 - 6;
  window.scrollTo(0, Math.max(top(summary) - 70, bottom(help) - visibleBottom)); });
await shot("5-paiement");
// 6. Espace personnel : compte
await spa("/compte"); await p.getByText("Supprimer mon compte").waitFor();
await shot("6-espace-personnel");
await b.close();
console.log(JSON.stringify({ blocked, external: [...external], errors }, null, 1));
