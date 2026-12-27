// Suivi : textes à corriger, liens internes, articles, assistants IA. Réservé à la direction (handle → requireDirection).
import type { Express } from "express";
import { randomUUID } from "node:crypto";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { z } from "zod";
import { geoCitations, geoVisits, seoArticles, seoImports, seoMetrics } from "@shared/schema";
import { SITE_URL } from "@shared/seo";
import { citationInput, periodInput, type FollowUp, type LinkReport } from "@shared/visibility";
import { db } from "../db";
import { parisDay } from "./assistants";
import { handle, livePages, Refused } from "./admin";

type Page = Awaited<ReturnType<typeof livePages>>[number];
export function metadataIssues(pages: Pick<Page, "path" | "title" | "description" | "indexable">[]) {
  const visible = pages.filter(p => p.indexable);
  return visible.map(p => ({ path: p.path, issues: [
    !p.title.trim() && "Titre manquant", p.title.length > 75 && `Titre long (${p.title.length} caractères)`,
    !p.description.trim() && "Description manquante", p.description.length > 0 && p.description.length < 70 && `Description courte (${p.description.length} caractères)`,
    p.description.length > 200 && `Description longue (${p.description.length} caractères)`,
    visible.some(o => o.path !== p.path && o.title === p.title) && "Titre identique à une autre page",
    visible.some(o => o.path !== p.path && o.description === p.description) && "Description identique à une autre page",
  ].filter((i): i is string => !!i) })).filter(p => p.issues.length);
}

/** Parcourt les pages publiques telles que servies et teste chaque lien et image internes. Aucun site externe n'est contacté. */
export async function checkLinks(origin: string, paths: string[]): Promise<LinkReport> {
  const sources = new Map<string, Set<string>>();
  const inBatches = async <T,>(items: T[], run: (item: T) => Promise<void>) => { for (let i = 0; i < items.length; i += 4) await Promise.all(items.slice(i, i + 4).map(run)); };
  await inBatches(paths, async path => {
    const html = await (await fetch(origin + path, { redirect: "manual", signal: AbortSignal.timeout(10_000) })).text();
    for (const [, raw] of Array.from(html.split('<script id="page-state"')[0].matchAll(/\s(?:href|src)="([^"]+)"/g))) {
      const value = raw.replace(/&amp;/g, "&"), local = value.startsWith(`${SITE_URL}/`) ? value.slice(SITE_URL.length) : value;
      if (!/^\/(?!\/)/.test(local)) continue;
      const target = local.split("#")[0];
      if (!sources.has(target)) sources.set(target, new Set());
      sources.get(target)!.add(path);
    }
  });
  const report: LinkReport = { pages: paths.length, links: sources.size, broken: [], redirected: [] };
  await inBatches(Array.from(sources), async ([path, from]) => {
    const res = await fetch(origin + path, { redirect: "manual", signal: AbortSignal.timeout(10_000) }).catch(() => null);
    await res?.body?.cancel();
    const pages = Array.from(from).slice(0, 5);
    if (!res || res.status >= 400) report.broken.push({ path, status: res?.status ?? 0, from: pages });
    else if (res.status >= 300) report.redirected.push({ path, to: res.headers.get("location") ?? "", from: pages });
  });
  return report;
}
let checking = false;

export function registerFollowUp(app: Express, root: string) {
  app.get(`${root}/suivi`, handle(async (req): Promise<FollowUp> => {
    const period = periodInput.parse(req.query.periode ?? 28), end = parisDay(), start = parisDay(new Date(Date.now() - (period - 1) * 86400_000));
    const scope = and(gte(geoVisits.day, start)), total = sql<number>`sum(${geoVisits.visits})::int`;
    const [pages, articles, visits, byPage, citations, [latest]] = await Promise.all([
      livePages(), db.select({ slug: seoArticles.slug, title: seoArticles.title, status: seoArticles.status }).from(seoArticles),
      db.select({ assistant: geoVisits.assistant, visits: total }).from(geoVisits).where(scope).groupBy(geoVisits.assistant).orderBy(desc(total)),
      db.select({ path: geoVisits.path, visits: total }).from(geoVisits).where(scope).groupBy(geoVisits.path).orderBy(desc(total)).limit(10),
      db.select().from(geoCitations).orderBy(desc(geoCitations.observedOn), desc(geoCitations.createdAt)).limit(100),
      db.select({ id: seoImports.id }).from(seoImports).innerJoin(seoMetrics, and(eq(seoMetrics.importId, seoImports.id), eq(seoMetrics.kind, "page"))).orderBy(desc(seoImports.endDate), desc(seoImports.createdAt)).limit(1),
    ]);
    const metrics = latest ? await db.select().from(seoMetrics).where(and(eq(seoMetrics.importId, latest.id), eq(seoMetrics.kind, "page"))) : [];
    return {
      metadata: metadataIssues(pages), drafts: articles.filter(a => a.status === "draft").length,
      articles: articles.filter(a => a.status === "published").map(a => { const path = `/conseils/${a.slug}`, row = metrics.find(m => m.key.endsWith(path)); return { path, title: a.title, clicks: latest ? row?.clicks ?? 0 : null, impressions: latest ? row?.impressions ?? 0 : null }; }),
      visits: { start, end, rows: visits, pages: byPage },
      citations: citations.map(({ createdBy: _b, createdAt: _a, ...c }) => c),
    };
  }));
  app.post(`${root}/liens`, handle(async req => {
    if (checking) throw new Refused(409, "Un contrôle des liens est déjà en cours.");
    checking = true;
    try { return await checkLinks(`http://127.0.0.1:${req.socket.localPort}`, (await livePages()).filter(p => p.indexable).map(p => p.path)); } finally { checking = false; }
  }));
  app.post(`${root}/citations`, handle(async (req, actor) => { await db.insert(geoCitations).values({ id: randomUUID(), ...citationInput.parse(req.body), createdBy: actor }); }));
  app.delete(`${root}/citations/:id`, handle(async req => { await db.delete(geoCitations).where(eq(geoCitations.id, z.string().uuid().parse(req.params.id))); }));
}
