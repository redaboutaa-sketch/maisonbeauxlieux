import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile, mkdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import WebSocket from "ws";

const origin = process.argv.slice(2).find(arg => /^https?:/.test(arg)) || `https://${process.env.REPLIT_DEV_DOMAIN}`;
const supportFixtureOnly = process.argv.includes("--support-fixture");
const agendaFixtureOnly = process.argv.includes("--agenda-fixture");
const reviewFixtureOnly = process.argv.includes("--review-fixture");
const indicatorsFixtureOnly = process.argv.includes("--indicators-fixture");
if ((supportFixtureOnly || agendaFixtureOnly || reviewFixtureOnly || indicatorsFixtureOnly) && !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw new Error("Utiliser uniquement un aperçu local isolé.");
const profile = await mkdtemp(path.join(tmpdir(), "mbl-browser-"));
const browser = spawn("/repl/tools/bin/chromium", ["--headless", "--no-sandbox", "--disable-dev-shm-usage", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore" });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket;
try {
  let targets;
  for (let i = 0; i < 60; i++) {
    try {
      const port = (await readFile(path.join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0];
      targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      if (targets.length) break;
    } catch {}
    await pause(200);
  }
  assert.ok(targets?.length, "Chromium démarré");
  socket = new WebSocket(targets.find(t => t.type === "page").webSocketDebuggerUrl);
  await new Promise(resolve => socket.once("open", resolve));
  const pending = new Map();
  const errors = [];
  const hydrationErrors = [];
   const renderWarnings = [];
  const externalHosts = new Set();
  let id = 0;
  socket.on("message", raw => {
    const message = JSON.parse(raw.toString());
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message)); else resolve(message.result);
    }
    if (message.method === "Runtime.exceptionThrown") errors.push(message.params.exceptionDetails.text);
    if (message.method === "Network.requestWillBeSent") {
      const url = new URL(message.params.request.url);
      if (/^https?:$/.test(url.protocol) && url.origin !== origin) externalHosts.add(url.hostname);
    }
    if (message.method === "Runtime.consoleAPICalled") {
      const text = message.params.args.map(a => a.value ?? a.description ?? "").join(" ");
      if (/hydration failed|did not match|server HTML was replaced|error #4(18|23|25)/i.test(text)) hydrationErrors.push(text);
       if (/Encountered two children with the same key|Invalid hook call/i.test(text)) renderWarnings.push(text);
    }
  });
  const command = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id;
    pending.set(requestId, { resolve, reject });
    socket.send(JSON.stringify({ id: requestId, method, params }));
  });
  const evaluate = async expression => {
    const result = await command("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  };
  const waitFor = async expression => {
    for (let i = 0; i < 60; i++) { if (await evaluate(`Boolean(${expression})`)) return; await pause(200); }
    throw new Error(`Timeout : ${expression}`);
  };
  await command("Page.enable");
  await command("Runtime.enable");
  if (indicatorsFixtureOnly) {
    const file = process.argv[process.argv.indexOf("--indicators-fixture") + 1];
    if (!file?.startsWith("/tmp/")) throw new Error("Compte synthétique uniquement.");
    const { adminEmail, password } = JSON.parse(await readFile(file, "utf8"));
    const readCount = () => evaluate(`fetch("/__fixture/size").then(r => r.json())`);
    const visit = async route => {
      await command("Page.navigate", { url: `${origin}${route}` });
      await waitFor(`location.pathname === ${JSON.stringify(route.split("?")[0])} && document.readyState === 'complete'`);
    };
    const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
    await command("Network.enable");
    await command("Emulation.setDeviceMetricsOverride", { width: 390, height: 960, deviceScaleFactor: 1, mobile: true });
    await visit("/contact");
    await waitFor(`document.querySelector('[data-testid="audience-refuse"]')`);
    const before = await readCount();
    await click('[data-testid="audience-refuse"]');
    await waitFor(`!document.querySelector('[data-testid="audience-refuse"]')`);
    await visit("/calendrier");
    assert.equal(await readCount(), before);
    assert.ok(!await evaluate(`document.querySelector('[data-testid="audience-refuse"]')`));
    await click('[data-testid="audience-preferences"]');
    await waitFor(`document.querySelector('[data-testid="audience-accept"]')`);
    await click('[data-testid="audience-accept"]');
    await waitFor(`fetch("/__fixture/size").then(r=>r.json()).then(n=>n>${before})`);
    await visit("/contact?test=sensitive-synthetic-query");
    await click('[data-testid="audience-preferences"]');
    await waitFor(`document.querySelector('[data-testid="audience-refuse"]')?.textContent.includes('Retirer')`);
    await click('[data-testid="audience-refuse"]');
    await waitFor(`!document.querySelector('[data-testid="audience-refuse"]')`);
    const withdrawn = await readCount();
    await visit("/donner-un-avis?token=synthetic-no-disclosure");
    await visit("/contact");
    assert.equal(await readCount(), withdrawn);
    assert.ok(![...externalHosts].some(host => /google-analytics|googletagmanager|doubleclick/.test(host)));
    assert.equal(await evaluate(`fetch('/api/auth/login',{method:'POST', headers:{'Content-Type':'application/json','X-Site-Request':'1'},
      body:JSON.stringify(${JSON.stringify({ email: adminEmail, password })})}).then(r=>r.status)`), 200);
    await visit("/admin");
    await waitFor(`document.querySelector('[data-testid="tab-admin-indicators"]')`);
    await evaluate(`document.querySelector('[data-testid="tab-admin-indicators"]').dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0}))`);
    await waitFor(`document.querySelector('[data-testid="download-indicators"]')`);
    assert.ok(await evaluate(`document.body.textContent.includes('Indicateurs métier') && document.body.textContent.includes('Parcours web mesuré')`));
    assert.ok(await evaluate(`document.documentElement.scrollWidth <= 391`), "pas de débordement du tableau de bord");
    const exported = await evaluate(`fetch(document.querySelector('[data-testid="download-indicators"]').href).then(r=>[r.status, r.headers.get('content-disposition')])`);
    assert.equal(exported[0], 200);
    assert.match(exported[1], /attachment/);
    assert.deepEqual(hydrationErrors, []);
    assert.deepEqual(errors, []);
    console.log("Navigateur : choix persistant, retrait, aucune balise GA4, tableau admin accessible sur mobile, export téléchargeable.");
  } else if (reviewFixtureOnly) {
    const fixtureFile = process.argv[process.argv.indexOf("--review-fixture") + 1];
    if (!fixtureFile?.startsWith("/tmp/")) throw new Error("Fichier d’invitation synthétique uniquement.");
    const { token, admin, password, room, training } = JSON.parse(await readFile(fixtureFile, "utf8"));
    const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
    const choose = (id, value) => evaluate(`(() => { const el=document.getElementById(${JSON.stringify(id)}); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(el,${JSON.stringify(value)}); el.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    const type = async (selector, text) => {
      await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
      await command("Input.insertText", { text });
    };
    const goto = async (route, selector) => {
      await command("Page.navigate", { url: `${origin}${route}` });
      await waitFor(`document.readyState === 'complete' && !!document.querySelector(${JSON.stringify(selector)})`);
      await pause(400);
    };
    const invitation = `/donner-un-avis#invitation=${token}`;
    const response = await fetch(`${origin}/donner-un-avis`);
    assert.match(response.headers.get("x-robots-tag"), /noindex/);
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
    await command("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, mobile: true, deviceScaleFactor: 1 });
    await goto(invitation, '[data-testid="review-form"]');
    assert.equal(await evaluate("location.hash"), "");
    assert.equal(await evaluate(`document.querySelector('form input[type="checkbox"]').checked`), false);
    await click('input[name="note"][value="2"]');
    await type("#review-comment", "Espace agréable, mais j’aurais préféré un meilleur éclairage.");
    await type("#review-name", "Camille");
    await type("#review-profession", "Esthéticienne");
    await click('form input[type="checkbox"]');
    await click('form button[type="submit"]');
    await waitFor(`!!document.querySelector('[data-testid="review-received"]')`);
    await goto("/temoignages", "h1");
    assert.match(await evaluate("document.body.innerText"), /Aucun témoignage publié/);
    await goto(invitation, '[role="alert"]');
    assert.match(await evaluate(`document.querySelector('[role="alert"]').innerText`), /déjà été utilisé/);
    await goto("/connexion", '[data-testid="input-login-email"]');
    await type('[data-testid="input-login-email"]', admin);
    await type('[data-testid="input-login-password"]', password);
    await click('[data-testid="button-login-submit"]');
    await waitFor(`location.pathname === '/mon-compte'`);
    await command("Emulation.setDeviceMetricsOverride", { width: 1360, height: 900, mobile: false, deviceScaleFactor: 1 });
    await goto("/admin", '[data-testid="tab-admin-reviews"]');
    await evaluate(`document.querySelector('[data-testid="tab-admin-reviews"]').dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0}))`);
    await waitFor(`!!document.getElementById('review-status')`);
    await choose("review-status", "pending");
    await waitFor(`document.body.innerText.includes('Camille')`);
    await evaluate(`Array.from(document.querySelectorAll('button')).find(b => b.innerText === 'Consulter l’original').click()`);
    await waitFor(`!!document.getElementById('review-action')`);
    await choose("review-action", "publish");
    await choose("review-reason", "policy");
    await click('section[aria-label="Détail de l’avis"] button[type="submit"]');
    await waitFor(`document.body.innerText.includes('Décision enregistrée')`);
    for (const route of ["/temoignages", `/espaces/${room}`, "/"]) {
      await goto(route, '[data-testid="public-review"]');
      assert.match(await evaluate(`document.querySelector('[data-testid="public-review"]').innerText`), /2 sur 5[\s\S]*Camille/);
      assert.ok(!(await (await fetch(`${origin}${route}`)).text()).includes("avis-navigateur@example.invalid"));
    }
    await goto(`/formations/${training}`, "h1");
    assert.equal(await evaluate(`document.querySelectorAll('[data-testid="public-review"]').length`), 0);
    const filtered = await fetch(`${origin}/temoignages?type=training`);
    assert.equal(filtered.headers.get("x-robots-tag"), "noindex, follow");
    assert.deepEqual(hydrationErrors, []);
    assert.deepEqual(errors, []);
    console.log("Navigateur : lien privé, collecte mobile, modération, rendu public contextualisé et absence de données privées.");
  } else if (agendaFixtureOnly) {
    const click = async selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
    const tab = async id => evaluate(`document.querySelector('[data-testid="${id}"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })) && true`);
    const field = async (id, value) => evaluate(`(() => {
      const el = document.getElementById(${JSON.stringify(id)});
      Object.getOwnPropertyDescriptor(el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', {bubbles: true}));
    })()`);
    const goto = async (route, selector) => {
      await command("Page.navigate", { url: `${origin}${route}` });
      await waitFor(`document.readyState === 'complete' && !!document.querySelector(${JSON.stringify(selector)})`);
      await pause(500);
    };
    const checkSubmit = page => waitFor(`document.querySelector('form button[type="submit"]') && !document.querySelector('form button[type="submit"]').disabled && document.body.innerText.includes(${JSON.stringify(page)})`);
    const submit = () => click("form button[type='submit']");
    const coordinates = async email => {
      await field("agenda-first", "Visiteur");
      await field("agenda-last", "Synthétique");
      await field("agenda-email", email);
      await field("agenda-phone", "0600000000");
    };
    await command("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await goto("/formations/agenda-fixture", '[data-testid="button-reserve-training"]');
    await click('[data-testid="button-reserve-training"]');
    await waitFor(`location.pathname === '/inscription-formation' && !!document.querySelector('#enroll-session')`);
    assert.ok(await evaluate(`document.getElementById('enroll-training').value !== ''`), "Formation préremplie");
    await waitFor(`document.querySelector('#enroll-session option[value="interest"]')`);
    await field("enroll-session", "interest");
    await field("enroll-variant", "Option B");
    await checkSubmit("Formation, variante et date");
    await submit();
    await waitFor(`document.getElementById('agenda-first')`);
    await coordinates("browser-training@example.invalid");
    await field("enroll-situation", "professional");
    await submit();
    await waitFor(`document.body.innerText.includes('850,00') && !!document.querySelector('#enroll-funding')`);
    await field("enroll-funding", "help");
    await submit();
    await waitFor(`document.querySelector('[data-testid="agenda-reference"]') && document.body.innerText.includes('ne vaut pas inscription')`);

    await goto("/espaces/salle-non-configuree", '[data-testid="button-reserve-space"]');
    await click('[data-testid="button-reserve-space"]');
    await waitFor(`location.pathname === '/reservation-espace' && document.getElementById('rental-space')?.value`);
    const day = new Date(Date.now() + 35 * 86_400_000).toISOString().slice(0, 10);
    await field("rental-start", `${day}T10:00`);
    await field("rental-end", `${day}T11:00`);
    await field("rental-formula", "hour");
    await field("rental-guests", "2");
    await submit();
    await waitFor(`document.getElementById('agenda-first')`);
    await coordinates("browser-rental@example.invalid");
    await field("rental-use", "Atelier test navigateur");
    await submit();
    await waitFor(`document.body.innerText.includes('Tarif à confirmer par l’équipe') && document.body.innerText.includes('Disponibilité à confirmer')`);
    await submit();
    await waitFor(`document.querySelector('[data-testid="agenda-reference"]') && document.body.innerText.includes('Aucun montant n’a été débité')`);
    assert.ok(await evaluate(`document.documentElement.scrollWidth <= innerWidth + 2`), "Demande lisible sur mobile");

    await goto("/calendrier", '#filter-calendar-training');
    await field("filter-calendar-training", "agenda-fixture");
    await waitFor(`location.search.includes('formation=agenda-fixture')`);
    await command("Emulation.setDeviceMetricsOverride", { width: 1260, height: 900, deviceScaleFactor: 1, mobile: false });
    await evaluate(`Array.from(document.querySelectorAll('button')).find(b => b.innerText === 'Vue mensuelle').click()`);
    await waitFor(`location.search.includes('vue=mois')`);
    assert.ok(await evaluate(`!!document.querySelector('ol[aria-label^="Sessions"]')`), "Vue mensuelle partageable");
    await goto("/connexion", '[data-testid="input-login-email"]');
    for (const [selector, text] of [['[data-testid="input-login-email"]', "admin-agenda@example.invalid"], ['[data-testid="input-login-password"]', "FixtureUser-A19-NotReal"]]) {
      await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
      await command("Input.insertText", { text });
    }
    await click('[data-testid="button-login-submit"]');
    await waitFor(`location.pathname === '/mon-compte'`);
    await goto("/admin", '[data-testid="tab-admin-agenda-dossiers"]');
    await tab("tab-admin-agenda-dossiers");
    await waitFor(`document.getElementById('agenda-admin-kind')`);
    await field("agenda-admin-kind", "rental");
    await waitFor(`document.body.innerText.includes('Visiteur Synthétique')`);
    await tab("tab-admin-agenda-planning");
    await waitFor(`document.body.innerText.includes('Planning partagé des espaces')`);
    await tab("tab-admin-sessions");
    await waitFor(`document.body.innerText.includes('Formation Agenda Fixture')`);
    assert.deepEqual(hydrationErrors, []);
    assert.deepEqual(errors, []);
    console.log("Navigateur : inscription en trois étapes, demande de location, filtres publics partageables et administration sur base isolée.");
  } else if (supportFixtureOnly) {
    const goto = async route => {
      await command("Page.navigate", { url: `${origin}${route}` });
      await waitFor(`document.readyState === 'complete' && !!document.querySelector('h1')`);
    };
    const input = async (testId, value) => {
      await evaluate(`document.querySelector('[data-testid="${testId}"]').focus()`);
      await command("Input.insertText", { text: value });
    };
    const signIn = async (email, password) => {
      await waitFor(`!!document.querySelector('[data-testid="input-login-email"]')`);
      await pause(500);
      await input("input-login-email", email);
      await input("input-login-password", password);
      await evaluate(`document.querySelector('[data-testid="button-login-submit"]').click()`);
    };
    const openThread = async () => {
      await waitFor(`Array.from(document.querySelectorAll('button')).some(button => /MB-[A-F0-9]{16}/.test(button.innerText))`);
      await evaluate(`Array.from(document.querySelectorAll('button')).find(button => /MB-[A-F0-9]{16}/.test(button.innerText)).click()`);
    };
    await command("Emulation.setDeviceMetricsOverride", { width: 390, height: 850, deviceScaleFactor: 1, mobile: true });
    await command("Page.navigate", { url: `${origin}/mon-compte?vue=messages` });
    await waitFor(`location.pathname === '/connexion' && location.search === '?vue=messages'`);
    await signIn("client@example.invalid", "SyntheticResetPassword-43");
    await waitFor(`location.pathname === '/mon-compte' && document.querySelector('[data-testid="tab-account-messages"]')?.getAttribute('aria-selected') === 'true'`);
    await openThread();
    await waitFor(`document.body.innerText.includes('La réponse de l’équipe a bien été enregistrée.')`);
    assert.equal(await evaluate(`document.body.innerText.includes('Cette note ne doit jamais être montrée au client.')`), false);
    assert.ok(await evaluate(`document.documentElement.scrollWidth <= innerWidth + 2`), "Pas de débordement sur mobile");
    await command("Network.clearBrowserCookies");
    await goto("/connexion?vue=equipe");
    await signIn("admin@example.invalid", "SyntheticTestPassword-24");
    await waitFor(`location.pathname === '/admin' && document.querySelector('[data-testid="tab-admin-inbox"]')?.getAttribute('aria-selected') === 'true'`);
    await openThread();
    await waitFor(`document.body.innerText.includes('Formation fixture')`);
    await waitFor(`Array.from(document.querySelectorAll('summary')).some(summary => summary.innerText.includes('Notes internes'))`);
    await evaluate(`Array.from(document.querySelectorAll('summary')).find(summary => summary.innerText.includes('Notes internes')).click()`);
    await waitFor(`document.body.innerText.includes('Cette note ne doit jamais être montrée au client.')`);
    await command("Network.clearBrowserCookies");
    await goto("/formations/formation-fixture");
    await waitFor(`!!document.querySelector('[data-testid="button-reserve-training"]')`);
    await evaluate(`Array.from(document.querySelectorAll('a')).find(a => a.innerText === 'Poser une question' && a.getAttribute('href')?.includes('formation=formation-fixture')).click()`);
    await waitFor(`location.pathname === '/contact' && document.body.innerText.includes('Votre question concerne')`);
    await input("input-contact-name", "Visiteur synthétique");
    await input("input-contact-email", "browser@example.invalid");
    await input("input-contact-message", "Vérification isolée : une question au sujet de cette formation.");
    await evaluate(`document.querySelector('[data-testid="button-send-contact"]').click()`);
    await waitFor(`!!document.querySelector('[data-testid="contact-reference"]')`);
    assert.match(await evaluate(`document.querySelector('[data-testid="contact-reference"]').innerText`), /^MB-[A-F0-9]{16}$/);
    assert.ok(await evaluate(`document.body.innerText.includes('L’envoi du code de suivi par e-mail n’est pas disponible')`));
    assert.deepEqual(hydrationErrors, []);
    assert.deepEqual(errors, []);
    console.log("Navigateur : demande contextualisée par un visiteur, connexion, bon onglet, accès mobile et confidentialité des notes.");
  } else if (process.argv.includes("--home-audit")) {
    const visitHome = async () => {
      await command("Page.navigate", { url: `${origin}/` });
      await waitFor(`location.pathname === '/' && document.readyState === 'complete' && document.querySelector('[data-testid="home-sessions"]')`);
      await evaluate("document.fonts.ready.then(() => true)");
    };
    for (const width of [360, 390, 768, 1024, 1280, 1440]) {
      await command("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width <= 768 });
      await visitHome();
      const geometry = await evaluate(`(() => {
        const card = name => document.querySelector('[data-testid="home-path-'+name+'"]');
        const vp = document.documentElement.clientWidth;
        const header = document.querySelector('[data-testid="navbar"]');
        const outside = [...header.querySelectorAll('a,button')].filter(el=>el.getClientRects().length).filter(el=>{const r=el.getBoundingClientRect();return r.left<0||r.right>vp+1}).map(el=>el.textContent.trim());
        const titleFont = getComputedStyle(card("formation").querySelector(".font-sans")).fontFamily;
        const sessionFont = getComputedStyle(document.querySelector("#home-sessions-title")).fontFamily;
        const stacked = card("formation").getBoundingClientRect().top < card("espace").getBoundingClientRect().top;
        return {vp, scrollWidth: document.documentElement.scrollWidth, outside, titleFont, sessionFont, stacked,
          desktop: Boolean(document.querySelector('[data-testid="nav-desktop"]').getClientRects().length),
          menus: document.querySelectorAll("[data-testid^='home-path-']").length};
      })()`);
      assert.ok(geometry.scrollWidth <= width + 1, `${width}px : ${JSON.stringify(geometry)}`);
      assert.deepEqual(geometry.outside, [], `${width}px : les liens de navigation restent visibles`);
      assert.match(geometry.titleFont, /Plus Jakarta Sans/);
      assert.equal(geometry.sessionFont, geometry.titleFont);
      assert.equal(geometry.stacked, width < 640);
      assert.equal(geometry.desktop, width >= 1440);
      assert.equal(geometry.menus, 2);
      await waitFor(`[...document.querySelectorAll('[data-testid^="home-path-"] img')].every(img=>img.complete&&img.naturalWidth>0)`);
    }
    await command("Emulation.setDeviceMetricsOverride", { width: 390, height: 700, deviceScaleFactor: 1, mobile: true });
    await visitHome();
    await evaluate(`document.querySelector('[data-testid="button-mobile-menu"]').click()`);
    await waitFor(`document.querySelector('[role="dialog"] [data-testid="link-mobile-follow"]')`);
    assert.equal(await evaluate(`document.querySelector('[data-testid="link-mobile-follow"]').getAttribute('href')`), "/mon-compte?vue=messages");
    assert.ok(await evaluate(`['auto','scroll'].includes(getComputedStyle(document.querySelector('[role="dialog"]')).overflowY)`));
    await command("Input.dispatchKeyEvent", { type: "keyDown", windowsVirtualKeyCode: 27, code: "Escape", key: "Escape" });
    await waitFor(`!document.querySelector('[role="dialog"]')`);
    assert.equal(await evaluate(`document.activeElement.getAttribute('data-testid')`), "button-mobile-menu");
    await evaluate(`document.querySelector('[data-testid="button-mobile-menu"]').click()`);
    await waitFor(`document.querySelector('[data-testid="link-mobile-follow"]')`);
    await evaluate(`document.querySelector('[data-testid="link-mobile-follow"]').click()`);
    await waitFor(`location.pathname === '/connexion' && new URLSearchParams(location.search).get('vue') === 'messages' && document.body.textContent.includes('Connectez-vous pour suivre votre demande')`);
    await visitHome();
    await evaluate(`document.querySelector('[data-testid="home-sessions-calendar"]').click()`);
    await waitFor(`location.pathname === '/calendrier' && document.querySelector('h1')?.textContent.includes('Calendrier')`);
    await visitHome();
    if (await evaluate(`!!document.querySelector('[data-testid="home-sessions-interest"]')`)) {
      await evaluate(`document.querySelector('[data-testid="home-sessions-interest"]').click()`);
      await waitFor(`location.pathname === '/inscription-formation' && document.querySelector('#enroll-training')`);
    }
    await visitHome();
    await evaluate(`document.querySelector('#faq summary').focus()`);
    assert.equal(await evaluate(`document.activeElement.tagName`), "SUMMARY");
    for (const type of ["keyDown", "keyUp"]) {
      await command("Input.dispatchKeyEvent", { type, windowsVirtualKeyCode: 32, code: "Space", key: " " });
    }
    await waitFor(`document.querySelector('#faq details').open`);
    assert.deepEqual(hydrationErrors, []);
    assert.deepEqual(renderWarnings, []);
    assert.deepEqual(errors, []);
    console.log("Accueil : 6 largeurs de 360 à 1440 px, liens du menu non coupés, 2 images chargées, suivi anonyme, calendrier, clavier et FAQ vérifiés.");
  } else if (process.argv.includes("--audit-network")) {
    await command("Network.enable");
    const paths = ["/", "/formations", "/espaces", "/contact"];
    const summary = [];
    for (const route of paths) {
      externalHosts.clear();
      const result = await command("Page.navigate", { url: `${origin}${route}` });
      assert.equal(result.errorText, undefined);
      await waitFor(`location.pathname === ${JSON.stringify(route)} && document.readyState === 'complete' && !!document.querySelector('h1')`);
      await pause(700);
      const tags = [...externalHosts].sort();
      assert.ok(!tags.some(host => /google-analytics|googletagmanager|doubleclick|matomo|plausible|hotjar|clarity\.ms/i.test(host)), `Mesure non consentie sur ${route}: ${tags}`);
      summary.push({ route, external: tags });
    }
    console.log(JSON.stringify(summary, null, 2));
  } else if (process.argv.includes("--responsive")) {
    for (const width of [360, 390, 768, 1440]) {
      await command("Emulation.setDeviceMetricsOverride", { width, height: 960, deviceScaleFactor: 1, mobile: width <= 768 });
      for (const route of ["/", "/espaces", "/espaces/espace-equilibre", "/formations", "/formations/lissage-bresilien-botox-capillaire", "/calendrier", "/inscription-formation", "/reservation-espace", "/contact", "/temoignages"]) {
        await command("Page.navigate", { url: `${origin}${route}` });
        await waitFor(`location.pathname === ${JSON.stringify(route)} && document.readyState === 'complete' && !!document.querySelector('h1')`);
        const layout = await evaluate(`({width: innerWidth, viewport: document.documentElement.clientWidth, document: document.documentElement.scrollWidth,
          h1: document.querySelector('h1').textContent.trim()})`);
        assert.ok(layout.viewport <= width && layout.viewport >= width - 20, `${route} : largeur visible, barre de défilement comprise`);
        if (layout.document > width + 1) console.error(await evaluate(`[...document.querySelectorAll('body *')].filter(e=>e.children.length===0 && e.getBoundingClientRect().right > document.documentElement.clientWidth+1).slice(0,10).map(e=>[e.tagName,e.className,e.textContent?.slice(0,50)])`));
        assert.ok(layout.document <= width + 1, `${route} à ${width}px : ${JSON.stringify(layout)}`);
        assert.ok(layout.h1);
      }
    }
    await command("Page.navigate", { url: `${origin}/contact` });
    await waitFor(`location.pathname === '/contact' && document.readyState === 'complete'`);
    await command("Input.dispatchKeyEvent", { type: "keyDown", windowsVirtualKeyCode: 9, code: "Tab", key: "Tab" });
    await command("Input.dispatchKeyEvent", { type: "keyUp", windowsVirtualKeyCode: 9, code: "Tab", key: "Tab" });
    assert.equal(await evaluate(`document.activeElement.textContent.trim()`), "Aller au contenu principal");
    await command("Input.dispatchKeyEvent", { type: "keyDown", windowsVirtualKeyCode: 13, code: "Enter", key: "Enter" });
    assert.equal(await evaluate(`document.activeElement.id`), "contenu-principal");
    assert.deepEqual(hydrationErrors, []);
    assert.deepEqual(renderWarnings, []);
    assert.deepEqual(errors, []);
    console.log("40 écrans contrôlés à 360, 390, 768 et 1440 px ; lien d’accès direct fonctionnel au clavier.");
  } else if (process.argv.includes("--measure")) {
    await command("Network.enable");
    await command("Network.setCacheDisabled", { cacheDisabled: true });
    await command("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await command("Page.addScriptToEvaluateOnNewDocument", { source: `
      window.__lab = {lcp: null, cls: 0};
      new PerformanceObserver(list => { for (const e of list.getEntries()) window.__lab.lcp = e.startTime; }).observe({type:'largest-contentful-paint', buffered:true});
      new PerformanceObserver(list => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__lab.cls += e.value; }).observe({type:'layout-shift', buffered:true});
    ` });
    const measurements = [];
    for (const route of ["/", "/espaces", "/formations"]) {
      await command("Page.navigate", { url: `${origin}${route}` });
      await waitFor(`location.pathname === ${JSON.stringify(route)} && document.readyState === 'complete' && !!document.querySelector('h1')`);
      await pause(3000);
      measurements.push(await evaluate(`({
        url: location.href, title: document.title,
        canonical: document.querySelector('link[rel="canonical"]')?.href,
        h1: document.querySelector('h1')?.textContent.trim(),
        lcpMs: window.__lab.lcp, cls: window.__lab.cls,
        ttfbMs: performance.getEntriesByType('navigation')[0].responseStart,
        htmlBytes: performance.getEntriesByType('navigation')[0].decodedBodySize
      })`));
    }
    await mkdir("reports", { recursive: true });
    const label = origin === "https://maisonbeauxlieux.com" ? "before" : "after-dev";
    await writeFile(`reports/performance-${label}.json`, JSON.stringify({ date: new Date().toISOString(), viewport: "390×844", runs: 1, cache: "disabled", throttling: "none", measurements, limitations: "Mesures de laboratoire ponctuelles, pas CrUX. Avant : site publié. Après : développement Vite, pas une comparaison des versions de production. INP non mesuré." }, null, 2));
    console.log(JSON.stringify({ label, measurements }, null, 2));
  } else {
  const snapshots = [];
  const inspect = async label => {
    const result = await evaluate(`({
      path: location.pathname,
      title: document.title,
      canonical: document.querySelector('link[rel="canonical"]')?.href,
      h1: [...document.querySelectorAll('h1')].map(e => e.textContent.trim()),
      schemas: document.querySelectorAll('script[type="application/ld+json"]').length,
      width: innerWidth, scrollWidth: document.documentElement.scrollWidth
    })`);
    snapshots.push({ label, ...result });
    assert.equal(result.schemas, 1);
    if (result.scrollWidth > result.width + 1) {
      console.log(result, await evaluate(`[...document.querySelectorAll('body *')].filter(e => e.children.length === 0 && e.getBoundingClientRect().right > innerWidth + 1).map(e => ({tag: e.tagName, cls: e.className, right: e.getBoundingClientRect().right, text: e.textContent?.slice(0,60)})).slice(0,12)`));
    }
    assert.ok(result.scrollWidth <= result.width + 1, `${label} sans débordement horizontal`);
    return result;
  };
  await command("Page.navigate", { url: `${origin}/espaces` });
  await waitFor(`document.readyState === 'complete' && !!document.querySelector('[data-testid="grid-spaces"] a')`);
  await pause(1000);
  const initial = await inspect("Espaces après hydratation");
  assert.equal(initial.h1.length, 1);
  assert.equal(initial.canonical, "https://maisonbeauxlieux.com/espaces");

  await evaluate(`document.querySelector('[data-testid="link-nav-formations"]').click()`);
  await waitFor(`location.pathname === '/formations' && !!document.querySelector('[data-testid="grid-trainings"] a') && document.title.includes('Formations esthétiques')`);
  assert.equal((await inspect("Navigation interne vers formations")).canonical, "https://maisonbeauxlieux.com/formations");
  await evaluate(`document.querySelector('a[href^="/formations/"]').click()`);
  await waitFor(`location.pathname.startsWith('/formations/') && !!document.querySelector('[data-testid="text-training-detail-title"]') && document.title.startsWith('Formation ')`);
  const detail = await inspect("Fiche formation après navigation");
  assert.equal(detail.canonical, `https://maisonbeauxlieux.com${detail.path}`);
  assert.equal(detail.h1.length, 1);
  await evaluate(`document.querySelector('details summary').click()`);
  assert.ok(await evaluate(`document.querySelector('details').open`), "FAQ utilisable");
   const signupHref = await evaluate(`document.querySelector('[data-testid="button-reserve-training"]').closest('a').getAttribute('href')`);
   const catalogueMode = new URL(signupHref, origin).pathname === "/inscription-formation";
   await evaluate(`document.querySelector('[data-testid="button-reserve-training"]').click()`);
   await waitFor(catalogueMode ? `location.pathname === '/inscription-formation'` : `location.pathname === '/reservation' || location.pathname === '/connexion'`);
   if (catalogueMode) assert.ok(new URL(signupHref, origin).searchParams.has("formation"), "La formation reste associée au contact");
  await pause(1000);
   snapshots.push({ label: catalogueMode ? "Demande de formation préremplie sans paiement" : "Lien d’inscription intact, aucune réservation ni transaction effectuée", path: await evaluate("location.pathname") });
   if (catalogueMode) {
     for (const route of ["/reservation?type=formation&trainingId=1", "/paiement?bookingId=1", "/paiement-succes?bookingId=1&session_id=test"]) {
       await command("Page.navigate", { url: `${origin}${route}` });
       await waitFor(`document.readyState === 'complete' && !!document.querySelector('[data-testid="online-booking-unavailable"]')`);
       assert.equal(await evaluate(`document.querySelectorAll('form, [data-testid="button-proceed-payment"]').length`), 0);
       snapshots.push({ label: `Mode catalogue : ${route} sans formulaire ni paiement`, path: await evaluate("location.pathname") });
     }
   }

  await command("Page.navigate", { url: `${origin}/contact` });
  await waitFor(`document.readyState === 'complete' && !!document.querySelector('[data-testid="button-send-contact"]')`);
  await waitFor(`(() => {
    if (document.querySelector('form .text-destructive')) return true;
    document.querySelector('[data-testid="button-send-contact"]')?.click();
    return false;
  })()`);
  snapshots.push({ label: "Contact : validation client du formulaire vide, sans envoi de message", passed: true });

  await command("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  for (const route of ["/", "/espaces", "/formations", "/contact"]) {
    await command("Page.navigate", { url: `${origin}${route}` });
    await waitFor(`!!document.querySelector('h1') && document.readyState === 'complete'`);
    await pause(500);
    assert.equal((await inspect(`Mobile ${route}`)).h1.length, 1);
  }
  assert.deepEqual(hydrationErrors, [], "Aucune erreur d’hydratation");
   assert.deepEqual(renderWarnings, [], "Aucun avertissement de clés dupliquées ou de hooks");
  assert.deepEqual(errors, [], "Aucune exception JavaScript");
  await mkdir("reports", { recursive: true });
   await writeFile("reports/browser-checks.json", JSON.stringify({ date: new Date().toISOString(), origin, snapshots, hydrationErrors, renderWarnings, errors, limitations: "Navigateur anonyme. Pas de paiement, de réservation enregistrée ni de vérification des écrans signés." }, null, 2));
  console.log("Contrôles navigateur réussis : hydratation, navigation/metadonnées, FAQ, lien d’inscription, validation contact, mobile. Aucun envoi ni paiement.");
  }
} finally {
  socket?.send(JSON.stringify({ id: 999999, method: "Browser.close" }));
  await pause(200);
  socket?.close();
  browser.kill("SIGTERM");
  await pause(300);
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}
