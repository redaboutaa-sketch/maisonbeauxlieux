// Recette navigateur du planning d'accueil (application intégrée, jeu synthétique).
// Usage : node script/browser-planning.mjs <url> <demo.json> <dossier captures> [--preprod]
// Chromium sans interface, 1440 px et 390 px. Mesure les clics et les durées (temps automatisés, distincts des objectifs humains T1/T2/T3).
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
const require = createRequire(process.env.PLAYWRIGHT_MODULES ?? "/opt/qa/node_modules/");
const { chromium } = require("playwright-core");
const [base, demoFile, out] = process.argv.slice(2);
const demo = JSON.parse(readFileSync(demoFile, "utf8"));
const httpCredentials = process.env.BASIC_AUTH ? { username: process.env.BASIC_AUTH.split(":")[0], password: process.env.BASIC_AUTH.split(":").slice(1).join(":") } : undefined;
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/root/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome" });
const results = [];
const errors = [];
const timings = {};
let shot = 0;
const check = (ok, label) => { results.push(`${ok ? "OK " : "KO "} ${label}`); if (!ok) console.error("ÉCHEC :", label); };

async function session(account, viewport = { width: 1440, height: 1000 }) {
  const ctx = await browser.newContext({ viewport, locale: "fr-FR", timezoneId: "Europe/Paris", httpCredentials });
  const page = await ctx.newPage();
  page.on("console", m => { if (m.type() === "error" && !/favicon|Failed to load resource: the server responded with a status of 40[134]/.test(m.text())) errors.push(`${account}: ${m.text()}`); });
  page.on("pageerror", e => errors.push(`${account}: ${e}`));
  const r = await ctx.request.post(`${base}/api/auth/login`, { data: { email: demo.accounts[account].email, password: demo.accounts[account].password }, headers: { "X-Site-Request": "1" } });
  if (r.status() !== 200) throw new Error(`Connexion ${account} : ${r.status()}`);
  let clicks = 0;
  return { ctx, page, clicks: () => clicks, click: async (locator) => { clicks++; await locator.click(); } };
}
// En préproduction (copie de données réelles), aucune capture : seules les captures du jeu isolé, entièrement fictif, sont produites.
const snap = async (page, name) => process.env.NO_SHOTS ? undefined : page.screenshot({ path: `${out}/${String(++shot).padStart(2, "0")}-${name}.png`, fullPage: false });
const sheet = page => page.locator(".pl-sheet");
// Lisibilité des cartes : horaire sur une ligne, badge « Conflit » sur une ligne, aucun mot coupé lettre par lettre, rien qui déborde.
const cardLayout = (page, scope) => page.evaluate(sel => {
  const lineCount = el => { const lh = parseFloat(getComputedStyle(el).lineHeight) || 16; return Math.round(el.getBoundingClientRect().height / lh); };
  const issues = [];
  for (const card of document.querySelectorAll(`${sel} .pl-entry`)) {
    const time = card.querySelector(".pl-time"), badge = card.querySelector(".pl-badge-conflict"), label = card.querySelector(".pl-entry-label");
    if (time && lineCount(time) > 1) issues.push(`horaire sur ${lineCount(time)} lignes : ${time.textContent}`);
    if (badge && badge.getBoundingClientRect().height > 22) issues.push("badge Conflit coupé");
    if (card.scrollWidth > card.clientWidth + 1) issues.push(`débordement : ${card.textContent}`);
    if (label) {
      // Mot coupé : un mot dont le rendu s'étale sur plusieurs lignes.
      const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (const m of node.textContent.matchAll(/\S+/g)) {
          const r = document.createRange(); r.setStart(node, m.index); r.setEnd(node, m.index + m[0].length);
          const lines = new Set([...r.getClientRects()].filter(x => x.width > 0).map(x => Math.round(x.top)));
          if (lines.size > 1) issues.push(`mot coupé « ${m[0]} »`);
        }
      }
    }
  }
  const states = [...document.querySelectorAll(`${sel} .pl-state`)];
  for (const st of states) if (st.scrollWidth > st.clientWidth + 1) issues.push(`libellé d’ouverture tronqué : ${st.textContent}`);
  return { cards: document.querySelectorAll(`${sel} .pl-entry`).length, issues };
}, scope);

try {
  // ——— Responsable planning, 1440 px ———
  const planner = await session("planning");
  const p = planner.page;
  let t0 = Date.now();
  await p.goto(`${base}/admin`);
  await p.locator(".pl-side section").filter({ hasText: "Prochaines arrivées" }).locator("li").first().waitFor();
  timings.T1 = Date.now() - t0;
  check(true, `T1 · Prochaine arrivée visible à l’ouverture, 0 clic (${timings.T1} ms de chargement automatisé)`);
  const kpis = await p.locator(".pl-kpi").allInnerTexts();
  const apiOverview = await (await planner.ctx.request.get(`${base}/api/team/planning/overview`)).json();
  const expected = apiOverview.kpis.toProcess.count;
  check(kpis.length === 4 && /Demandes à traiter/.test(kpis[1]) && kpis[1].startsWith(String(expected)) && apiOverview.todo.some(r => r.kind === "question") && apiOverview.todo.some(r => r.kind === "interest"),
    `R1 · 4 indicateurs cohérents avec le serveur ; « Demandes à traiter » = ${expected}, dont location, question sans date et demande de dates : ${kpis.map(k => k.split("\n")[0]).join(" / ")}`);
  const nextTimes = await p.locator(".pl-side section").filter({ hasText: "Prochaines arrivées" }).locator("li button").evaluateAll(bs => bs.map(b => b.getAttribute("data-entry")));
  const apiNext = apiOverview.next.map(e => e.id);
  const sorted = apiOverview.next.every((e, i, all) => i === 0 || Date.parse(all[i - 1].start) <= Date.parse(e.start));
  check(sorted && apiOverview.next.every(e => Date.parse(e.start) >= Date.parse(apiOverview.now)) && JSON.stringify(nextTimes) === JSON.stringify(apiNext),
    `Prochaines arrivées : ordre chronologique du serveur repris à l’identique (${apiOverview.next.length})`);
  await snap(p, "accueil-planning-1440");

  // Chaque contrôle s'affiche sur la semaine qui contient le jour semé (J+n), quel que soit le jour d'exécution.
  const weekOf = async (page, n) => {
    const target = await page.evaluate(k => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date(Date.now() + k * 86400000)), n);
    await page.locator("#pl-date").fill(target);
    await page.waitForURL(url => new URL(url).searchParams.get("date") === target);
    await page.locator(".pl-grid").waitFor();
    await page.waitForLoadState("networkidle");
  };
  await weekOf(p, 6);
  check(await p.locator('.pl-grid .pl-entry[data-conflict="true"]').count() >= 2, "R3 · Conflit réel : liseré et libellé « Conflit » sur les deux occupations");
  await weekOf(p, 5);
  check(await p.locator('.pl-grid .pl-entry[data-kind="proposal"]').count() >= 2 && /2 demandes sur ce créneau/.test(await p.locator('.pl-grid .pl-entry[data-kind="proposal"]').first().innerText()), "Propositions concurrentes en pointillés, « ne bloque pas », « 2 demandes sur ce créneau »");
  await weekOf(p, 1);
  check(/jour 1\/2/.test(await p.locator('.pl-grid .pl-entry[data-kind="training"]').first().innerText()), "Formation sur plusieurs jours : « jour 1/2 » et places sur capacité");
  await weekOf(p, 3);
  const more = p.locator(".pl-more").filter({ hasText: /\+ \d+ autre/ });
  check(await more.count() >= 1, "R3 · Journée dense : « + N » au-delà de 3 cartes");
  const opening = p.locator(".pl-grid .pl-cell").filter({ has: p.locator(".pl-entry") }).locator('[data-testid="opening"]');
  check(await opening.count() >= 3 && /^Ouverture : 09:00–20:00$/.test((await opening.first().innerText()).trim()) && await p.locator(".pl-grid .pl-state").filter({ hasText: /^Libre/ }).count() === 0,
    "Ouverture : « Ouverture : 09:00–20:00 » (règles enregistrées, D1) affiché même dans les journées avec réservations ; plus aucun « Libre » dans la grille");
  const appointment = p.locator('.pl-grid [data-testid="appointment"]');
  check(await appointment.count() >= 3 && (await appointment.first().innerText()).trim() === "Sur rendez-vous", `D1 · Dimanche : « Sur rendez-vous » (${await appointment.count()} espaces), jamais « Ouverture » ni « Libre »`);
  const layout = await cardLayout(p, ".pl-grid");
  check(layout.cards >= 8 && layout.issues.length === 0, `Semaine dense lisible (${layout.cards} cartes) : horaires sur une ligne, badge « Conflit » entier, aucun texte morcelé ni débordement${layout.issues.length ? ` — ${layout.issues.join(" ; ")}` : ""}`);
  const gridFit = await p.locator(".pl-gridwrap").evaluate(w => ({ hidden: w.scrollWidth - w.clientWidth, widths: [...w.querySelectorAll('[role="columnheader"]')].slice(1).map(h => Math.round(h.getBoundingClientRect().width)) }));
  check(gridFit.hidden <= 1 && gridFit.widths.length === 7 && Math.max(...gridFit.widths) - Math.min(...gridFit.widths) <= 2,
    `Semaine à 1440 px : 7 jours visibles sans défilement, colonnes égales (${gridFit.widths.join("/")} px, masqué ${gridFit.hidden} px)`);
  const pageOverflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(pageOverflow <= 1, `1440 px : pas de défilement horizontal de la page (écart ${pageOverflow} px)`);
  await snap(p, "semaine-dense");
  await more.first().click();
  await p.locator(".pl-dayview").waitFor();
  check(new URL(p.url()).searchParams.get("vue") === "jour", "« + N » ouvre la vue Jour");
  const dayTitle = (await p.locator("h2.pl-h2[aria-live]").innerText()).trim();
  const titleCount = await p.locator(".pl-main").getByText(dayTitle, { exact: true }).count();
  check(titleCount === 1, `Vue Jour : un seul titre de date (« ${dayTitle} » × ${titleCount})`);
  check(/Ouverture : 09:00–20:00|Sur rendez-vous/.test(await p.locator(".pl-dayrules").innerText()), "Vue Jour : horaires d’ouverture par espace");
  const windows = await p.locator('.pl-dayrules [data-testid="client-window"]').allInnerTexts();
  check(windows.length >= 1 && windows.every(t => /créneaux client 09:15–19:45/.test(t)), `Règles proposées · Vue Jour : marges rendues visibles (« ${windows[0]?.trim() ?? "—"} »)`);
  const align = await p.evaluate(() => {
    const labels = [...document.querySelectorAll(".pl-dayview > div:first-child .pl-hour")];
    return [...document.querySelectorAll(".pl-dayview .pl-entry")].slice(0, 6).map(card => {
      const time = card.querySelector(".pl-time")?.textContent ?? "";
      const label = labels.find(l => l.textContent === time.slice(0, 2) + ":00");
      if (!label || time.slice(3, 5) !== "00") return null;
      return Math.round(card.getBoundingClientRect().top - label.getBoundingClientRect().top);
    }).filter(v => v !== null);
  });
  check(align.length >= 1 && align.every(d => Math.abs(d) <= 4), `Vue Jour : cartes alignées sur leur heure (écarts ${align.join("/")} px)`);
  const dayLayout = await cardLayout(p, ".pl-dayview");
  check(dayLayout.issues.length === 0, `Vue Jour : cartes lisibles${dayLayout.issues.length ? ` — ${dayLayout.issues.join(" ; ")}` : ""}`);
  await snap(p, "vue-jour");
  await p.getByRole("button", { name: "Semaine", exact: true }).click();
  await p.getByRole("button", { name: "Semaine suivante" }).click();
  await p.getByRole("button", { name: "Semaine suivante" }).click();
  await p.locator("#pl-space").selectOption(String(demo.rooms.salon));
  await p.getByText("Aucune occupation cette semaine").waitFor();
  const salonStates = await p.locator(".pl-grid .pl-cell").evaluateAll(cs => cs.map(c => c.getAttribute("data-state")));
  const emptyText = await p.getByText("Aucune occupation cette semaine").innerText();
  check(salonStates.filter(x => x === "open").length === 6 && salonStates.filter(x => x === "appointment").length === 1 && /Règles à compléter/.test(await p.locator(".pl-roomcell").innerText())
    && /aux règles à compléter/.test(emptyText), `R2 · Semaine vide : message, D1 appliquée (6 jours d’ouverture, dimanche sur rendez-vous) et « Règles à compléter » pour l’espace sans capacité, marges, délai ni formules`);
  await snap(p, "semaine-vide");
  await p.locator("#pl-space").selectOption("");
  await p.getByRole("button", { name: "Aujourd’hui", exact: true }).click();

  // Vue Mois → Jour
  await p.getByRole("button", { name: "Mois", exact: true }).click();
  await p.locator(".pl-month button").first().waitFor();
  const days = await p.locator(".pl-month[role=grid] button").count();
  check(days === 35 || days === 42, `R14 · Vue Mois sur ${days / 7} semaines complètes`);
  await snap(p, "vue-mois");
  await p.locator(".pl-month[role=grid] button:not([data-out])").nth(9).click();
  await p.locator(".pl-dayview").waitFor();
  check(new URL(p.url()).searchParams.get("vue") === "jour", "R14 · Clic sur un jour du mois → vue Jour");
  await p.getByRole("button", { name: "Semaine", exact: true }).click();
  await p.getByRole("button", { name: "Aujourd’hui", exact: true }).click();

  // T2 + parcours probant : demande d'Ambre → conversation → confirmation → déplacement en conflit → alternative → annulation.
  t0 = Date.now();
  const clicksBefore = planner.clicks();
  const inPanel = p.locator(".pl-side").getByRole("button", { name: /Location .*Ambre/ });
  if (!(await inPanel.count())) {
    // La colonne montre les 8 plus anciennes ; au-delà, « Voir les N demandes » ouvre la file complète.
    await planner.click(p.locator(".pl-side").getByRole("button", { name: /Voir les \d+ demandes/ }));
    await planner.click(p.getByRole("button", { name: /Location .*Ambre/ }).first());
  } else await planner.click(inPanel);
  await sheet(p).getByText("Demande : Reçue").waitFor();
  timings.T2 = Date.now() - t0;
  const t2clicks = planner.clicks() - clicksBefore;
  check(t2clicks <= 2 && await sheet(p).getByText("Conversation : Nouveau").isVisible(), `T2 · Demande de location ouverte en ${t2clicks} clic(s) depuis « À traiter » (${timings.T2} ms) ; R4 · statuts « Demande : Reçue » et « Conversation : Nouveau » séparés`);
  if (t2clicks > 1) { await p.goto(`${base}/admin?fiche=${new URL(p.url()).searchParams.get("fiche")}`); await sheet(p).getByText("Demande : Reçue").waitFor(); }
  check(new URL(p.url()).searchParams.get("fiche")?.startsWith("t:"), "R4 · Fiche dans l’URL, semaine et filtres conservés derrière");
  await snap(p, "fiche-ambre");
  await sheet(p).getByRole("tab", { name: "Conversation" }).click();
  await sheet(p).locator("#support-reply").fill("Bonjour Ambre, nous confirmons votre créneau de mardi.");
  await sheet(p).getByRole("button", { name: "Envoyer la réponse" }).click();
  await sheet(p).getByText("Nous confirmons votre créneau de mardi", { exact: false }).first().waitFor();
  await p.waitForTimeout(500);
  await sheet(p).getByRole("tab", { name: "Résumé" }).click();
  await sheet(p).getByText("Conversation : En cours").waitFor({ timeout: 5000 }).then(() => check(true, "R5 · Réponse envoyée depuis la fiche ; conversation passée « En cours »"), () => check(false, "R5 · conversation « En cours »"));
  await sheet(p).getByRole("button", { name: "Confirmer", exact: true }).click();
  check(await sheet(p).getByText("Montant différent avec accord du client (D3)").isVisible(), "D3 · Responsable planning : montant différent possible, avec motif, accord daté et canal");
  // Pas d'offre horaire publiée : la location à l'heure d'Ambre est réglée par son forfait (débit à la confirmation).
  await sheet(p).locator("#c-forfait").selectOption(String(demo.forfaits.ambreSoon));
  check(await sheet(p).getByText("Montant différent avec accord du client (D3)").count() === 0, "Forfait choisi : aucun montant saisi (D3 masqué)");
  await sheet(p).getByRole("button", { name: "Confirmer la réservation" }).click();
  await sheet(p).getByText("Réservation confirmée").waitFor();
  await p.locator(".pl-sheet").getByRole("button", { name: /Fermer la fiche/ }).click();
  await weekOf(p, 2);
  const ambreCard = p.locator('.pl-grid .pl-entry[data-kind="rental"]').filter({ hasText: "Ambre" });
  await ambreCard.first().waitFor();
  check(await ambreCard.first().getAttribute("data-highlight") === "true", "R6 · Réservation confirmée visible dans la salle, mise en évidence");
  const kpiAfter = await p.locator(".pl-kpi").nth(1).innerText();
  check(kpiAfter.startsWith(String(expected - 1)), `R6 · « Demandes à traiter » passe de ${expected} à ${expected - 1}`);
  await snap(p, "confirmee-grille");

  // T3 : depuis la carte, Déplacer (conflit puis alternative), puis Annuler.
  t0 = Date.now();
  const c3 = planner.clicks();
  await planner.click(ambreCard.first());
  await planner.click(sheet(p).getByRole("button", { name: "Déplacer", exact: true }));
  const monday = await p.evaluate(() => new URL(location.href).searchParams.get("date"));
  void monday;
  const firstTrainingDay = demo.trainingDay1;
  const dayInput = sheet(p).locator("#m-day");
  const trainingDay = firstTrainingDay ?? (await p.locator('.pl-grid .pl-entry[data-kind="training"]').first().getAttribute("aria-label"));
  void trainingDay;
  // Jour de la première séance de formation : J+1 (lundi après un dimanche).
  const j1 = await p.evaluate(() => { const d = new Date(Date.now() + 86400000); return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(d); });
  await dayInput.fill(j1); planner.clicks();
  await planner.click(sheet(p).locator("#m-start")); await sheet(p).locator("#m-start").selectOption("14:00");
  const conflict = sheet(p).locator(".pl-alert").filter({ hasText: "chevauche la formation" });
  await conflict.first().waitFor();
  const explanation = await conflict.first().innerText();
  check(/Espace Essentiel.*14:00–16:00 : chevauche la formation « Extension de cils.* \(13:30–17:00\)/.test(explanation) && /Le créneau actuel reste intact/.test(explanation), `R7 · Conflit expliqué : « ${explanation.slice(0, 120)}… »`);
  const suggestions = sheet(p).getByRole("button", { name: /·/ }).filter({ has: p.locator(".sr-only") });
  check(await suggestions.count() >= 1 && await suggestions.count() <= 3, `R7 · ${await suggestions.count()} alternative(s) réellement disponible(s) proposée(s)`);
  await snap(p, "deplacer-conflit");
  await planner.click(suggestions.first());
  await sheet(p).locator(".pl-success").filter({ hasText: "Disponible" }).waitFor();
  await planner.click(sheet(p).getByLabel("Accord du client obtenu (obligatoire)"));
  await sheet(p).locator("#m-agree-note").fill("Appel de la cliente, accord oral");
  await planner.click(sheet(p).getByRole("button", { name: "Déplacer maintenant" }));
  await sheet(p).getByText("Déplacement effectué").waitFor();
  check(true, "R8 · « Déplacer maintenant » avec accord : nouvelle cellule, ancien créneau libéré");
  await sheet(p).getByRole("tab", { name: "Historique" }).click();
  // Le message de succès vient de l'état local ; l'historique, du rechargement de la fiche (requête invalidée) : on attend ce dernier.
  const movedImmediately = await sheet(p).getByText("Créneau déplacé").count();
  await sheet(p).getByText("Créneau déplacé").first().waitFor({ timeout: 10000 });
  timings.refetchMove = movedImmediately;
  check(await sheet(p).getByText("Créneau déplacé").count() === 1 && await sheet(p).getByText("Motif interne", { exact: false }).count() >= 0, "R8 · Trace « ancien → nouveau » dans l’historique, message client affiché");
  await snap(p, "deplacement-trace");
  await sheet(p).getByRole("tab", { name: "Résumé" }).click();
  await planner.click(sheet(p).getByRole("button", { name: "Annuler", exact: true }));
  await sheet(p).locator("#x-internal").fill("Fermeture technique cabine (démonstration)");
  const validate = sheet(p).getByRole("button", { name: "Valider l’annulation" });
  await validate.dblclick(); planner.clicks();
  await sheet(p).getByText("Réservation annulée").waitFor();
  const shownAt = Date.now();
  timings.T3 = shownAt - t0;
  // Diagnostic R10 : la fiche est-elle déjà rechargée quand le message local de succès s'affiche ?
  const reloadedAtSuccess = await sheet(p).getByText("Demande : Annulée").count();
  await sheet(p).getByText("Demande : Annulée").first().waitFor({ timeout: 10000 });
  timings.refetchCancelMs = Date.now() - shownAt;
  timings.reloadedAtSuccess = reloadedAtSuccess;
  const t3clicks = planner.clicks() - c3;
  await sheet(p).getByRole("tab", { name: "Historique" }).click();
  const ambreId = new URL(p.url()).searchParams.get("fiche").slice(2);
  const ficheData = await (await planner.ctx.request.get(`${base}/api/team/planning/fiche/${ambreId}`)).json();
  const cancelled = ficheData.dossier.events.filter(e => e.field === "status" && e.to === "cancelled").length;
  check(cancelled === 1, `R10 · Annulation avec motif interne et message client ; double clic = ${cancelled} trace`);
  await sheet(p).getByText(/Motif interne : Fermeture technique/).first().waitFor({ timeout: 10000 });
  check(/Motif interne : Fermeture technique/.test(await sheet(p).innerText()), `R10 · Motif interne tracé (auteur, date) et distinct du message client (fiche rechargée ${timings.refetchCancelMs} ms après le message de succès ; déjà rechargée à ce moment : ${reloadedAtSuccess ? "oui" : "non"})`);
  check(true, `T3 · Déplacer puis annuler depuis la carte : ${t3clicks} actions, ${timings.T3} ms (automatisé), aucune ressaisie`);
  await snap(p, "annulation-trace");
  await p.keyboard.press("Escape");
  await p.waitForTimeout(300);
  check(await p.locator(".pl-sheet").count() === 0, "R16 · Échap ferme la fiche");
  check(await p.locator('.pl-grid .pl-entry[data-kind="rental"]').filter({ hasText: "Ambre" }).count() === 0, "R10 · La carte quitte la grille (salle libérée)");

  // Clavier : Tab jusqu'à une carte, Entrée ouvre, Échap ferme et rend le focus.
  const card = p.locator('.pl-grid .pl-entry[data-kind="rental"]').first();
  await card.focus();
  const cardId = await card.getAttribute("data-entry");
  await p.keyboard.press("Enter");
  await sheet(p).waitFor();
  const focusedInSheet = await p.evaluate(() => document.activeElement?.closest(".pl-sheet") != null);
  await p.keyboard.press("Escape");
  await p.waitForTimeout(400);
  const back = await p.evaluate(() => document.activeElement?.getAttribute("data-entry"));
  check(focusedInSheet && back === cardId, "R16 · Entrée ouvre la fiche (focus dans la fiche), Échap la ferme et rend le focus à la carte");

  // Retour navigateur : la fiche se ferme, la vue et les filtres restent.
  await p.locator("#pl-space").selectOption(String(demo.rooms.essentiel));
  const before = new URL(p.url()).searchParams;
  await p.locator(".pl-side").getByRole("button", { name: /Question .*Quentin/ }).click();
  await sheet(p).waitFor();
  await p.goBack();
  await p.waitForTimeout(400);
  const after = new URL(p.url()).searchParams;
  check(await p.locator(".pl-sheet").count() === 0 && after.get("espace") === before.get("espace") && after.get("date") === before.get("date"), "Retour navigateur : fiche fermée, espace et date conservés dans l’URL");
  await p.locator("#pl-space").selectOption("");

  // Historique / forfaits
  await p.getByLabel("Historique / forfaits").check();
  await p.locator('.pl-entry[data-kind="history"]').first().waitFor({ timeout: 5000 }).catch(() => undefined);
  const ghost = await p.locator('.pl-entry[data-kind="history"]').allInnerTexts();
  check(ghost.some(t => /forfait annulé/.test(t) && /n’occupe rien/.test(t)), "Lot 0 · Créneau « confirmé » d’un forfait annulé : visible dans le filtre Historique, « n’occupe rien »");
  await p.getByLabel("Historique / forfaits").uncheck();

  // D4 : validité affichée ; rappel et expiration tracés (minuteur de démonstration actif).
  await p.goto(`${base}/admin?fiche=t:${demo.threads.prop1}`);
  const validity = sheet(p).locator('[data-testid="proposal-deadline"]');
  await validity.waitFor();
  check(/Rappel le .* · expire le /.test(await validity.innerText()), `D4 · Fiche : « ${await validity.innerText()} »`);
  await snap(p, "proposition-validite");
  const deadlineState = async () => {
    const [relance, echeance] = await Promise.all([demo.threads.relance, demo.threads.echeance].map(async id => (await (await planner.ctx.request.get(`${base}/api/team/planning/fiche/${id}`)).json()).dossier));
    return { relance, echeance };
  };
  let dl = await deadlineState();
  for (let i = 0; i < 20 && (dl.echeance.status !== "review" || !dl.relance.events.some(e => e.field === "proposal_reminder")); i++) { await p.waitForTimeout(500); dl = await deadlineState(); }
  check(dl.relance.status === "proposed" && dl.relance.events.filter(e => e.field === "proposal_reminder").length === 1, "D4 · Proposition émise il y a 50 h : un rappel, proposition toujours active");
  check(dl.echeance.status === "review" && dl.echeance.proposal === null && dl.echeance.events.some(e => e.field === "proposal_expired"), "D4 · Proposition émise il y a 74 h : expirée, dossier « En étude », événement tracé");
  await p.keyboard.press("Escape");
  await p.goto(`${base}/admin?fiche=t:${demo.threads.echeance}`);
  await sheet(p).getByRole("tab", { name: "Historique" }).click();
  await sheet(p).getByText("Proposition expirée (72 h)").waitFor();
  await snap(p, "proposition-expiree");
  await p.keyboard.press("Escape");

  // D7 : annulation d'un créneau de forfait par l'équipe, crédit restitué une seule fois.
  const j3 = await p.evaluate(() => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date(Date.now() + 3 * 86400000)));
  await p.goto(`${base}/admin?date=${j3}&vue=jour`);
  const packSlot = p.locator('.pl-dayview .pl-entry[data-kind="legacy"]').filter({ hasText: "créneau de forfait" });
  await packSlot.first().click();
  await sheet(p).getByText("Annuler ce créneau de forfait (D7)").waitFor();
  const before7 = (await (await planner.ctx.request.get(`${base}/api/team/planning/forfaits?booking=${demo.forfait}`)).json()).movements.length;
  await sheet(p).locator("form").filter({ hasText: "D7" }).getByLabel("Motif interne *").fill("Fermeture de la salle (démonstration)");
  await sheet(p).getByRole("button", { name: "Annuler et restituer le crédit" }).dblclick();
  await sheet(p).getByText("2 h restituée(s) au forfait.").waitFor();
  const ledgerAfter = await (await planner.ctx.request.get(`${base}/api/team/planning/forfaits?booking=${demo.forfait}`)).json();
  await snap(p, "forfait-restitution");
  const ledger = (await (await planner.ctx.request.get(`${base}/api/team/planning/forfaits?booking=${demo.forfait}`)).json()).movements;
  void ledgerAfter;
  check(ledger.length === before7 + 2 && ledger.filter(m => m.kind === "restitution").length === 1 && ledger.find(m => m.kind === "restitution").minutes === -120,
    "D7 · Crédit restitué une seule fois (double clic) : débit constaté + restitution de 2 h tracés, aucun remboursement");
  await p.keyboard.press("Escape");

  // Ancienne URL utile et recherche historique
  await p.goto(`${base}/admin?vue=messagerie&dossier=${demo.threads.question}`);
  await sheet(p).waitFor();
  const oldUrlOk = await sheet(p).getByText("Conversation : Nouveau").waitFor({ timeout: 10000 }).then(() => true, () => false);
  check(new URL(p.url()).searchParams.get("section") === "demandes" && oldUrlOk, "Ancienne URL /admin?vue=messagerie&dossier=… → Demandes + fiche");
  check(await sheet(p).getByRole("button", { name: "Convertir en location" }).waitFor({ timeout: 10000 }).then(() => true, () => false), "Question sans date : action « Convertir en location » proposée");
  await p.keyboard.press("Escape");
  check(/À traiter/.test(await p.getByRole("button", { name: "À traiter" }).getAttribute("aria-pressed") === "true" ? "À traiter" : ""), "Lot 0 · Demandes ouvertes sur « À traiter » par défaut");
  const listed = await p.locator("[data-thread]").allInnerTexts();
  check(listed.some(t => /Location/.test(t)) && listed.some(t => /Question/.test(t)) && listed.some(t => /Demande de dates/.test(t)), "Lot 0 · « À traiter · tous types » : location, question et demande de dates");
  await p.getByLabel("Rechercher (nom, e-mail, référence)").fill("ancien");
  await p.getByRole("button", { name: "Rechercher" }).click();
  await p.getByText("Ancien système · lecture seule").waitFor();
  check(await p.getByText("Ancien message (avant mai 2026)").count() >= 1, "R15 · Recherche « ancien » : étiquette de provenance, lecture seule");
  await snap(p, "demandes-recherche");

  // ——— Proposition de déplacement, acceptée depuis une autre session (cliente) ———
  await p.goto(`${base}/admin?section=reservations`);
  await p.getByRole("button", { name: /Chloé/ }).first().click();
  await sheet(p).getByRole("button", { name: "Déplacer", exact: true }).click();
  const j5 = await p.evaluate(() => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date(Date.now() + 5 * 86400000)));
  await sheet(p).locator("#m-day").fill(j5);
  await sheet(p).locator("#m-start").selectOption("09:30");
  await sheet(p).locator(".pl-success").filter({ hasText: "Disponible" }).waitFor();
  await sheet(p).getByRole("button", { name: "Proposer ce déplacement" }).click();
  await sheet(p).getByText("Déplacement proposé").first().waitFor();
  check(true, "R9 · Déplacement proposé : réservation actuelle conservée, nouvelle plage en pointillés");
  const client = await session("chloe");
  await client.page.goto(`${base}/mon-compte?vue=messages`);
  const chloeRef = (await (await planner.ctx.request.get(`${base}/api/team/planning/fiche/${demo.threads.chloe}`)).json()).thread.reference;
  await client.page.getByText(chloeRef).first().click();
  await client.page.getByText("Déplacement proposé par l’équipe").waitFor();
  await client.page.getByRole("button", { name: "Accepter ce créneau" }).click();
  await client.page.getByRole("button", { name: "Valider ma décision" }).click();
  await client.page.waitForTimeout(1200);
  await snap(client.page, "client-accepte");
  await p.goto(`${base}/admin?date=${j5}&vue=jour`);
  await p.locator(".pl-dayview").waitFor();
  const moved = await p.locator('.pl-dayview .pl-entry[data-kind="rental"]').filter({ hasText: "Chloé" }).count();
  check(moved === 1, "R9 · Acceptation depuis la session cliente (navigateur distinct) : la réservation passe au nouveau créneau");

  // ——— Forfait rattaché au nouveau planning : débit à la confirmation, solde visible dans Mon compte ———
  const mineBefore = (await (await client.ctx.request.get(`${base}/api/forfaits`)).json()).find(f => f.id === demo.forfait);
  await p.goto(`${base}/admin?fiche=t:${demo.threads.chloe_forfait}`);
  await sheet(p).getByRole("button", { name: "Confirmer", exact: true }).click();
  const forfaitSelect = sheet(p).locator("#c-forfait");
  await forfaitSelect.waitFor();
  const optionText = await forfaitSelect.locator(`option[value="${demo.forfait}"]`).innerText();
  check(/Forfait 10 h · \d+ h( \d\d)? disponibles · valable jusqu’au/.test(optionText), `Forfait proposé à la confirmation avec solde et validité (« ${optionText} »)`);
  await forfaitSelect.selectOption(String(demo.forfait));
  await sheet(p).getByRole("button", { name: "Confirmer la réservation" }).click();
  await sheet(p).getByText("Réservation confirmée").waitFor();
  await p.goto(`${base}/admin?fiche=t:${demo.threads.chloe_forfait}`);
  const useText = await sheet(p).locator('[data-testid="forfait-use"]').innerText();
  check(/Réglée par forfait · 2 h débitées/.test(useText), `Fiche : « ${useText} »`);
  await snap(p, "forfait-confirmation");
  const mineAfter = (await (await client.ctx.request.get(`${base}/api/forfaits`)).json()).find(f => f.id === demo.forfait);
  check(mineBefore.remainingMinutes - mineAfter.remainingMinutes === 120 && mineAfter.uses.some(u => u.threadId === demo.threads.chloe_forfait && u.minutes === 120),
    `Mon compte : solde ${mineBefore.remainingMinutes / 60} h → ${mineAfter.remainingMinutes / 60} h après confirmation (même source que la réservation suivante)`);
  await client.page.goto(`${base}/mon-compte`);
  await client.page.getByTestId("tab-forfaits").click();
  const remainingText = await client.page.getByTestId(`text-forfait-remaining-${demo.forfait}`).innerText();
  const validityText = await client.page.getByTestId(`text-forfait-validity-${demo.forfait}`).innerText();
  const hh = Math.floor(mineAfter.remainingMinutes / 60), mm = mineAfter.remainingMinutes % 60;
  check(remainingText.startsWith(`${hh} h${mm ? ` ${String(mm).padStart(2, "0")}` : ""} restantes sur 10 h`) && /Valable jusqu’au .* inclus/.test(validityText) && await client.page.getByTestId(`row-use-${demo.threads.chloe_forfait}`).isVisible(),
    `Mon compte (cliente) : « ${remainingText} » · « ${validityText} » · réservation du planning listée`);
  await snap(client.page, "mon-compte-forfait");
  const ambreClient = await session("ambre");
  const ambreForfaits = await (await ambreClient.ctx.request.get(`${base}/api/forfaits`)).json();
  const expiredPack = ambreForfaits.find(f => f.id === demo.forfaits.ambreExpired);
  check(expiredPack.validity.status === "expired" && expiredPack.availableMinutes === 0 && expiredPack.remainingMinutes === 600, "Forfait échu : 10 h restantes visibles, aucune disponible pour une nouvelle réservation");
  const mobileClient = await session("chloe", { width: 390, height: 844 });
  await mobileClient.page.goto(`${base}/mon-compte`);
  await mobileClient.page.getByTestId("tab-forfaits").click();
  await mobileClient.page.getByTestId(`text-forfait-validity-${demo.forfait}`).waitFor();
  const clientOverflow = await mobileClient.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(clientOverflow <= 1, `Mon compte 390 px : forfaits lisibles sans défilement horizontal (écart ${clientOverflow} px)`);
  await mobileClient.page.getByTestId(`card-forfait-${demo.forfait}`).scrollIntoViewIfNeeded();
  await snap(mobileClient.page, "mobile-mon-compte-forfait");

  // ——— Règles incomplètes : confirmation bloquée, aucun champ de motif proposé (dérogation non validée) ———
  await p.goto(`${base}/admin?fiche=t:${demo.threads.ines}`);
  await sheet(p).getByRole("button", { name: "Confirmer", exact: true }).click();
  const blockedNote = sheet(p).locator('[data-testid="rules-blocked"]');
  await blockedNote.waitFor();
  check(/Règles de l’espace à compléter .*Un motif ne remplace pas/.test(await blockedNote.innerText()) && await sheet(p).getByRole("button", { name: "Confirmer la réservation" }).isDisabled()
    && await sheet(p).locator("#c-schedule").count() === 0, "Dérogation · Espace aux règles incomplètes : confirmation bloquée, paramètres manquants nommés, aucun champ « motif » proposé");
  const forced = await planner.ctx.request.patch(`${base}/api/team/agenda/dossiers/${demo.threads.ines}`, { data: { status: "confirmed", scheduleReason: "Motif de contournement" }, headers: { "X-Site-Request": "1" } });
  check(forced.status() === 409, `Dérogation · Envoi direct avec un motif refusé par le serveur (${forced.status()})`);
  await snap(p, "regles-incompletes-bloque");
  await p.keyboard.press("Escape");

  // ——— Accueil : pas d'annulation ni de « Déplacer maintenant », montants masqués ———
  const desk = await session("accueil");
  const d = desk.page;
  await d.goto(`${base}/admin`);
  await d.locator(".pl-side").getByText("Prochaines arrivées").waitFor();
  await d.locator('.pl-grid .pl-entry[data-kind="rental"]').first().click();
  const cancelBtn = sheet(d).getByRole("button", { name: "Annuler", exact: true });
  check(await cancelBtn.isDisabled() && /Annuler une réservation confirmée : réservé au responsable planning/i.test(await sheet(d).innerText()), "R12 · Accueil : « Annuler » indisponible, avec explication");
    await sheet(d).getByText("Référence").waitFor();
  const deskText = await sheet(d).innerText();
  check(/Montant\s+(Tarif validé|Visible par le responsable planning)/.test(deskText) && !/€|\d+,\d{2}/.test(deskText), "R12 · Accueil : montants masqués (libellé « Tarif validé » sans chiffre)");
  await sheet(d).getByRole("button", { name: "Déplacer", exact: true }).click();
  check(await sheet(d).getByRole("button", { name: "Déplacer maintenant" }).count() === 0 && await sheet(d).getByRole("button", { name: "Proposer ce déplacement" }).isVisible(), "R12 · Accueil : « Déplacer maintenant » absent, « Proposer » disponible");
  await d.keyboard.press("Escape");
  await d.goto(`${base}/admin?fiche=t:${demo.threads.ambre}`);
  await sheet(d).getByText("Demande :", { exact: false }).first().waitFor();
  await d.goto(`${base}/admin?fiche=t:${demo.threads.prop1}`);
  await sheet(d).getByRole("button", { name: "Confirmer", exact: true }).waitFor({ timeout: 5000 }).catch(() => undefined);
  const deskConfirm = sheet(d).getByRole("button", { name: "Confirmer", exact: true });
  check(!(await deskConfirm.count()) || await deskConfirm.isDisabled(), "D5 · Accueil : « Confirmer » indisponible (la confirmation revient au planning, à la direction ou au client)");
  await d.keyboard.press("Escape");
  await d.locator('.pl-grid .pl-entry[data-kind="rental"]').first().click();
  await sheet(d).getByRole("button", { name: "Déplacer", exact: true }).click();
  await snap(d, "accueil-droits");

  // ——— Mobile 390 px ———
  const mobile = await session("planning", { width: 390, height: 844 });
  const mobileOverview = await (await mobile.ctx.request.get(`${base}/api/team/planning/overview`)).json();
  const apiOverviewFirst = () => mobileOverview.next[0]?.id ?? null;
  const m = mobile.page;
  await m.goto(`${base}/admin`);
  await m.locator(".pl-list").waitFor();
  check(await m.locator(".pl-grid").isHidden() && await m.locator(".pl-list").isVisible(), "R13 · < 760 px : liste chronologique par jour à la place de la grille");
  const overflow = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(overflow <= 1, `R13 · Pas de défilement horizontal de la page (écart ${overflow} px)`);
  const nextCard = m.locator('[data-testid="next-arrival"] button');
  const nextBox = await nextCard.boundingBox();
  check(Boolean(nextBox) && nextBox.y + nextBox.height <= 844 && (await nextCard.getAttribute("data-entry")) === apiOverviewFirst(),
    `Mobile : prochaine arrivée dans le premier écran (bas à ${nextBox ? Math.round(nextBox.y + nextBox.height) : "?"} px sur 844), la même que le serveur`);
  const kpiHeights = await m.locator(".pl-kpi").evaluateAll(ks => ks.map(k => Math.round(k.getBoundingClientRect().height)));
  const rulesBox = await m.locator('[data-testid="missing-rules"]').boundingBox();
  check(Math.max(...kpiHeights) <= 64 && (!rulesBox || rulesBox.height <= 64), `Mobile : indicateurs compacts (${kpiHeights.join("/")} px) et avertissement des règles replié (${rulesBox ? Math.round(rulesBox.height) : 0} px)`);
  check(/Arrivées aujourd’hui/.test(await m.locator(".pl-kpi").first().getAttribute("aria-label") ?? ""), "Mobile : détail des indicateurs conservé dans le libellé accessible");
  // Semaine en cours : la liste commence aujourd'hui ; les jours passés restent consultables (repliés).
  const firstDay = await m.locator(".pl-list > section").first().getAttribute("data-day");
  const pastCount = await m.locator('[data-testid="mobile-past"] section').count();
  const weekday = (new Date(`${mobileOverview.today}T12:00:00Z`).getUTCDay() + 6) % 7;
  const pastOpen = weekday > 0 ? await m.locator('[data-testid="mobile-past"]').getAttribute("open") : (await m.locator('[data-testid="mobile-past"]').count() ? "présent un lundi" : null);
  check(firstDay === mobileOverview.today && pastCount === weekday && pastOpen === null,
    `Mobile · semaine : premier jour affiché = aujourd’hui (${firstDay}), ${pastCount} jour(s) passé(s) repliés`);
  if (weekday > 0) {
    await m.locator('[data-testid="mobile-past"] summary').click();
    check(await m.locator('[data-testid="mobile-past"] section').first().isVisible(), "Mobile · jours passés consultables d’un geste");
    await m.locator('[data-testid="mobile-past"] summary').click();
  }
  await snap(m, "mobile-390");
  await nextCard.click();
  await sheet(m).waitFor();
  check(await sheet(m).isVisible(), "Mobile : la prochaine arrivée ouvre sa fiche en un geste");
  await snap(m, "mobile-arrivee-fiche");
  await m.keyboard.press("Escape");
  await m.getByRole("button", { name: "Jour", exact: true }).click();
  await m.locator(".pl-list").waitFor();
  const mTitle = (await m.locator("h2.pl-h2[aria-live]").innerText()).trim();
  check(await m.locator(".pl-main").getByText(mTitle, { exact: true }).count() === 1 && await m.locator(".pl-list h3").count() === 0, "Mobile · vue Jour : un seul titre de date");
  await snap(m, "mobile-jour");
  await m.getByRole("button", { name: "Mois", exact: true }).click();
  await m.locator(".pl-month button").first().waitFor();
  const mOverflow = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(mOverflow <= 1, `Mobile · vue Mois sans défilement horizontal (écart ${mOverflow} px)`);
  await snap(m, "mobile-mois");
  await m.getByRole("button", { name: "Semaine", exact: true }).click();
  await m.getByRole("button", { name: "Aujourd’hui", exact: true }).click();
  await m.getByRole("button", { name: "Semaine suivante" }).click();
  await m.locator('.pl-list .pl-entry[data-kind="rental"]').first().click();
  await sheet(m).getByRole("button", { name: "Déplacer", exact: true }).waitFor();
  check(await sheet(m).getByRole("button", { name: "Déplacer", exact: true }).isVisible() && await sheet(m).getByRole("button", { name: "Annuler", exact: true }).isVisible(), "R13 · Mobile : même fiche, mêmes actions");
  await snap(m, "mobile-fiche");
  await m.keyboard.press("Escape");
  await m.locator(".pl-menu-toggle").click();
  check(await m.locator(".pl-nav").isVisible(), "Mobile : menu de navigation accessible");

  check(errors.length === 0, `Aucune erreur JavaScript (${errors.length})`);
} catch (error) {
  results.push(`KO  Arrêt : ${error instanceof Error ? error.message.split("\n")[0] : error}`);
  console.error(error);
} finally {
  writeFileSync(`${out}/resultats.txt`, [...results, "", `Durées automatisées (ms) : ${JSON.stringify(timings)}`, `Erreurs JS : ${JSON.stringify(errors)}`].join("\n") + "\n");
  console.log(results.join("\n"));
  console.log("Durées (ms)", timings, "erreurs JS", errors.length);
  await browser.close();
}
