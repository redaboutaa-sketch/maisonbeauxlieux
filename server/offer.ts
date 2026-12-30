// Offre 2027 : lecture publique (offre active seulement) et réglages réservés à la direction.
import type { Express, RequestHandler } from "express";
import { z } from "zod";
import { parisLocal } from "@shared/agenda";
import { POPUP_COUNTS_KEY, type PopupCounts, OFFER_KEY, offerGaps, offerLive, publicOffer, readOffer, type PublicOffer } from "@shared/offer";
import { PARCOURS_KEY } from "@shared/parcours";
import { MODELES_KEY } from "@shared/modeles";
import { randomUUID, createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { mediaSiteImages } from "@shared/schema";
import { db } from "./db";
import { siteImagePath } from "./site-images";
import { decode, handle, requireDirection, upload } from "./space-photos";
import { limit, SupportError } from "./support/service";
import { storage } from "./storage";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v), "Date invalide.").or(z.literal(""));
const line = (max: number) => z.string().trim().min(1, "Texte requis.").max(max).refine(v => !/[\r\n]/.test(v), "Une seule ligne.");
export const offerInput = z.object({
  enabled: z.boolean(), popup: z.boolean(), banner: z.boolean(), cpf: z.boolean(),
  eyebrow: line(60), title: line(120), button: line(40), conditions: z.string().trim().max(1500),
  hours: z.number().int().min(1).max(200), validityDays: z.number().int().min(1).max(730), startDate: date, endDate: date,
  popupContent: z.object({
    eyebrow: line(40), highlight: line(30), subtitle: line(60), line: line(120), slogan: line(120), button: line(30), note: z.string().trim().max(160).refine(v => !/[\r\n]/.test(v), "Une seule ligne."),
    href: z.string().trim().max(200).regex(/^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?$/, "Destination du bouton : une page du site, par exemple /formations."),
    image: z.string().regex(/^\/(?:images\/lieu-[a-z]+\.webp|media\/site\/[0-9a-f-]{36}\.(?:jpg|png|webp))$/, "Choisissez une photo du site."), imageAlt: line(300),
  }).strict(),
  trainings: z.array(z.string().regex(/^[a-z0-9-]{1,100}$/)).max(50), scope: z.enum(["poste", "salle", ""]),
}).strict().superRefine((o, ctx) => {
  if (o.startDate && o.endDate && o.endDate < o.startDate) ctx.addIssue({ code: "custom", message: "La date de fin précède la date de début." });
  const gaps = o.enabled ? offerGaps(o) : [];
  if (gaps.length) ctx.addIssue({ code: "custom", message: `Avant d’activer l’offre, indiquez ${gaps.join(", ")}.` });
});

const today = () => parisLocal(new Date()).slice(0, 10);
const settings = async () => readOffer((await storage.getSiteContent()).find(i => i.section === OFFER_KEY.section && i.key === OFFER_KEY.key)?.value);
/** Réglages ayant leur propre formulaire (offre, parcours) : jamais dans les contenus publics, même en préparation. */
export const ownForm: string[] = [OFFER_KEY.section, PARCOURS_KEY.section, MODELES_KEY.section];
export const withoutOffer = <T extends { section: string }>(content: T[]) => content.filter(i => !ownForm.includes(i.section));
export async function currentOffer(): Promise<PublicOffer | null> {
  const o = await settings();
  return offerLive(o, today()) ? publicOffer(o, today(), await storage.getTrainings()) : null;
}

async function popupCounts(): Promise<PopupCounts> {
  let days: Record<string, { views?: number; clicks?: number }> = {};
  try { days = JSON.parse((await storage.getSiteContent()).find(i => i.section === OFFER_KEY.section && i.key === POPUP_COUNTS_KEY)?.value || "{}"); } catch { /* compteur illisible : zéro */ }
  const total = (key: "views" | "clicks") => Object.values(days).reduce((n, d) => n + (d[key] ?? 0), 0);
  return { views: total("views"), clicks: total("clicks"), since: Object.keys(days).sort()[0] ?? null };
}
/** Une seule instruction : deux visiteurs simultanés sont bien comptés deux fois. */
async function countPopup(action: "views" | "clicks") {
  const day = today(), first = JSON.stringify({ [day]: { [action]: 1 } });
  await db.execute(sql`insert into site_content (section, key, value, label) values (${OFFER_KEY.section}, ${POPUP_COUNTS_KEY}, ${first}, 'Fenêtre promotionnelle : affichages et clics')
    on conflict (section, key) do update set updated_at = now(), value = jsonb_set(site_content.value::jsonb, array[${day}::text],
      coalesce(site_content.value::jsonb -> ${day}::text, '{}'::jsonb) || jsonb_build_object(${action}::text, coalesce((site_content.value::jsonb -> ${day}::text ->> ${action}::text)::int, 0) + 1), true)::text`);
}

export function registerOffer(app: Express, requireAdmin: RequestHandler) {
  app.get("/api/offer", async (_req, res, next) => {
    try { res.set("Cache-Control", "no-cache").json(await currentOffer()); } catch (error) { next(error); }
  });
  app.post("/api/offer/fenetre", async (req, res, next) => {
    const parsed = z.object({ action: z.enum(["views", "clicks"]) }).strict().safeParse(req.body);
    if (!parsed.success || req.get("X-Site-Request") !== "1") return res.sendStatus(400);
    try {
      if (!(await currentOffer())?.popup) return res.sendStatus(204);
      await limit(db, `offer-popup-${parsed.data.action}`, req.ip ?? "", 20, 60 * 60_000);
      await countPopup(parsed.data.action);
      res.sendStatus(204);
    } catch (error) { if (error instanceof SupportError) return res.sendStatus(error.status); next(error); }
  });
  // Photo de la fenêtre : fichier vérifié et conservé ; affichée seulement une fois les réglages enregistrés.
  app.post("/api/admin/offer/photo", handle(async req => {
    const actor = await requireDirection(req), { buf, type } = decode(upload.parse(req.body).imageData), id = randomUUID();
    await db.insert(mediaSiteImages).values({ id, slot: "offre-fenetre", contentType: type, bytes: buf, size: buf.length, sha256: createHash("sha256").update(buf).digest("hex"), createdBy: actor });
    return { image: siteImagePath(id, type) };
  }));
  app.get("/api/admin/offer", requireAdmin, async (_req, res, next) => {
    try { const o = await settings(); res.json({ settings: o, live: offerLive(o, today()), counts: await popupCounts() }); } catch (error) { next(error); }
  });
  app.put("/api/admin/offer", requireAdmin, async (req, res, next) => {
    try {
      const parsed = offerInput.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0].message });
      const known = new Set((await storage.getTrainings()).map(t => t.slug));
      if (parsed.data.trainings.some(slug => !known.has(slug))) return res.status(400).json({ message: "Une formation choisie n’est plus au catalogue." });
      await storage.upsertSiteContent(OFFER_KEY.section, OFFER_KEY.key, JSON.stringify(parsed.data), "Offre formation 2027");
      res.json({ settings: parsed.data, live: offerLive(parsed.data, today()), counts: await popupCounts() });
    } catch (error) { next(error); }
  });
}
