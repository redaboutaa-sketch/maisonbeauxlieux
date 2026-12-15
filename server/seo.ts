import type { Express, Request, Response } from "express";
import { storage } from "./storage";
import { pageSeo, PUBLIC_PAGES, PRIVATE_PAGES, SITE_URL, normalizePath, safeJson, contentValue } from "../shared/seo";
import { yyyyMm, monthKey, calendarFilterKeys, shortSpaceName } from "../shared/agenda";
import { publicSessions } from "./agenda/sessions";
import { validLocal } from "./agenda/rooms";
import { reviewApiKey, reviewPageLocation } from "../shared/reviews";
import { publicReviews } from "./reviews/service";
import type { SeoData } from "../shared/seo";
import { LAUNCH_OFFER_KEY, launchOfferHidden } from "../shared/tarif";

export type RenderModule = {
  renderPage: (url: string, queries: { queryKey: string[]; data: unknown }[]) => { html: string; state: unknown };
};

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function registerSeoRoutes(app: Express) {
  app.use((req, res, next) => {
    if (process.env.NODE_ENV === "production" && (req.hostname === "www.maisonbeauxlieux.com" || (req.hostname === "maisonbeauxlieux.com" && !req.secure))) {
      return res.redirect(308, `${SITE_URL}${req.originalUrl}`);
    }
    next();
  });
  app.get("/index.html", (_req, res) => res.redirect(308, "/"));
  app.get("/sitemap.xml", async (_req, res, next) => {
    try {
      const [spaces, trainings, content] = await Promise.all([storage.getSpaces(), storage.getTrainings(), storage.getSiteContent()]);
      const launchHidden = launchOfferHidden(content.find(c => c.section === LAUNCH_OFFER_KEY.section && c.key === LAUNCH_OFFER_KEY.key)?.value);
      const paths = [...Object.keys(PUBLIC_PAGES).filter(p => !(launchHidden && p === "/offre-lancement")), ...spaces.map(s => `/espaces/${s.slug}`), ...trainings.map(t => `/formations/${t.slug}`)];
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${Array.from(new Set(paths)).map(path => `  <url><loc>${escapeHtml(`${SITE_URL}${path}`)}</loc></url>`).join("\n")}\n</urlset>\n`;
      // No lastmod: createdAt does not prove when pricing/programs last changed.
      res.set("Cache-Control", "no-cache").type("application/xml").send(xml);
    } catch (error) {
      next(error);
    }
  });
  // Maintain the existing optional discovery URLs from real, current content.
  // Neither file is a prerequisite for Google or AI-search indexing.
  app.get("/llms.txt", async (_req, res, next) => {
    try {
      const data = { content: await storage.getSiteContent() };
      const text = `# Maison Beauxlieux\n\n> Coworking beauté et formations esthétiques à Vendeville, près de Lille.\n\n## Localisation\n${contentValue(data, "contact", "address", "21 Bis Rue de Faches, 59175 Vendeville")}\n\n## Pages publiques\n${Object.entries(PUBLIC_PAGES).map(([path, page]) => `- [${page.label}](${SITE_URL}${path}): ${page.description}`).join("\n")}\n\n## Informations à consulter\nLes prix, équipements, programmes et sessions à jour sont publiés dans les fiches et le catalogue. Un financement doit être confirmé pour la formation et la situation concernées.\n\n[Sitemap](${SITE_URL}/sitemap.xml)\n`;
      res.set("Cache-Control", "no-cache").type("text/plain").send(text);
    } catch (error) { next(error); }
  });
  app.get("/mcp-context.json", async (_req, res, next) => {
    try {
      const [content, spaces, trainings] = await Promise.all([storage.getSiteContent(), storage.getSpaces(), storage.getTrainings()]);
      const data = { content };
      res.set("Cache-Control", "no-cache").json({
        name: "Maison Beauxlieux", url: SITE_URL, language: "fr",
        description: "Coworking beauté et formations esthétiques à Vendeville, près de Lille.",
        location: { address: contentValue(data, "contact", "address", "21 Bis Rue de Faches, 59175 Vendeville") },
        contact: { phone: contentValue(data, "contact", "phone", "03.20.16.09.15"), email: contentValue(data, "contact", "email", "maison.beauxlieux@gmail.com") },
        spaces: spaces.map(s => ({ name: shortSpaceName(s.name), url: `${SITE_URL}/espaces/${s.slug}` })),
        trainings: trainings.map(t => ({ title: t.title, url: `${SITE_URL}/formations/${t.slug}` })),
        importantPages: Object.entries(PUBLIC_PAGES).map(([path, page]) => ({ path, label: page.label })),
        note: "Document descriptif public, pas un serveur MCP. Consulter les fiches actuelles et confirmer les conditions de financement auprès de l’équipe.",
      });
    } catch (error) { next(error); }
  });
}

export async function respondWithPage(req: Request, res: Response, template: string, loadRenderer: () => Promise<RenderModule>) {
  // Express removes the matched mount prefix from req.path in wildcard app.use.
  // originalUrl retains the actual page, including on /espaces and /formations.
  const requestedPath = req.originalUrl.split("?")[0] || "/";
  const path = normalizePath(requestedPath);
  const privatePage = Object.hasOwn(PRIVATE_PAGES, path);
  if (privatePage) res.set("Referrer-Policy", "no-referrer");
  const staticPage = Object.hasOwn(PUBLIC_PAGES, path);
  const spaceSlug = /^\/espaces\/([^/]+)$/.exec(path)?.[1];
  const trainingSlug = /^\/formations\/([^/]+)$/.exec(path)?.[1];
  if (requestedPath !== path && (privatePage || staticPage || spaceSlug || trainingSlug)) {
    const search = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
    return res.redirect(308, `${path}${search}`);
  }
  if (/\.[a-z0-9]+$/i.test(path) || path.startsWith("/assets/") || path.startsWith("/images/")) {
    return res.status(404).set("X-Robots-Tag", "noindex").type("text/plain").send("Fichier non trouvé");
  }
  const data: SeoData = {};
  const queries: { queryKey: string[]; data: unknown }[] = [];
  const params = new URL(req.originalUrl, SITE_URL).searchParams;
  if (!privatePage) {
    data.content = await storage.getSiteContent();
    queries.push({ queryKey: ["/api/content"], data: data.content });
    if (path === "/" || path === "/espaces" || path === "/tarifs") {
      queries.push({ queryKey: ["/api/spaces"], data: await storage.getSpaces() });
    }
    if (path === "/espaces" || path === "/tarifs" || spaceSlug) {
      // Grille servie, rendue côté serveur : mêmes prix et durées que l'application, sans attendre le navigateur.
      const { publicTarifs } = await import("./tarif/grid");
      data.tarifs = await publicTarifs().catch(() => null);
      if (data.tarifs) queries.push({ queryKey: ["/api/tarifs"], data: data.tarifs });
    }
    if (path === "/formations" || path === "/tarifs" || path === "/calendrier") {
      data.trainings = await storage.getTrainings();
      queries.push({ queryKey: ["/api/trainings"], data: data.trainings });
    } else if (path === "/") {
      // Liste des fiches pour les liens de l'accueil ; pas dans `data` pour ne pas modifier le SEO de l'accueil.
      queries.push({ queryKey: ["/api/trainings"], data: await storage.getTrainings() });
    }
    if (path === "/formations" || path === "/" || path === "/calendrier") {
      const upcoming = await publicSessions();
      queries.push({ queryKey: ["/api/agenda/calendar?upcoming=1"], data: upcoming });
      if (path === "/calendrier") data.sessions = upcoming;
    }
    if (path === "/") {
      queries.push({ queryKey: [reviewApiKey(undefined, undefined, 0, true)], data: await publicReviews({ page: 0, excerpt: "1" }) });
    }
    if (path === "/temoignages") {
      const scope = reviewPageLocation(params);
      queries.push({ queryKey: [reviewApiKey(scope.kind, undefined, scope.page)], data: await publicReviews(scope) });
    }
    if (path === "/calendrier") {
      const month = monthKey.safeParse(params.get("mois"));
      const date = month.success ? month.data : yyyyMm();
      const slug = params.get("formation") || undefined;
      const availability = params.get("disponibilite") || undefined;
      if ((!slug || /^[a-z0-9-]{1,100}$/.test(slug)) && (!availability || ["open", "waitlist", "closed", "cancelled"].includes(availability))) {
        const next = new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5)), 1)).toISOString().slice(0, 10);
        const key = new URLSearchParams({ month: date, ...(slug ? { training: slug } : {}), ...(availability ? { availability } : {}) });
        queries.push({ queryKey: [`/api/agenda/calendar?${key}`], data: await publicSessions({
          slug, availability, from: validLocal(`${date}-01T00:00`), to: validLocal(`${next}T00:00`),
        }) });
      }
    }
    if (spaceSlug) {
      const space = await storage.getSpaceBySlug(spaceSlug);
      data.space = space?.isActive ? space : null;
      queries.push({ queryKey: ["/api/spaces", spaceSlug], data: data.space });
      if (data.space) queries.push({ queryKey: [reviewApiKey("rental", data.space.id, 0, true)],
        data: await publicReviews({ kind: "rental", item: data.space.id, page: 0, excerpt: "1" }) });
    }
    if (trainingSlug) {
      const training = await storage.getTrainingBySlug(trainingSlug);
      data.training = training?.isActive ? training : null;
      queries.push({ queryKey: ["/api/trainings", trainingSlug], data: data.training });
      if (data.training) {
        data.sessions = await publicSessions({ id: data.training.id });
        queries.push({ queryKey: [`/api/agenda/training/${data.training.id}`], data: data.sessions });
        queries.push({ queryKey: [reviewApiKey("training", data.training.id, 0, true)],
          data: await publicReviews({ kind: "training", item: data.training.id, page: 0, excerpt: "1" }) });
      }
    }
    let user = null;
    if (req.session?.userId) {
      const row = await storage.getUser(req.session.userId);
      if (row) {
        user = { id: row.id, firstName: row.firstName, lastName: row.lastName, email: row.email, role: row.role, phone: row.phone, createdAt: row.createdAt };
      }
    }
    queries.push({ queryKey: ["/api/auth/me"], data: user });
  }
  const seo = pageSeo(path, data);
  const filteredPage = (path === "/calendrier" && calendarFilterKeys.some(param => params.has(param))) ||
    (path === "/temoignages" && (params.has("type") || params.has("page")));
  const status = seo.indexable || privatePage ? 200 : 404;
  const verification = path === "/" && req.hostname === new URL(SITE_URL).hostname && /^[A-Za-z0-9_-]{16,160}$/.test(process.env.GOOGLE_SITE_VERIFICATION ?? "")
    ? `<meta name="google-site-verification" content="${escapeHtml(process.env.GOOGLE_SITE_VERIFICATION!)}" />` : "";
  const head = `<title>${escapeHtml(seo.title)}</title>
    ${verification}
    <meta name="description" content="${escapeHtml(seo.description)}" />
    <meta name="robots" content="${filteredPage ? "noindex, follow" : seo.indexable ? "index, follow" : "noindex, nofollow"}" />
    <link rel="canonical" href="${escapeHtml(seo.canonical)}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Maison Beauxlieux" />
    <meta property="og:locale" content="fr_FR" />
    <meta property="og:title" content="${escapeHtml(seo.title)}" />
    <meta property="og:description" content="${escapeHtml(seo.description)}" />
    <meta property="og:url" content="${escapeHtml(seo.canonical)}" />
    <meta property="og:image" content="${escapeHtml(seo.image)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(seo.title)}" />
    <meta name="twitter:description" content="${escapeHtml(seo.description)}" />
    <meta name="twitter:image" content="${escapeHtml(seo.image)}" />
    <script id="page-schema" type="application/ld+json">${safeJson(seo.schema)}</script>`;
  const renderer = privatePage ? null : await loadRenderer();
  const rendered = renderer?.renderPage(req.originalUrl, queries);
  const html = template
    .replace("<!--page-head-->", head)
    .replace("<!--page-body-->", rendered?.html || "")
    .replace("<!--page-state-->", rendered ? `<script id="page-state" type="application/json">${safeJson(rendered.state)}</script>` : "");
  // Public SSR can contain a signed-in navigation bar: never cache across users.
  res.status(status).set({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" });
  if (filteredPage) res.set("X-Robots-Tag", "noindex, follow");
  else if (!seo.indexable) res.set("X-Robots-Tag", "noindex, nofollow");
  return res.send(html);
}
