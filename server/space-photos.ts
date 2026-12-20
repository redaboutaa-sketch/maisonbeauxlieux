// Photo individuelle de chaque espace (administration « Contenu du site »).
// Fichier vérifié par son contenu (JPEG, PNG, WebP, 5 Mo), conservé en base avec un identifiant unique par envoi ;
// la référence spaces.image_url et le fichier sont écrits dans la même transaction (aucun fichier orphelin, ancienne photo
// conservée en cas d'échec). Aucun réglage global n'est modifié : seule la ligne de l'espace ciblé change.
import type { Express, Request, Response } from "express";
import { createHash, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { mediaSpacePhotos, spaces, users } from "@shared/schema";
import { db } from "./db";

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const types = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;
export type PhotoType = keyof typeof types;
export const photoPath = (id: string, type: PhotoType) => `/media/espaces/${id}.${types[type]}`;

/** Type réel d'après les premiers octets (l'extension et le type annoncé ne sont jamais crus). */
export function detectImage(buf: Buffer): PhotoType | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

export class PhotoError extends Error { constructor(public status: number, message: string) { super(message); } }
export const alt = z.string().trim().max(300);
export const upload = z.object({ imageData: z.string().min(1).max(Math.ceil(MAX_PHOTO_BYTES * 4 / 3) + 200), alt: alt.optional() }).strict();

export function decode(dataUrl: string) {
  const match = /^data:[a-z/+.-]*;base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl);
  if (!match) throw new PhotoError(400, "Fichier illisible. Choisissez une photo JPG, PNG ou WebP.");
  const buf = Buffer.from(match[1], "base64");
  if (buf.length === 0) throw new PhotoError(400, "Fichier vide.");
  if (buf.length > MAX_PHOTO_BYTES) throw new PhotoError(413, "Photo trop volumineuse : 5 Mo au maximum.");
  const type = detectImage(buf);
  if (!type) throw new PhotoError(415, "Format non accepté : JPG, PNG ou WebP uniquement (le contenu du fichier est vérifié).");
  return { buf, type };
}

export async function requireDirection(req: Request) {
  if (!req.session.userId) throw new PhotoError(401, "Non autorisé");
  const [user] = await db.select({ id: users.id, role: users.role }).from(users).where(eq(users.id, req.session.userId));
  if (!user || user.role !== "admin") throw new PhotoError(403, "Accès interdit");
  return user.id;
}
const spaceId = (req: Request) => {
  const id = z.coerce.number().int().positive().max(2147483647).safeParse(req.params.id);
  if (!id.success) throw new PhotoError(400, "Espace invalide.");
  return id.data;
};
export function handle(run: (req: Request) => Promise<unknown>) {
  return async (req: Request, res: Response) => {
    res.set("Cache-Control", "private, no-store");
    try { res.json(await run(req)); }
    catch (error) {
      if (error instanceof PhotoError) res.status(error.status).json({ message: error.message });
      else if (error instanceof z.ZodError) res.status(error.issues.some(i => i.code === "too_big") ? 413 : 400).json({ message: "Photo trop volumineuse ou données invalides (5 Mo au maximum)." });
      else { console.error("Photos des espaces : opération indisponible"); res.status(503).json({ message: "Enregistrement impossible pour le moment. La photo actuelle est conservée." }); }
    }
  };
}
const publicView = (row: typeof spaces.$inferSelect) => ({ id: row.id, imageUrl: row.imageUrl, imageAlt: row.imageAlt });

export async function setSpacePhoto(id: number, actorId: number, input: z.infer<typeof upload>) {
  const { buf, type } = decode(input.imageData);
  const photoId = randomUUID();
  return db.transaction(async tx => {
    const [space] = await tx.select({ id: spaces.id }).from(spaces).where(eq(spaces.id, id)).for("update");
    if (!space) throw new PhotoError(404, "Espace introuvable.");
    await tx.insert(mediaSpacePhotos).values({ id: photoId, spaceId: id, contentType: type, bytes: buf, size: buf.length,
      sha256: createHash("sha256").update(buf).digest("hex"), createdBy: actorId });
    const [row] = await tx.update(spaces).set({ imageUrl: photoPath(photoId, type), ...(input.alt !== undefined ? { imageAlt: input.alt || null } : {}) })
      .where(eq(spaces.id, id)).returning();
    return publicView(row);
  });
}

export function registerSpacePhotoRoutes(app: Express) {
  app.post("/api/admin/spaces/:id/photo", handle(async req => setSpacePhoto(spaceId(req), await requireDirection(req), upload.parse(req.body))));
  // Retrait : cet espace seulement revient au visuel de repli ; le fichier reste conservé (historique, retour arrière).
  app.delete("/api/admin/spaces/:id/photo", handle(async req => {
    await requireDirection(req);
    const [row] = await db.update(spaces).set({ imageUrl: null, imageAlt: null }).where(eq(spaces.id, spaceId(req))).returning();
    if (!row) throw new PhotoError(404, "Espace introuvable.");
    return publicView(row);
  }));
  app.put("/api/admin/spaces/:id/photo-alt", handle(async req => {
    await requireDirection(req);
    const value = z.object({ alt }).strict().parse(req.body).alt;
    const [row] = await db.update(spaces).set({ imageAlt: value || null }).where(eq(spaces.id, spaceId(req))).returning();
    if (!row) throw new PhotoError(404, "Espace introuvable.");
    return publicView(row);
  }));
  // Diffusion : adresse unique par envoi ⇒ cache long et immuable, la nouvelle photo a une nouvelle adresse (aucun vidage de cache).
  app.get("/media/espaces/:file", async (req, res) => {
    const match = /^([0-9a-f-]{36})\.(jpg|png|webp)$/.exec(req.params.file);
    if (!match) return res.status(404).end();
    try {
      const [photo] = await db.select({ bytes: mediaSpacePhotos.bytes, contentType: mediaSpacePhotos.contentType, sha256: mediaSpacePhotos.sha256 })
        .from(mediaSpacePhotos).where(eq(mediaSpacePhotos.id, match[1]));
      if (!photo || types[photo.contentType] !== match[2]) return res.status(404).end();
      res.set({ "Content-Type": photo.contentType, "Cache-Control": "public, max-age=31536000, immutable", ETag: `"${photo.sha256.slice(0, 32)}"`,
        "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline" }).send(photo.bytes);
    } catch { res.status(503).end(); }
  });
}
