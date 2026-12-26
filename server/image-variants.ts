// Versions WebP allégées des photos de l'administration (/media/…?w=…). L'original reste en base, inchangé.
// Largeurs fermées : une adresse inventée ne peut pas faire produire un nombre illimité d'images.
import type { Request, Response } from "express";
import { mediaWidths } from "@shared/images";

const cache = new Map<string, Promise<Buffer>>();
const LIMIT = 160;

export async function sendMedia(req: Request, res: Response, file: { bytes: Buffer; contentType: string; sha256: string }) {
  const width = mediaWidths.find(w => String(w) === req.query.w);
  const headers = { "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline" };
  if (width) {
    const key = `${file.sha256}:${width}`;
    let made = cache.get(key);
    if (!made) {
      made = import("sharp").then(({ default: sharp }) => sharp(file.bytes, { limitInputPixels: 50_000_000 }).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer());
      cache.set(key, made);
      made.catch(() => cache.delete(key));
      if (cache.size > LIMIT) cache.delete(cache.keys().next().value!);
    }
    // Image illisible par l'outil de conversion : l'original est servi, la photo reste toujours visible.
    const body = await made.catch(() => null);
    if (body) return res.set({ ...headers, "Content-Type": "image/webp", ETag: `"${file.sha256.slice(0, 24)}-${width}"` }).send(body);
  }
  return res.set({ ...headers, "Content-Type": file.contentType, ETag: `"${file.sha256.slice(0, 32)}"` }).send(file.bytes);
}
