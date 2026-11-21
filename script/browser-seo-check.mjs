import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import WebSocket from "ws";

const origin = process.argv.slice(2).find(arg => /^https?:/.test(arg)) || `https://${process.env.REPLIT_DEV_DOMAIN}`;
const supportFixtureOnly = process.argv.includes("--support-fixture");
if (supportFixtureOnly && !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw new Error("Utiliser uniquement un aperçu local isolé.");
const profile = await mkdtemp(path.join(tmpdir(), "mbl-browser-"));
const browser = spawn("/repl/tools/bin/chromium", ["--headless", "--no-sandbox", "--disable-dev-shm-usage", "--remote-debugging-port=9222", `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore" });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket;
try {
  let targets;
  for (let i = 0; i < 60; i++) {
    try { targets = await (await fetch("http://127.0.0.1:9222/json/list")).json(); if (targets.length) break; } catch {}
    await pause(200);
  }
  assert.ok(targets?.length, "Chromium démarré");
  socket = new WebSocket(targets.find(t => t.type === "page").webSocketDebuggerUrl);
  await new Promise(resolve => socket.once("open", resolve));
  const pending = new Map();
  const errors = [];
  const hydrationErrors = [];
   const renderWarnings = [];
  let id = 0;
  socket.on("message", raw => {
    const message = JSON.parse(raw.toString());
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message)); else resolve(message.result);
    }
    if (message.method === "Runtime.exceptionThrown") errors.push(message.params.exceptionDetails.text);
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
    for (let i = 0; i < 60; i++) { if (await evaluate(expression)) return; await pause(200); }
    throw new Error(`Timeout : ${expression}`);
  };
  await command("Page.enable");
  await command("Runtime.enable");
  if (supportFixtureOnly) {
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
    await evaluate(`document.querySelector('[data-testid="button-reserve-training"]').click()`);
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
   const catalogueMode = new URL(signupHref, origin).pathname === "/contact";
   await evaluate(`document.querySelector('[data-testid="button-reserve-training"]').click()`);
   await waitFor(catalogueMode ? `location.pathname === '/contact'` : `location.pathname === '/reservation' || location.pathname === '/connexion'`);
   if (catalogueMode) assert.ok(new URL(signupHref, origin).searchParams.has("formation"), "La formation reste associée au contact");
  await pause(1000);
   snapshots.push({ label: catalogueMode ? "Mode catalogue : demande de formation vers Contact" : "Lien d’inscription intact, aucune réservation ni transaction effectuée", path: await evaluate("location.pathname") });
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
