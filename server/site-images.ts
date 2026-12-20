// Photos de l'accueil (Administration › Contenu du site › Images › Page d'accueil) : une référence persistante par emplacement.
// Même contrôle que les photos des espaces (contenu réel JPEG, PNG ou WebP, 5 Mo, administrateurs seulement) ; fichier conservé
// en base avec un identifiant unique par envoi, référence et fichier écrits dans la même transaction. Seule la clé de
// l'emplacement visé change : ni les deux autres photos, ni les espaces, ni les formations, ni les autres bannières.
import type { Express, Request } from "express";
import { createHash, randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { mediaSiteImages, siteContent } from "@shared/schema";
import { HOME_IMAGES, HOME_IMAGE_ALT_SECTION, isHomeImageKey, type HomeImageKey } from "@shared/home-images";
import { db } from "./db";
import { alt, decode, handle, PhotoError, requireDirection, types, upload, type PhotoType } from "./space-photos";

export const siteImagePath = (id: string, type: PhotoType) => `/media/site/${id}.${types[type]}`;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function slot(req: Request): HomeImageKey {
  const key = String(req.params.key ?? "");
  if (!isHomeImageKey(key)) throw new PhotoError(404, "Emplacement d’image inconnu.");
  return key;
}
const label = (key: HomeImageKey) => HOME_IMAGES.find(i => i.key === key)!.label;
async function put(tx: Tx | typeof db, section: string, key: string, value: string, text: string) {
  await tx.insert(siteContent).values({ section, key, value, label: text })
    .onConflictDoUpdate({ target: [siteContent.section, siteContent.key], set: { value, label: text, updatedAt: sql`NOW()` } });
}
async function view(key: HomeImageKey) {
  const rows = await db.select({ section: siteContent.section, value: siteContent.value }).from(siteContent).where(eq(siteContent.key, key));
  return { key, imageUrl: rows.find(r => r.section === "images")?.value || null, alt: rows.find(r => r.section === HOME_IMAGE_ALT_SECTION)?.value || "" };
}

export async function setHomeImage(key: HomeImageKey, actorId: number, input: z.infer<typeof upload>) {
  const { buf, type } = decode(input.imageData);
  const id = randomUUID();
  await db.transaction(async tx => {
    await tx.insert(mediaSiteImages).values({ id, slot: key, contentType: type, bytes: buf, size: buf.length,
      sha256: createHash("sha256").update(buf).digest("hex"), createdBy: actorId });
    await put(tx, "images", key, siteImagePath(id, type), label(key));
    if (input.alt !== undefined) await put(tx, HOME_IMAGE_ALT_SECTION, key, input.alt, `${label(key)} — texte alternatif`);
  });
  return view(key);
}

export function registerSiteImageRoutes(app: Express) {
  app.get("/api/admin/site-images", handle(async req => { await requireDirection(req); return Promise.all(HOME_IMAGES.map(i => view(i.key))); }));
  app.post("/api/admin/site-images/:key", handle(async req => setHomeImage(slot(req), await requireDirection(req), upload.parse(req.body))));
  app.put("/api/admin/site-images/:key/alt", handle(async req => {
    await requireDirection(req);
    const key = slot(req);
    await put(db, HOME_IMAGE_ALT_SECTION, key, z.object({ alt }).strict().parse(req.body).alt, `${label(key)} — texte alternatif`);
    return view(key);
  }));
  // Restauration : cet emplacement seulement revient à son repli (photo d'espace) ; les fichiers restent conservés (historique).
  app.delete("/api/admin/site-images/:key", handle(async req => {
    await requireDirection(req);
    const key = slot(req);
    await db.transaction(async tx => { await put(tx, "images", key, "", label(key)); await put(tx, HOME_IMAGE_ALT_SECTION, key, "", `${label(key)} — texte alternatif`); });
    return view(key);
  }));
  // Adresse unique par envoi ⇒ cache long et immuable ; une nouvelle image a une nouvelle adresse (aucun vidage de cache).
  app.get("/media/site/:file", async (req, res) => {
    const match = /^([0-9a-f-]{36})\.(jpg|png|webp)$/.exec(req.params.file);
    if (!match) return res.status(404).end();
    try {
      const [image] = await db.select({ bytes: mediaSiteImages.bytes, contentType: mediaSiteImages.contentType, sha256: mediaSiteImages.sha256 })
        .from(mediaSiteImages).where(eq(mediaSiteImages.id, match[1]));
      if (!image || types[image.contentType] !== match[2]) return res.status(404).end();
      res.set({ "Content-Type": image.contentType, "Cache-Control": "public, max-age=31536000, immutable", ETag: `"${image.sha256.slice(0, 32)}"`,
        "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline" }).send(image.bytes);
    } catch { res.status(503).end(); }
  });
}
