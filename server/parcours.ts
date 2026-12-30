// Parcours ongulaire et brouillons de formations : lecture publique des contenus validés, réglages réservés à la direction.
import type { Express, RequestHandler } from "express";
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { agendaSessions, trainings } from "@shared/schema";
import { PARCOURS_KEY, parcoursGaps, publicParcours, readParcours, type PublicParcours } from "@shared/parcours";
import { NO_DURATION, trainingGaps } from "@shared/training-pricing";
import { slugField, trainingAliases } from "@shared/visibility";
import { db } from "./db";
import { storage } from "./storage";

const line = (max: number) => z.string().trim().max(max).refine(v => !/[\r\n]/.test(v), "Une seule ligne.");
const levelInput = z.object({
  name: line(60).pipe(z.string().min(1, "Nom du niveau requis.")), summary: line(200), training: z.string().regex(/^[a-z0-9-]{0,100}$/), duration: line(60),
  price: z.string().trim().regex(/^(?:|\d{1,6}(?:\.\d{1,2})?)$/, "Tarif attendu : 450 ou 450.50."),
  skills: z.array(line(200).pipe(z.string().min(1))).max(20), kit: line(300), prerequisites: line(300),
}).strict();
export const parcoursInput = z.object({ published: z.boolean(), intro: z.string().trim().max(600), note: z.string().trim().max(400), levels: z.array(levelInput).length(3) }).strict();
const id = z.coerce.number().int().positive().max(2147483647);

const settings = async () => readParcours((await storage.getSiteContent()).find(i => i.section === PARCOURS_KEY.section && i.key === PARCOURS_KEY.key)?.value);
export async function currentParcours(): Promise<PublicParcours | null> {
  const p = await settings();
  return p.published ? publicParcours(p, await storage.getTrainings()) : null;
}

export function registerParcours(app: Express, requireAdmin: RequestHandler) {
  const handle = (run: (req: Parameters<RequestHandler>[0]) => Promise<{ status?: number; body: unknown }>): RequestHandler => async (req, res, next) => {
    try { const { status = 200, body } = await run(req); res.status(status).json(body); }
    catch (error) { if (error instanceof z.ZodError) return res.status(400).json({ message: error.issues[0].message }); next(error); }
  };
  const refuse = (status: number, message: string) => ({ status, body: { message } });

  app.get("/api/parcours", async (_req, res, next) => {
    try { res.set("Cache-Control", "no-cache").json(await currentParcours()); } catch (error) { next(error); }
  });
  app.get("/api/admin/parcours", requireAdmin, handle(async () => ({ body: await settings() })));
  app.put("/api/admin/parcours", requireAdmin, handle(async req => {
    const data = parcoursInput.parse(req.body), gaps = data.published ? parcoursGaps(data, await storage.getTrainings()) : [];
    if (gaps.length) return refuse(400, `Avant de publier, complétez : ${gaps.join(" ; ")}.`);
    await storage.upsertSiteContent(PARCOURS_KEY.section, PARCOURS_KEY.key, JSON.stringify(data), "Parcours ongulaire");
    return { body: data };
  }));

  // Catalogue complet, brouillons compris : jamais servi par les routes publiques.
  app.get("/api/admin/trainings", requireAdmin, handle(async () => ({ body: await db.select().from(trainings).orderBy(trainings.id) })));
  app.post("/api/admin/trainings", requireAdmin, handle(async req => {
    const { title, slug } = z.object({ title: line(120).pipe(z.string().min(3, "Titre requis.")), slug: slugField }).strict().parse(req.body);
    if (Object.hasOwn(trainingAliases, slug) || await storage.getTrainingBySlug(slug)) return refuse(409, "Cette adresse est déjà utilisée.");
    const [row] = await db.insert(trainings).values({ title, slug, description: "", duration: NO_DURATION, audience: "", program: [], price: "0", isActive: false }).returning();
    return { status: 201, body: row };
  }));
  app.put("/api/admin/trainings/:id/publication", requireAdmin, handle(async req => {
    const target = id.safeParse(req.params.id), { active } = z.object({ active: z.boolean() }).strict().parse(req.body);
    const row = target.success ? await storage.getTrainingById(target.data) : undefined;
    if (!row) return refuse(404, "Formation introuvable.");
    if (active) {
      const gaps = trainingGaps(row);
      if (gaps.length) return refuse(400, `Avant de publier, complétez : ${gaps.join(", ")}.`);
    } else {
      const [session] = await db.select({ id: agendaSessions.id }).from(agendaSessions).where(and(eq(agendaSessions.trainingId, row.id), eq(agendaSessions.status, "published"), gt(agendaSessions.lastAt, new Date()))).limit(1);
      if (session) return refuse(409, "Des sessions à venir sont publiées pour cette formation : elle ne peut pas être retirée du site.");
    }
    const [updated] = await db.update(trainings).set({ isActive: active }).where(eq(trainings.id, row.id)).returning();
    return { body: updated };
  }));
}
