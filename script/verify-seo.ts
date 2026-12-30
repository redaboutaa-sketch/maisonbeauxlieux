import assert from "node:assert/strict";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { PUBLIC_PAGES, PRIVATE_PAGES, publicPaths, SITE_URL, pageSeo } from "../shared/seo";
import { landingPages, landingSpaces } from "../shared/landing-pages";
import { LAUNCH_OFFER_KEY, launchOfferHidden } from "../shared/tarif";
import { trainingSearchNames, type PublicSeo } from "../shared/visibility";
import { ONLINE_PAYMENTS_ENABLED } from "../shared/payment-policy";
import type { SiteContent, Space, Training } from "../shared/schema";

const origin = process.argv[2] || `https://${process.env.REPLIT_DEV_DOMAIN}`;
const results: string[] = [];
const check = (value: unknown, label: string) => { assert.ok(value, label); results.push(label); };
const decode = (s: string) => s.replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const plain = (s: string) => decode(s.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
async function request(route: string, options?: RequestInit) {
  return fetch(new URL(route, origin), { ...options, signal: AbortSignal.timeout(30000) });
}
async function json<T>(route: string): Promise<T> {
  const res = await request(route);
  assert.equal(res.status, 200, route);
  return res.json();
}
const [spaces, trainings, content] = await Promise.all([
  json<Space[]>("/api/spaces"), json<Training[]>("/api/trainings"), json<SiteContent[]>("/api/content"),
]);
const seo = await json<PublicSeo>("/api/seo");
const launchHidden = launchOfferHidden(content.find(c => c.section === LAUNCH_OFFER_KEY.section && c.key === LAUNCH_OFFER_KEY.key)?.value);
const routes = [...publicPaths({ launch: launchHidden, parcours: !(await json<unknown>("/api/parcours")), models: !(await json<unknown>("/api/modeles")) }), ...spaces.map(s => `/espaces/${s.slug}`), ...trainings.map(t => `/formations/${t.slug}`),
  ...landingPages.filter(p => landingSpaces(p, spaces).length).map(p => p.path), ...(seo.articles.length ? ["/conseils", ...seo.articles.map(a => `/conseils/${a.slug}`)] : [])]
  .filter(p => !seo.pages.some(o => o.path === p && !o.indexable));
const sitemap = await (await request("/sitemap.xml")).text();
const listed = Array.from(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g), match => decode(match[1]));
check(sitemap.includes('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"'), "Sitemap : espace de noms XML");
assert.deepEqual(new Set(listed), new Set(routes.map(route => `${SITE_URL}${route}`)), "Sitemap aligné sur les routes et données actives");
check(listed.length === new Set(listed).size, "Sitemap : aucun doublon");
check(!sitemap.includes("<lastmod>"), "Pas de date de modification inventée");

const rows: { url: string; title: string; h1: string; canonical: string; status: number; indexable: boolean }[] = [];
const links = new Set<string>();
const titles = new Set<string>();
for (const route of routes) {
  const res = await request(route);
  const html = await res.text();
  const title = plain(/<title>([\s\S]*?)<\/title>/.exec(html)?.[1] || "");
  const h1s = Array.from(html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g), match => plain(match[1]));
  const canonical = decode(/<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"/.exec(html)?.[1] || "");
  const root = /<div id="root">([\s\S]*?)<script id="page-state"/.exec(html)?.[1] || "";
  check(res.status === 200, `${route} : HTTP 200`);
  check(h1s.length === 1, `${route} : un H1 dans le HTML initial`);
  check(root.length > 500 && !html.includes("<!--page-body-->"), `${route} : contenu React rendu côté serveur`);
  check(canonical === `${SITE_URL}${route}`, `${route} : canonical propre`);
  check(!titles.has(title) && title.length > 10, `${route} : title distinct`);
  check(/<meta name="description" content="[^"]{40,}"/.test(html), `${route} : description spécifique`);
  check(/<meta name="robots" content="index, follow"/.test(html), `${route} : indexable`);
  check(/<html lang="fr"/.test(html), `${route} : langue française`);
  check(res.headers.get("cache-control")?.includes("no-store"), `${route} : données SSR sans cache périmé`);
  check(!/\/images\/(?:hero-|section-)/.test(root), `${route} : aucun ancien visuel d’illustration`);
  check(!/fonts\.googleapis|fonts\.gstatic/.test(html), `${route} : polices hébergées sur le site`);
  check([...spaces.map(s => `/espaces/${s.slug}`), ...trainings.map(t => `/formations/${t.slug}`)].every(p => root.includes(`href="${p}"`)), `${route} : toutes les fiches reliées par le menu`);
  const scripts = Array.from(html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g));
  check(scripts.length === 1, `${route} : un seul graphe JSON-LD`);
  const schema = JSON.parse(scripts[0][1]);
  check(schema["@context"] === "https://schema.org", `${route} : JSON-LD analysable`);
  const ids = schema["@graph"].map((node: any) => node["@id"]);
  check(new Set(ids).size === ids.length, `${route} : identifiants JSON-LD uniques`);
  for (const node of schema["@graph"]) {
    if (node["@type"] === "FAQPage") {
      for (const question of node.mainEntity) {
        check(plain(root).includes(question.name), `${route} : question balisée réellement affichée`);
        check(plain(root).includes(plain(question.acceptedAnswer.text)), `${route} : réponse balisée présente dans le HTML`);
      }
    }
  }
  for (const match of root.matchAll(/<a\b[^>]*href="([^"]+)"/g)) {
    const href = decode(match[1]);
    if (href.startsWith("/") && !href.startsWith("//")) links.add(href);
  }
  for (const match of root.matchAll(/<img\b[^>]*src="([^"]+)"/g)) {
    const src = decode(match[1]);
    if (src.startsWith("/")) links.add(src);
  }
  titles.add(title);
  rows.push({ url: `${SITE_URL}${route}`, title, h1: h1s[0], canonical, status: res.status, indexable: true });
}
for (const route of Object.keys(PRIVATE_PAGES)) {
  const res = await request(route);
  const html = await res.text();
  check(res.status === 200 && res.headers.get("x-robots-tag")?.includes("noindex") && html.includes('content="noindex, nofollow"'), `${route} : noindex HTTP et HTML`);
  rows.push({ url: `${SITE_URL}${route}`, title: plain(/<title>([\s\S]*?)<\/title>/.exec(html)?.[1] || ""), h1: "Écran interactif non pré-rendu", canonical: `${SITE_URL}${route}`, status: res.status, indexable: false });
}
for (const route of ["/seo-page-inexistante", "/espaces/seo-inexistant", "/formations/seo-inexistante", "/images/seo-absente.png", "/api/seo-inexistant"]) {
  const res = await request(route);
  check(res.status === 404, `${route} : vraie réponse HTTP 404`);
}
const trailing = await request("/espaces/?test=1", { redirect: "manual" });
check(trailing.status === 308 && trailing.headers.get("location") === "/espaces?test=1", "Slash final : redirection permanente et paramètres conservés");
for (const href of links) {
  const res = await request(href, { method: "HEAD" });
  check(res.status >= 200 && res.status < 400, `Lien/asset interne valide : ${href}`);
}
for (const route of ["/api/admin/planning", "/api/bookings/my", "/api/documents"]) {
  check((await request(route)).status === 401, `${route} : authentification requise`);
}
check((await request("/api/bookings", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status === (ONLINE_PAYMENTS_ENABLED ? 401 : 503), ONLINE_PAYMENTS_ENABLED ? "Réservation impossible sans authentification" : "Nouvelle réservation désactivée en mode catalogue");
if (!ONLINE_PAYMENTS_ENABLED) {
  for (const [route, method] of [
    ["/api/payments/publishable-key", "GET"],
    ["/api/payments/create-checkout", "POST"],
    ["/api/payments/verify", "POST"],
    ["/api/stripe/webhook", "POST"],
  ]) {
    const res = await request(route, { method, ...(method === "POST" ? { headers: { "Content-Type": "application/json" }, body: "{}" } : {}) });
    check(res.status === 503 && (await res.json()).code === "ONLINE_PAYMENTS_DISABLED", `${route} : désactivé sans appel Stripe`);
  }
}
check((await request("/api/contact", { method: "POST", headers: { "Content-Type": "application/json", "X-Site-Request": "1" }, body: "{}" })).status === 400, "Formulaire contact invalide rejeté sans création de message");
for (const space of spaces) {
  const res = await request(`/api/simulateur?espace=${space.id}&duree=120&venues=3`);
  check(res.status === 200 && (await res.json()).options.length > 0, `${space.slug} : simulateur calculé par le serveur`);
}
const robots = await (await request("/robots.txt")).text();
check(robots.includes("User-agent: Googlebot") && robots.includes("User-agent: Bingbot") && robots.includes("User-agent: OAI-SearchBot"), "Robots : accès de recherche explicite");
check(robots.includes(`Sitemap: ${SITE_URL}/sitemap.xml`), "Robots : sitemap déclaré");
check((await request("/llms.txt")).status === 200 && (await request("/mcp-context.json")).status === 200, "Anciennes URL de découverte IA conservées");

// Exercise the production renderer with non-persistent changes. No DB writes.
const renderer = await import(pathToFileURL(path.resolve("dist/ssr/entry-server.js")).href);
await renderer.ready;
const baseQueries = [{ queryKey: ["/api/auth/me"], data: null }, { queryKey: ["/api/content"], data: content }];
if (spaces.length) {
  const changed = { ...spaces[0], halfDayPrice: "9876.54", name: "Vérification espace non persistée" };
  const output = renderer.renderPage(`/espaces/${changed.slug}`, [...baseQueries, { queryKey: ["/api/spaces", changed.slug], data: changed }]);
  check(decode(output.html).includes(Number(changed.halfDayPrice).toLocaleString("fr-FR")), "Production SSR : prix d’espace mis à jour sans génération statique");
  check(pageSeo(`/espaces/${changed.slug}`, { content, space: changed }).title.includes(changed.name), "Métadonnées espace synchronisées avec le nom réel");
}
if (trainings.length) {
  const changed = { ...trainings[0], price: "8765.43", priceOptions: [], title: "Vérification formation non persistée" };
  const output = renderer.renderPage(`/formations/${changed.slug}`, [...baseQueries, { queryKey: ["/api/trainings", changed.slug], data: changed }, { queryKey: ["/api/trainings", changed.slug, "sessions"], data: [] }]);
  check(decode(output.html).includes(Number(changed.price).toLocaleString("fr-FR")), "Production SSR : prix de formation mis à jour");
  // Sans nom de recherche choisi, le titre suit le catalogue ; avec un nom de recherche, celui-ci fait foi (modifiable dans l'administration).
  check(pageSeo("/formations/essai-non-publie", { content, training: { ...changed, slug: "essai-non-publie" } }).title.includes(changed.title), "Métadonnées formation synchronisées");
  const named = trainings.find(t => trainingSearchNames[t.slug]);
  if (named) check(pageSeo(`/formations/${named.slug}`, { content, training: named }).title.toLowerCase().includes(trainingSearchNames[named.slug].split(/[ :]/)[0].toLowerCase()), "Métadonnées formation : nom de recherche utilisé");
  const variants = { ...changed, priceOptions: [{ label: "Forfait 1", price: "690.00" }, { label: "Forfait 2", price: "850.00" }] };
  const variantOutput = renderer.renderPage(`/formations/${changed.slug}`, [...baseQueries, { queryKey: ["/api/trainings", changed.slug], data: variants }, { queryKey: ["/api/trainings", changed.slug, "sessions"], data: [] }]);
  check(decode(variantOutput.html).includes("850") && decode(variantOutput.html).includes("Deux forfaits possibles"), "Production SSR : les deux forfaits sont affichés");
  check(JSON.stringify(pageSeo(`/formations/${changed.slug}`, { content, training: variants })).includes('"850.00"'), "SEO : le deuxième forfait est présent dans les offres");
}
const changedContent = content.filter(item => !(item.section === "accueil" && item.key === "hero_heading"));
changedContent.push({ section: "accueil", key: "hero_heading", value: "Vérification CMS non persistée" } as SiteContent);
check(renderer.renderPage("/", [{ queryKey: ["/api/auth/me"], data: null }, { queryKey: ["/api/content"], data: changedContent }]).html.includes("Vérification CMS non persistée"), "Production SSR : mise à jour du CMS répercutée");
const builtTemplate = await readFile("dist/public/index.html", "utf-8");
check(builtTemplate.includes("<!--page-head-->") && builtTemplate.includes("<!--page-body-->") && builtTemplate.includes("<!--page-state-->"), "Build : points d’injection SSR conservés");
await mkdir("reports", { recursive: true });
await writeFile("reports/seo-inventory.json", JSON.stringify({ date: new Date().toISOString(), origin, rows, checks: results, publicPages: routes.length }, null, 2));
await writeFile("reports/seo-inventory.md", `# Inventaire SEO vérifié\n\n${new Date().toISOString()}\n\n| URL | Title | H1 initial | Canonical | HTTP | Indexable |\n|---|---|---|---|---|---|\n${rows.map(r => `| ${r.url} | ${r.title.replace(/\|/g, "\\|")} | ${r.h1} | ${r.canonical} | ${r.status} | ${r.indexable ? "Oui" : "Non"} |`).join("\n")}\n`);
console.log(`${results.length} vérifications réussies ; ${routes.length} pages publiques ; ${links.size} liens/assets uniques. Inventaire dans reports/. Aucune modification des données.`);
