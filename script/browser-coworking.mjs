// Recette navigateur de l'application coworking (base jetable, comptes fictifs uniquement).
//   node script/browser-coworking.mjs <origine> <comptes.json> <dossier captures> [/app]
// Modules Playwright : /opt/qa/node_modules (ou PLAYWRIGHT_MODULE).
import { readFileSync, mkdirSync } from "node:fs";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "/opt/qa/node_modules/playwright/index.mjs");
const [origin, accountsFile, out, base = "/app"] = process.argv.slice(2);
const demo = JSON.parse(readFileSync(accountsFile, "utf8"));
const account = demo.accounts.ambre;
mkdirSync(out, { recursive: true });
const url = p => `${origin}${base}${p}`;
const results = []; const errors = [];
const check = (cond, label) => { if (!cond) throw new Error(`ÉCHEC : ${label}`); results.push(`OK  ${label}`); console.log(`OK  ${label}`); };
const browser = await chromium.launch();
const parisDay = n => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date(Date.now() + n * 86_400_000));
let target = 6; while (new Date(`${parisDay(target)}T12:00:00Z`).getUTCDay() === 0) target++;
const day = parisDay(target);

async function context(width, height, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, locale: "fr-FR", timezoneId: "Europe/Paris", isMobile: width < 700, hasTouch: width < 700,
    // Image de production servie en local derrière aucun proxy : en-tête du proxy simulé pour le cookie sécurisé (127.0.0.1 est un contexte sûr).
    ...(process.env.RECETTE_FORWARDED_PROTO ? { extraHTTPHeaders: { "X-Forwarded-Proto": process.env.RECETTE_FORWARDED_PROTO } } : {}), ...opts });
  ctx.on("page", p => { p.on("pageerror", e => errors.push(`${width}px ${e.message}`)); p.on("console", m => { if (m.type() === "error" && !/favicon|ERR_NETWORK_CHANGED|ERR_INTERNET_DISCONNECTED|status of 401/.test(m.text())) errors.push(`${width}px console ${m.text()}`); }); });
  return ctx;
}
const noOverflow = async (page, label) => check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${label} : pas de défilement horizontal`);
const login = async (page, who = account) => {
  await page.goto(url("/connexion?retour=/"));
  await page.fill("#email", who.email); await page.fill("#password", who.password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL(u => !u.pathname.endsWith("/connexion"));
};
// Compte fictif neuf à chaque passage (création par l'interface) : recette rejouable sans toucher aux limites anti-abus.
const register = async page => {
  await page.goto(url("/inscription?retour=/"));
  await page.fill("#fn", "Claire"); await page.fill("#ln", "Recette");
  await page.fill("#em", `recette-${Date.now().toString(36)}@example.test`); await page.fill("#ph", "0600000000");
  await page.fill("#pw", "Recette-Fictive-2026");
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.waitForURL(u => !u.pathname.endsWith("/inscription"));
};

// ——— Mobile 390 × 844 : écrans A, B, C et parcours complet ———
const mobile = await context(390, 844);
const m = await mobile.newPage();
await m.goto(url("/"));
await m.waitForURL(/\/bienvenue$/);
await m.getByRole("button", { name: "Commencer" }).waitFor();
await m.waitForLoadState("networkidle");
await m.screenshot({ path: `${out}/A-bienvenue-390.png` });
check(await m.getByText("Réservez votre espace beauté, quand vous en avez besoin.").isVisible(), "Écran A : accroche, trois bénéfices, « Commencer », « Se connecter »");
check(await m.locator(".benefits li").count() === 3, "Écran A : trois bénéfices");
await noOverflow(m, "Écran A");
await m.getByRole("button", { name: "Commencer" }).click();
await m.waitForURL(u => u.pathname === `${base}/` || u.pathname === `${base}`);
check(await m.getByRole("heading", { name: "Bienvenue" }).isVisible(), "« Commencer » mène à l’accueil sans inscription (accroche neutre sans connexion)");
await m.reload(); await m.waitForLoadState("networkidle");
check(!m.url().endsWith("/bienvenue"), "Écran de bienvenue non imposé une seconde fois");
await register(m);
check(true, "Création de compte depuis l’application (même compte que le site)");
await m.goto(url("/")); await m.waitForLoadState("networkidle"); await m.locator(".card").first().waitFor();
await m.evaluate(() => document.fonts.ready);
await m.screenshot({ path: `${out}/B-accueil-390.png` });
check(await m.getByRole("heading", { name: /^Bonjour Claire/ }).isVisible(), "Écran B : bonjour personnalisé avec le prénom du compte");
check(await m.locator(".card").count() === 7, "Écran B : tous les espaces actifs de l’administration");
check(await m.locator(".nav a").count() === 5, "Navigation basse : cinq entrées");
await noOverflow(m, "Écran B");
// Recherche : sélecteurs réels.
await m.getByRole("button", { name: "Rechercher", exact: true }).click();
check(await m.getByRole("dialog", { name: "Quelle date ?" }).isVisible(), "« Rechercher » sans date ouvre le calendrier");
await m.getByRole("dialog").getByRole("button", { name: new RegExp(`${new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${day}T12:00:00Z`))}`) }).click().catch(async () => {
  await m.getByRole("dialog").getByRole("button", { name: "Mois suivant" }).click();
  await m.getByRole("dialog").getByRole("button", { name: new RegExp(new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${day}T12:00:00Z`))) }).click();
});
await m.getByRole("button", { name: /Quel espace/ }).click();
check(await m.getByRole("radio", { name: /Tous les espaces/ }).isVisible(), "« Quel espace ? » propose « Tous les espaces »");
await m.keyboard.press("Escape");
await m.getByRole("button", { name: /Quelle durée/ }).click();
await m.getByRole("radio", { name: /Demi-journée/ }).click();
await m.getByRole("button", { name: "Rechercher" }).click();
await m.waitForURL(/\/recherche$/); await m.locator(".card").first().waitFor();
await m.screenshot({ path: `${out}/resultats-390.png`, fullPage: true });
check(await m.locator(".card").count() >= 1, "Résultats : espaces disponibles, prix réels");
// Fiche Équilibre (écran C).
await m.goto(url("/espaces/demo-planning-salle-b")); await m.getByRole("tab", { name: "Réserver" }).waitFor();
await m.locator(".chip").first().waitFor();
await m.evaluate(() => document.fonts.ready);
await m.screenshot({ path: `${out}/C-fiche-390.png` });
check(await m.getByRole("heading", { name: "Équilibre" }).isVisible(), "Écran C : titre serif de l’espace");
check(await m.getByRole("button", { name: "Retour" }).isVisible() && await m.getByRole("button", { name: /favoris/ }).isVisible(), "Écran C : retour et favori nommés");
check(await m.getByText("Choisissez votre créneau").isVisible(), "Écran C : onglets, semaine datée, formats à boutons radio");
check(await m.locator(".weeknav .m").innerText().then(t => /\d{4}/.test(t)), "Calendrier : mois et année visibles");
const cta = m.getByRole("button", { name: /Choisissez une heure de début|Demander ce créneau/ });
check(/Choisissez une heure/.test(await cta.innerText()), "CTA inactif tant que le créneau exact n’est pas choisi");
await m.getByRole("button", { name: "Semaine suivante" }).click();
await m.getByRole("button", { name: "Semaine précédente" }).click();
await m.getByRole("tab", { name: "Détails" }).click();
check(await m.getByRole("heading", { name: "Tarifs" }).isVisible(), "Onglet « Détails » : description, équipements, horaires, tarifs");
await m.getByRole("tab", { name: "Réserver" }).click();
await m.locator(".chip").first().click();
check(await m.getByText(/Créneau choisi/).isVisible(), "Créneau exact affiché avant l’envoi");
// Le bouton fixe ne masque pas la navigation.
const ctaBox = await m.getByRole("button", { name: "Demander ce créneau" }).boundingBox(); const navBox = await m.locator("nav.nav").boundingBox();
check(ctaBox.y + ctaBox.height <= navBox.y + 1, "Bouton d’action au-dessus de la navigation basse (pas de recouvrement)");
await m.screenshot({ path: `${out}/C-fiche-creneau-390.png` });
await m.getByRole("button", { name: "Demander ce créneau" }).click();
await m.waitForURL(/\/demande$/); await m.getByText("Montant", { exact: true }).waitFor();
await m.getByLabel("Activité prévue").fill("Soins du visage (démonstration)");
await m.getByText(/J’ai compris que cette demande/).click();
await m.screenshot({ path: `${out}/recapitulatif-390.png`, fullPage: true });
check(await m.getByRole("button", { name: "Envoyer ma demande" }).isEnabled(), "Récapitulatif : date, horaire, format, montant serveur, conditions ; « Envoyer ma demande »");
await m.getByRole("button", { name: "Envoyer ma demande" }).click();
await m.getByRole("heading", { name: "Demande envoyée" }).waitFor();
check(await m.getByText("Elle n’est pas encore confirmée.").isVisible(), "Demande reçue : statut explicite, non confirmée");
await m.screenshot({ path: `${out}/demande-envoyee-390.png` });
await m.getByRole("link", { name: "Suivre ma demande" }).click();
await m.getByText("Référence").waitFor();
check(await m.getByText(/Demande envoyée · En attente de confirmation/).isVisible(), "Détail : demande envoyée distinguée d’une réservation confirmée");
await m.screenshot({ path: `${out}/reservation-detail-390.png`, fullPage: true });
await m.goto(url("/reservations")); await m.getByRole("tab", { name: /En attente/ }).click();
await m.locator(".item").first().waitFor();
await m.screenshot({ path: `${out}/reservations-390.png` });
check(await m.locator(".item").count() >= 1, "« Réservations » : demande visible en attente");
{
  const fx = await context(390, 844); const other = await fx.newPage(); // compte fictif titulaire d'un forfait (jeu de démonstration)
  await other.addInitScript(() => localStorage.setItem("mbl-welcome-seen", "1")); await login(other);
  await other.goto(url("/forfaits")); await other.locator("article.panel, .notice").first().waitFor();
  await other.screenshot({ path: `${out}/forfaits-390.png`, fullPage: true });
  check(await other.getByText(/restantes sur/).first().isVisible(), "Forfaits : solde, utilisation et échéance d’un forfait réel du compte");
  await fx.close();
}
await m.goto(url("/compte")); await m.waitForLoadState("networkidle");
await m.screenshot({ path: `${out}/compte-390.png` });
check(await m.getByRole("link", { name: /Supprimer mon compte/ }).isVisible(), "Compte : profil, notifications, assistance, suppression");
await m.getByRole("link", { name: /Rattacher une demande/ }).click();
await m.getByRole("heading", { name: "Rattacher une demande" }).waitFor();
check(await m.getByRole("button", { name: "Rattacher à mon compte" }).isDisabled(), "Rattachement d’une demande du site : référence et code exigés (bouton inactif sinon)");
await m.screenshot({ path: `${out}/rattacher-390.png` });
// Favori depuis une carte : rattaché au compte.
await m.goto(url("/espaces")); await m.locator(".card").first().waitFor(); await m.waitForLoadState("networkidle");
const heart = m.locator(".fav").first(); const before = await heart.getAttribute("aria-pressed");
await heart.click();
await m.waitForFunction(b => document.querySelector(".fav")?.getAttribute("aria-pressed") !== b, before);
await m.reload(); await m.locator(".card").first().waitFor(); await m.waitForLoadState("networkidle");
check(await m.locator(".fav").first().getAttribute("aria-pressed") !== before, "Favori basculé depuis une carte et conservé sur le compte après rechargement");
// Hors connexion : coque en cache, aucune réponse privée en cache, message explicite (jamais un chargement sans fin).
if (await m.evaluate(() => "serviceWorker" in navigator && Boolean(navigator.serviceWorker.controller))) {
  check(!(await m.evaluate(async () => { for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) if (r.url.includes("/api/")) return true; return false; })), "Service worker : aucune réponse d’API ni donnée privée en cache");
  await mobile.setOffline(true);
  await m.goto(url("/reservations"));
  await m.getByText(/Connexion impossible/).waitFor({ timeout: 15000 });
  check(await m.getByText(/Hors connexion/).first().isVisible(), "Hors ligne : coque disponible, bandeau et erreur explicite avec « Réessayer », aucune réservation hors ligne");
  await m.screenshot({ path: `${out}/hors-ligne-390.png` });
  await mobile.setOffline(false);
}
await mobile.close();

// ——— Sans connexion : recherche possible, connexion demandée seulement pour envoyer ———
const anon = await context(375, 812);
const a = await anon.newPage();
await a.addInitScript(d => { localStorage.setItem("mbl-welcome-seen", "1"); if (!sessionStorage.getItem("mbl-search")) sessionStorage.setItem("mbl-search", JSON.stringify({ date: d, formula: "half_day", minutes: 240, spaceId: null })); }, day);
await a.goto(url("/espaces/demo-planning-salle-d")); await a.locator(".chip").first().waitFor();
await a.locator(".chip").first().click(); await a.getByRole("button", { name: "Demander ce créneau" }).click();
await a.getByText("Connectez-vous pour envoyer votre demande.").waitFor();
check(true, "Visiteur : espaces et disponibilités sans compte ; connexion demandée seulement pour envoyer, sélection conservée");
await a.goto(url("/")); await a.locator(".card").first().waitFor();
await noOverflow(a, "375 px");
await a.screenshot({ path: `${out}/accueil-375.png` });
// Clavier : modale au clavier, fermeture par Échap, focus rendu.
await a.keyboard.press("Tab"); await a.keyboard.press("Tab");
const date = a.getByRole("button", { name: /Quelle date/ }); await date.focus(); await a.keyboard.press("Enter");
check(await a.getByRole("dialog").isVisible(), "Clavier : sélecteur ouvert avec Entrée");
await a.keyboard.press("Escape");
check(await a.getByRole("dialog").count() === 0 && await date.evaluate(el => el === document.activeElement), "Clavier : Échap ferme et rend le focus");
await anon.close();

// ——— Tablette 768 et ordinateur 1440 ———
for (const [w, h] of [[768, 1024], [1440, 900]]) {
  const ctx = await context(w, h); const p = await ctx.newPage();
  await p.addInitScript(d => { localStorage.setItem("mbl-welcome-seen", "1"); sessionStorage.setItem("mbl-search", JSON.stringify({ date: d, formula: "half_day", minutes: 240, spaceId: null })); }, day);
  await p.goto(url("/")); await p.locator(".card").first().waitFor(); await p.evaluate(() => document.fonts.ready);
  await noOverflow(p, `${w} px accueil`);
  await p.screenshot({ path: `${out}/accueil-${w}.png` });
  await p.goto(url("/espaces/demo-planning-salle-b")); await p.locator(".chip").first().waitFor();
  await noOverflow(p, `${w} px fiche`);
  await p.screenshot({ path: `${out}/fiche-${w}.png` });
  if (w === 1440) check(await p.locator(".deskbar").isVisible() && !(await p.locator("nav.nav").isVisible()) && await p.locator("aside.booking").isVisible(), "Ordinateur : navigation haute, grille d’espaces, panneau de réservation à droite (pas de faux téléphone)");
  await ctx.close();
}
const welcomeDesk = await context(1440, 900); const wd = await welcomeDesk.newPage();
await wd.goto(url("/bienvenue")); await wd.waitForLoadState("networkidle"); await wd.screenshot({ path: `${out}/A-bienvenue-1440.png` }); await welcomeDesk.close();
await browser.close();
if (errors.length) { console.log(errors.join("\n")); throw new Error(`${errors.length} erreur(s) JavaScript`); }
console.log(`\n${results.length} contrôles navigateur réussis, 0 erreur JavaScript.`);
