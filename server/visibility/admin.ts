// Administration « Visibilité et référencement » : réservée à la direction (compte administrateur).
import type { Express, Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { seoArticles, seoFiles, seoGoals, seoImports, seoMetrics, seoPages, seoRedirects, seoTrainingDetails, trainings } from "@shared/schema";
import { articleInput, defaultGoals, detailsInput, goalInput, pageInput, pagePole, periodInput, redirectInput, type MetricRow, type Performance, type Pole, type Totals } from "@shared/visibility";
import { landingPages } from "@shared/landing-pages";
import { pageSeo, PRIVATE_PAGES, PUBLIC_PAGES, publicPaths, SITE_URL } from "@shared/seo";
import { currentParcours } from "../parcours";
import { modelesPublished } from "../modeles/service";
import { db } from "../db";
import { storage } from "../storage";
import { indicatorTotals } from "../indicators";
import { PhotoError, requireDirection } from "../space-photos";
import { validLocal } from "../agenda/rooms";
import { publicSeo } from "./public";
import { registerFollowUp } from "./follow-up";
import { apiConfigured, fetchPeriods, ImportError, readExport, type Row } from "./search-console";

const day = 86400_000;
const shift = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * day).toISOString().slice(0, 10);
const span = (start: string, end: string) => Math.round((Date.parse(end) - Date.parse(start)) / day) + 1;
export class Refused extends PhotoError {}

export function handle(run: (req: Request, actor: number) => Promise<unknown>) {
  return async (req: Request, res: Response) => {
    res.set({ "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" });
    try { res.json(await run(req, await requireDirection(req)) ?? { ok: true }); }
    catch (error) {
      if (error instanceof PhotoError) res.status(error.status).json({ message: error.message });
      else if (error instanceof ImportError) res.status(400).json({ message: error.message });
      else if (error instanceof z.ZodError) res.status(400).json({ message: error.issues[0]?.message ?? "Données invalides." });
      else if ((error as { code?: string }).code === "23505") res.status(409).json({ message: "Cette adresse est déjà utilisée." });
      else { console.error("Référencement : opération indisponible"); res.status(503).json({ message: "Opération impossible pour le moment. Rien n’a été modifié." }); }
    }
  };
}
const uuid = (req: Request) => { const id = z.string().uuid().safeParse(req.params.id); if (!id.success) throw new Refused(404, "Élément introuvable."); return id.data; };
async function trainingId(req: Request) {
  const id = z.coerce.number().int().positive().max(2147483647).safeParse(req.params.id);
  const [row] = id.success ? await db.select({ id: trainings.id }).from(trainings).where(eq(trainings.id, id.data)) : [];
  if (!row) throw new Refused(404, "Formation introuvable.");
  return row.id;
}

/** Adresses publiques réelles, avec leurs textes effectifs (ce que Google reçoit). */
export async function livePages() {
  const parcours = await currentParcours();
  const [spaces, trainingList, content, seo, rows] = await Promise.all([storage.getSpaces(), storage.getTrainings(), storage.getSiteContent(), publicSeo(), db.select().from(seoPages)]);
  const paths = [...publicPaths({ launch: false, parcours: !parcours, models: !(await modelesPublished()) }), ...landingPages.map(p => p.path), "/conseils", ...spaces.map(s => `/espaces/${s.slug}`), ...trainingList.map(t => `/formations/${t.slug}`), ...seo.articles.map(a => `/conseils/${a.slug}`)];
  return paths.map(path => {
    const article = seo.articles.find(a => path === `/conseils/${a.slug}`);
    const data = { content, seo, spaces, trainings: trainingList, space: spaces.find(s => path === `/espaces/${s.slug}`), training: trainingList.find(t => path === `/formations/${t.slug}`), article: article ? { ...article, body: "", seoTitle: "" } : undefined };
    const current = pageSeo(path, data), base = pageSeo(path, { ...data, seo: { ...seo, pages: [] } });
    const row = rows.find(r => r.path === path);
    return { path, pole: pagePole(path), title: current.title, description: current.description, indexable: current.indexable, defaultTitle: base.title, defaultDescription: base.description,
      landing: landingPages.some(p => p.path === path), override: row ? { title: row.title, description: row.description, intro: row.intro, indexable: row.indexable, keywords: row.keywords } : null };
  });
}

function totals(rows: MetricRow[], days: number): Totals {
  const clicks = rows.reduce((n, r) => n + r.clicks, 0), impressions = rows.reduce((n, r) => n + r.impressions, 0);
  const placed = rows.filter(r => r.position !== null && r.impressions > 0), weight = placed.reduce((n, r) => n + r.impressions, 0);
  return { clicks, impressions, days, ctr: impressions ? clicks / impressions : null, position: weight ? placed.reduce((n, r) => n + r.position! * r.impressions, 0) / weight : null };
}

export async function performance(period: 7 | 28 | 90): Promise<Performance> {
  const imports = await db.select().from(seoImports).orderBy(desc(seoImports.createdAt));
  // Une date peut figurer dans plusieurs relevés : le plus récent fait foi, jamais d'addition.
  const daily = (await db.execute<{ key: string; clicks: number; impressions: number; position: number | null }>(sql`
    SELECT DISTINCT ON (m.key) m.key, m.clicks, m.impressions, m.position FROM seo_metrics m JOIN seo_imports i ON i.id=m.import_id
    WHERE m.kind='date' ORDER BY m.key, i.created_at DESC`)).rows;
  const goals = await db.select().from(seoGoals);
  const end = daily.length ? daily[daily.length - 1].key : null;
  const start = end ? shift(end, 1 - period) : null;
  const inside = (a: string, b: string) => daily.filter(r => r.key >= a && r.key <= b);
  const before = start ? { start: shift(start, -period), end: shift(start, -1) } : null;
  const now = start && end ? inside(start, end) : [];
  const then = before ? inside(before.start, before.end) : [];
  // Détail (requêtes, pages, appareils) : Google le fournit par période entière. On prend le relevé de durée la plus proche.
  const detailed = new Set((await db.selectDistinct({ id: seoMetrics.importId }).from(seoMetrics).where(inArray(seoMetrics.kind, ["query", "page", "device"]))).map(r => r.id));
  const candidates = imports.filter(i => detailed.has(i.id)).map(i => ({ ...i, days: span(i.startDate, i.endDate) }));
  const chosen = end ? [...candidates].sort((a, b) => Number(b.endDate === end && b.days === period) - Number(a.endDate === end && a.days === period)
    || Math.abs(a.days - period) - Math.abs(b.days - period) || b.endDate.localeCompare(a.endDate) || b.createdAt.getTime() - a.createdAt.getTime())[0] : candidates[0];
  const prior = chosen && candidates.find(i => i.days === chosen.days && i.endDate === shift(chosen.startDate, -1));
  const rowsOf = async (id?: string) => id ? db.select({ kind: seoMetrics.kind, key: seoMetrics.key, clicks: seoMetrics.clicks, impressions: seoMetrics.impressions, position: seoMetrics.position })
    .from(seoMetrics).where(and(eq(seoMetrics.importId, id), ne(seoMetrics.kind, "date"))).orderBy(desc(seoMetrics.clicks), desc(seoMetrics.impressions)) : [];
  const [detail, old] = await Promise.all([rowsOf(chosen?.id), rowsOf(prior?.id)]);
  const pick = (rows: typeof detail, kind: Row["kind"]) => rows.filter(r => r.kind === kind).map(({ kind: _k, ...r }) => r);
  const pages = pick(detail, "page");
  const pathOf = (url: string) => { try { return new URL(url, SITE_URL).pathname; } catch { return "/"; } };
  const poles = (["formation", "coworking", "commun"] as Pole[]).map(pole => ({ pole, ...totals(pages.filter(p => pagePole(pathOf(p.key)) === pole), chosen?.days ?? 0) }));
  const goalMap: Record<string, number> = { ...defaultGoals, ...Object.fromEntries(goals.map(g => [g.month, g.clicks])) };
  const months = Array.from(new Set([...Object.keys(goalMap), ...daily.map(r => r.key.slice(0, 7))])).sort().map(month => {
    const rows = daily.filter(r => r.key.startsWith(month));
    return { month, goal: goalMap[month] ?? null, clicks: rows.length ? rows.reduce((n, r) => n + r.clicks, 0) : null, days: rows.length, daysInMonth: new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate() };
  });
  // Demandes réellement reçues par le site, toutes origines : elles ne sont pas attribuées à Google.
  const today = new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(new Date());
  const scope = { start: shift(today, 1 - period), end: today };
  const counted = await indicatorTotals(scope);
  const count = (kind: string) => counted.created.find(r => r.kind === kind)?.count ?? 0;
  const [extra] = (await db.execute<{ visit: number; funding: number }>(sql`SELECT count(*) FILTER (WHERE category='visite')::int AS visit, count(*) FILTER (WHERE category='financement')::int AS funding
    FROM support_threads WHERE created_at >= ${validLocal(`${scope.start}T00:00`).toISOString()}::timestamptz`)).rows;
  const relative = pages.map(p => ({ path: pathOf(p.key), clicks: p.clicks, impressions: p.impressions }));
  const priorPages = pick(old, "page").map(p => ({ path: pathOf(p.key), clicks: p.clicks }));
  const moves = Array.from(new Set([...relative, ...priorPages].map(p => p.path))).map(path => ({ path, now: relative.find(p => p.path === path)?.clicks ?? 0, before: priorPages.find(p => p.path === path)?.clicks ?? 0 })).sort((a, b) => (b.now - b.before) - (a.now - a.before));
  const movement = pages.length && priorPages.length ? { rising: moves.filter(m => m.now > m.before).slice(0, 10), falling: moves.filter(m => m.now < m.before).reverse().slice(0, 10) } : null;
  const silent = pages.length ? (await livePages()).filter(p => p.indexable && !relative.some(r => r.path === p.path && r.clicks > 0)).map(p => ({ path: p.path, impressions: relative.find(r => r.path === p.path)?.impressions ?? 0 })).sort((a, b) => b.impressions - a.impressions) : null;
  return { period, start, end, movement, silent, current: now.length ? totals(now, now.length) : null, previous: then.length ? totals(then, then.length) : null, daily: now,
    breakdown: chosen ? { start: chosen.startDate, end: chosen.endDate, source: chosen.source, exact: chosen.endDate === end && chosen.days === period } : null,
    previousBreakdown: prior ? { start: prior.startDate, end: prior.endDate } : null,
    queries: pick(detail, "query").slice(0, 50), pages: pages.slice(0, 50), previousPages: pick(old, "page"), devices: pick(detail, "device"), poles: pages.length ? poles : [], months,
    requests: { training: count("training") + count("interest"), rental: count("rental"), ...extra, ...scope }, apiConfigured: apiConfigured() };
}

async function save(source: "api" | "import", start: string, end: string, rows: Row[], actor: number, fileName = "") {
  const id = randomUUID();
  await db.transaction(async tx => {
    await tx.insert(seoImports).values({ id, source, startDate: start, endDate: end, fileName, createdBy: actor });
    for (let i = 0; i < rows.length; i += 1000) await tx.insert(seoMetrics).values(rows.slice(i, i + 1000).map(r => ({ ...r, importId: id })));
  });
  return id;
}

export function registerVisibilityAdmin(app: Express) {
  const root = "/api/admin/visibilite";
  app.get(`${root}/pages`, handle(async () => livePages()));
  app.put(`${root}/pages`, handle(async (req, actor) => {
    const { path, ...values } = pageInput.parse(req.body);
    if (!(await livePages()).some(p => p.path === path)) throw new Refused(404, "Cette page publique n’existe pas.");
    if (path === "/" && !values.indexable) throw new Refused(400, "La page d’accueil doit rester visible dans Google.");
    const set = { ...values, updatedBy: actor, updatedAt: new Date() };
    await db.insert(seoPages).values({ path, ...set }).onConflictDoUpdate({ target: seoPages.path, set });
  }));

  app.get(`${root}/redirections`, handle(async () => db.select().from(seoRedirects).orderBy(asc(seoRedirects.fromPath))));
  app.post(`${root}/redirections`, handle(async (req, actor) => {
    const value = redirectInput.parse(req.body);
    const [pages, existing] = await Promise.all([livePages(), db.select().from(seoRedirects)]);
    if (pages.some(p => p.path === value.fromPath) || Object.hasOwn(PRIVATE_PAGES, value.fromPath) || /^\/(api|media|assets|images|app)(\/|$)/.test(value.fromPath)) throw new Refused(400, "L’adresse de départ est une page active du site.");
    if (!pages.some(p => p.path === value.toPath)) throw new Refused(400, "L’adresse d’arrivée doit être une page publique existante.");
    if (existing.some(r => r.fromPath === value.toPath)) throw new Refused(400, "L’adresse d’arrivée est elle-même redirigée.");
    await db.insert(seoRedirects).values({ id: randomUUID(), ...value, createdBy: actor });
  }));
  app.delete(`${root}/redirections/:id`, handle(async req => { await db.delete(seoRedirects).where(eq(seoRedirects.id, uuid(req))); }));

  app.get(`${root}/articles`, handle(async () => db.select().from(seoArticles).orderBy(desc(seoArticles.updatedAt))));
  app.post(`${root}/articles`, handle(async (req, actor) => {
    const value = articleInput.parse(req.body);
    const id = randomUUID();
    await db.insert(seoArticles).values({ id, ...value, publishedAt: value.status === "published" ? new Date() : null, updatedBy: actor });
    return { id };
  }));
  app.put(`${root}/articles/:id`, handle(async (req, actor) => {
    const value = articleInput.parse(req.body), id = uuid(req);
    await db.transaction(async tx => {
      const [row] = await tx.select().from(seoArticles).where(eq(seoArticles.id, id)).for("update");
      if (!row) throw new Refused(404, "Article introuvable.");
      // Un article déjà publié change d'adresse : l'ancienne redirige vers la nouvelle.
      if (row.publishedAt && row.slug !== value.slug) {
        await tx.delete(seoRedirects).where(eq(seoRedirects.fromPath, `/conseils/${value.slug}`));
        await tx.update(seoRedirects).set({ toPath: `/conseils/${value.slug}` }).where(eq(seoRedirects.toPath, `/conseils/${row.slug}`));
        await tx.insert(seoRedirects).values({ id: randomUUID(), fromPath: `/conseils/${row.slug}`, toPath: `/conseils/${value.slug}`, createdBy: actor });
      }
      await tx.update(seoArticles).set({ ...value, publishedAt: row.publishedAt ?? (value.status === "published" ? new Date() : null), updatedBy: actor, updatedAt: new Date() }).where(eq(seoArticles.id, id));
    });
  }));
  app.delete(`${root}/articles/:id`, handle(async req => {
    const [row] = await db.delete(seoArticles).where(and(eq(seoArticles.id, uuid(req)), eq(seoArticles.status, "draft"))).returning({ id: seoArticles.id });
    if (!row) throw new Refused(400, "Repassez l’article en brouillon avant de le supprimer.");
  }));

  app.get(`${root}/formations`, handle(async () => {
    const [list, details, files] = await Promise.all([db.select().from(trainings).orderBy(trainings.id), db.select().from(seoTrainingDetails), db.select({ id: seoFiles.id, name: seoFiles.name }).from(seoFiles)]);
    return list.map(t => { const d = details.find(x => x.trainingId === t.id); return { id: t.id, title: t.title, slug: t.slug, isActive: t.isActive, details: d ?? null, program: files.find(f => f.id === d?.programFileId) ?? null }; });
  }));
  app.put(`${root}/formations/:id`, handle(async (req, actor) => {
    const id = await trainingId(req), set = { ...detailsInput.parse(req.body), updatedBy: actor, updatedAt: new Date() };
    await db.insert(seoTrainingDetails).values({ trainingId: id, ...set }).onConflictDoUpdate({ target: seoTrainingDetails.trainingId, set });
  }));
  app.post(`${root}/formations/:id/programme`, handle(async (req, actor) => {
    const id = await trainingId(req);
    const { name, data } = z.object({ name: z.string().trim().min(1).max(160), data: z.string().max(7_000_000, "Programme trop volumineux : 5 Mo au maximum.") }).strict().parse(req.body);
    const bytes = Buffer.from(data.replace(/^data:[^,]*,/, ""), "base64");
    if (bytes.length > 5 * 1024 * 1024) throw new Refused(413, "Programme trop volumineux : 5 Mo au maximum.");
    if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Refused(415, "Choisissez un fichier PDF.");
    const file = randomUUID();
    await db.transaction(async tx => {
      await tx.insert(seoFiles).values({ id: file, trainingId: id, name: /\.pdf$/i.test(name) ? name : `${name}.pdf`, bytes, size: bytes.length, createdBy: actor });
      await tx.insert(seoTrainingDetails).values({ trainingId: id, programFileId: file, updatedBy: actor }).onConflictDoUpdate({ target: seoTrainingDetails.trainingId, set: { programFileId: file, updatedBy: actor, updatedAt: new Date() } });
    });
  }));

  app.put(`${root}/objectifs`, handle(async (req, actor) => {
    const { month, clicks } = goalInput.parse(req.body), set = { clicks, updatedBy: actor, updatedAt: new Date() };
    await db.insert(seoGoals).values({ month, ...set }).onConflictDoUpdate({ target: seoGoals.month, set });
  }));
  app.get(`${root}/performances`, handle(async req => performance(periodInput.parse(req.query.periode ?? 28))));
  app.get(`${root}/releves`, handle(async () => db.select().from(seoImports).orderBy(desc(seoImports.createdAt)).limit(50)));
  app.delete(`${root}/releves/:id`, handle(async req => { await db.delete(seoImports).where(eq(seoImports.id, uuid(req))); }));
  app.post(`${root}/releves`, handle(async (req, actor) => {
    const input = z.object({ name: z.string().trim().min(1).max(200), data: z.string().max(7_000_000, "Export trop volumineux."), start: z.string().date().optional(), end: z.string().date().optional() }).strict().parse(req.body);
    const rows = readExport(input.name, Buffer.from(input.data.replace(/^data:[^,]*,/, ""), "base64"));
    // La période vient du graphique quotidien de l'export ; sans lui, elle doit être indiquée.
    const dates = rows.filter(r => r.kind === "date").map(r => r.key).sort();
    const start = dates[0] ?? input.start, end = dates[dates.length - 1] ?? input.end;
    if (!start || !end) throw new Refused(400, "Ce CSV n’indique pas sa période : renseignez les dates de début et de fin.");
    if (end < start || span(start, end) > 500) throw new Refused(400, "Période invalide.");
    await save("import", start, end, rows, actor, input.name);
    return { start, end, rows: rows.length };
  }));
  registerFollowUp(app, root);
  app.post(`${root}/synchroniser`, handle(async (_req, actor) => {
    if (!apiConfigured()) throw new Refused(409, "La connexion Search Console n’est pas configurée. Importez un export en attendant.");
    const end = shift(new Date().toISOString().slice(0, 10), -3);
    const periods = [7, 28, 90].flatMap(n => [{ start: shift(end, 1 - n), end }, { start: shift(end, 1 - 2 * n), end: shift(end, -n) }]);
    const results = await fetchPeriods(periods);
    for (const p of results) if (p.rows.length) await save("api", p.start, p.end, p.rows, actor);
    return { periods: results.filter(p => p.rows.length).length, end };
  }));
}
