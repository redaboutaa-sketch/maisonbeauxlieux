// Offre 2027 : lecture publique (offre active seulement) et réglages réservés à la direction.
import type { Express, RequestHandler } from "express";
import { z } from "zod";
import { parisLocal } from "@shared/agenda";
import { OFFER_KEY, offerGaps, offerLive, publicOffer, readOffer, type PublicOffer } from "@shared/offer";
import { PARCOURS_KEY } from "@shared/parcours";
import { storage } from "./storage";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v), "Date invalide.").or(z.literal(""));
const line = (max: number) => z.string().trim().min(1, "Texte requis.").max(max).refine(v => !/[\r\n]/.test(v), "Une seule ligne.");
export const offerInput = z.object({
  enabled: z.boolean(), popup: z.boolean(), banner: z.boolean(), cpf: z.boolean(),
  eyebrow: line(60), title: line(120), button: line(40), conditions: z.string().trim().max(1500),
  hours: z.number().int().min(1).max(200), validityDays: z.number().int().min(1).max(730), startDate: date, endDate: date,
  trainings: z.array(z.string().regex(/^[a-z0-9-]{1,100}$/)).max(50), scope: z.enum(["poste", "salle", ""]),
}).strict().superRefine((o, ctx) => {
  if (o.startDate && o.endDate && o.endDate < o.startDate) ctx.addIssue({ code: "custom", message: "La date de fin précède la date de début." });
  const gaps = o.enabled ? offerGaps(o) : [];
  if (gaps.length) ctx.addIssue({ code: "custom", message: `Avant d’activer l’offre, indiquez ${gaps.join(", ")}.` });
});

const today = () => parisLocal(new Date()).slice(0, 10);
const settings = async () => readOffer((await storage.getSiteContent()).find(i => i.section === OFFER_KEY.section && i.key === OFFER_KEY.key)?.value);
/** Réglages ayant leur propre formulaire (offre, parcours) : jamais dans les contenus publics, même en préparation. */
export const ownForm: string[] = [OFFER_KEY.section, PARCOURS_KEY.section];
export const withoutOffer = <T extends { section: string }>(content: T[]) => content.filter(i => !ownForm.includes(i.section));
export async function currentOffer(): Promise<PublicOffer | null> {
  const o = await settings();
  return offerLive(o, today()) ? publicOffer(o, today(), await storage.getTrainings()) : null;
}

export function registerOffer(app: Express, requireAdmin: RequestHandler) {
  app.get("/api/offer", async (_req, res, next) => {
    try { res.set("Cache-Control", "no-cache").json(await currentOffer()); } catch (error) { next(error); }
  });
  app.get("/api/admin/offer", requireAdmin, async (_req, res, next) => {
    try { const o = await settings(); res.json({ settings: o, live: offerLive(o, today()) }); } catch (error) { next(error); }
  });
  app.put("/api/admin/offer", requireAdmin, async (req, res, next) => {
    try {
      const parsed = offerInput.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0].message });
      const known = new Set((await storage.getTrainings()).map(t => t.slug));
      if (parsed.data.trainings.some(slug => !known.has(slug))) return res.status(400).json({ message: "Une formation choisie n’est plus au catalogue." });
      await storage.upsertSiteContent(OFFER_KEY.section, OFFER_KEY.key, JSON.stringify(parsed.data), "Offre formation 2027");
      res.json({ settings: parsed.data, live: offerLive(parsed.data, today()) });
    } catch (error) { next(error); }
  });
}
