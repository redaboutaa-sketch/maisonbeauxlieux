// Lecture publique des réglages de référencement. Une table absente ou une base lente ne doit jamais empêcher
// l'affichage du site : dans ce cas, les textes du code s'appliquent.
import type { Express } from "express";
import { and, desc, eq } from "drizzle-orm";
import { seoArticles, seoFiles, seoPages, seoRedirects, seoTrainingDetails, trainings } from "@shared/schema";
import type { ArticleCard, PublicArticle, PublicSeo, PublicTrainingDetails } from "@shared/visibility";
import { db } from "../db";

let warned = false;
async function safe<T>(run: () => Promise<T>, fallback: T): Promise<T> {
  try { return await run(); } catch (error) {
    if (!warned) { warned = true; console.error("[référencement] réglages illisibles, textes par défaut appliqués", error instanceof Error ? error.message : ""); }
    return fallback;
  }
}
const cardFields = { slug: seoArticles.slug, title: seoArticles.title, excerpt: seoArticles.excerpt, imageUrl: seoArticles.imageUrl, imageAlt: seoArticles.imageAlt, publishedAt: seoArticles.publishedAt, updatedAt: seoArticles.updatedAt };
const dates = <T extends { publishedAt: Date | null; updatedAt: Date }>(row: T) => ({ ...row, publishedAt: row.publishedAt?.toISOString() ?? null, updatedAt: row.updatedAt.toISOString() });

export const publicSeo = () => safe<PublicSeo>(async () => {
  const [pages, articles] = await Promise.all([
    db.select({ path: seoPages.path, title: seoPages.title, description: seoPages.description, intro: seoPages.intro, indexable: seoPages.indexable }).from(seoPages),
    db.select(cardFields).from(seoArticles).where(eq(seoArticles.status, "published")).orderBy(desc(seoArticles.publishedAt)),
  ]);
  return { pages, articles: articles.map(dates) as ArticleCard[] };
}, { pages: [], articles: [] });

export const publicArticle = (slug: string) => safe<PublicArticle | null>(async () => {
  const [row] = await db.select({ ...cardFields, body: seoArticles.body, seoTitle: seoArticles.seoTitle }).from(seoArticles)
    .where(and(eq(seoArticles.slug, slug), eq(seoArticles.status, "published")));
  return row ? dates(row) : null;
}, null);

export const publicTrainingDetails = (trainingId: number) => safe<PublicTrainingDetails | null>(async () => {
  // Une formation en brouillon ne montre rien, même si sa fiche est déjà cochée « validée ».
  const [found] = await db.select({ row: seoTrainingDetails }).from(seoTrainingDetails).innerJoin(trainings, and(eq(trainings.id, seoTrainingDetails.trainingId), eq(trainings.isActive, true)))
    .where(and(eq(seoTrainingDetails.trainingId, trainingId), eq(seoTrainingDetails.published, true)));
  if (!found) return null;
  const { row } = found;
  const { heading, objectives, prerequisites, methods, evaluation, access, accessibility, faq, programFileId, materials, trainer } = row;
  return { heading, objectives, prerequisites, methods, evaluation, access, accessibility, materials: materials ?? "", trainer: trainer ?? "", faq, programUrl: programFileId ? `/media/programmes/${programFileId}.pdf` : null };
}, null);

export const redirectTarget = (path: string) => safe<string | null>(async () => {
  const [row] = await db.select({ to: seoRedirects.toPath }).from(seoRedirects).where(eq(seoRedirects.fromPath, path));
  return row?.to ?? null;
}, null);

export function registerPublicVisibility(app: Express) {
  app.get("/api/seo", async (_req, res) => { res.set("Cache-Control", "no-cache").json(await publicSeo()); });
  app.get("/api/seo/articles/:slug", async (req, res) => {
    const article = await publicArticle(req.params.slug);
    return article ? res.json(article) : res.status(404).json({ message: "Article non trouvé." });
  });
  app.get("/api/seo/formations/:id", async (req, res) => {
    const id = Number(req.params.id);
    res.json(Number.isInteger(id) && id > 0 && id <= 2147483647 ? await publicTrainingDetails(id) : null);
  });
  // Programme PDF : seulement celui rattaché à une fiche publiée.
  app.get("/media/programmes/:file", async (req, res) => {
    const id = /^([0-9a-f-]{36})\.pdf$/.exec(req.params.file)?.[1];
    if (!id) return res.status(404).end();
    try {
      const [file] = await db.select({ name: seoFiles.name, bytes: seoFiles.bytes }).from(seoFiles)
        .innerJoin(seoTrainingDetails, eq(seoTrainingDetails.programFileId, seoFiles.id)).innerJoin(trainings, and(eq(trainings.id, seoTrainingDetails.trainingId), eq(trainings.isActive, true))).where(and(eq(seoFiles.id, id), eq(seoTrainingDetails.published, true)));
      if (!file) return res.status(404).end();
      res.set({ "Content-Type": "application/pdf", "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex",
        "Content-Disposition": `inline; filename="${file.name.replace(/[^A-Za-z0-9._-]+/g, "-")}"` }).send(file.bytes);
    } catch { res.status(503).end(); }
  });
}
