// Compression des pages et des fichiers statiques publics. Les réponses d'API ne passent pas ici (données personnelles).
import type { Request, RequestHandler, Response } from "express";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";

const br = promisify(brotliCompress), gz = promisify(gzip);
const pack = (body: Buffer, encoding: "br" | "gzip", quality: number) => encoding === "br" ? br(body, { params: { [constants.BROTLI_PARAM_QUALITY]: quality } }) : gz(body);
const accepted = (req: Request) => (req.acceptsEncodings("br", "gzip") || null) as "br" | "gzip" | null;

export async function sendHtml(req: Request, res: Response, html: string) {
  res.vary("Accept-Encoding");
  const encoding = accepted(req);
  if (!encoding || req.method === "HEAD") return res.send(html);
  return res.set("Content-Encoding", encoding).send(await pack(Buffer.from(html), encoding, 4));
}

/** Fichiers /assets : nom unique par version, donc compressés une fois, gardés en mémoire et mis en cache un an. */
export function compressedAssets(root: string): RequestHandler {
  const cache = new Map<string, Promise<Buffer>>();
  return async (req, res, next) => {
    const name = /^\/assets\/([A-Za-z0-9._-]+\.(js|css))$/.exec(req.path);
    const encoding = accepted(req);
    if (req.method !== "GET" || !name || !encoding) return next();
    const key = `${encoding}:${name[1]}`;
    try {
      let body = cache.get(key);
      if (!body) { body = readFile(path.join(root, "assets", name[1])).then(file => pack(file, encoding, 9)); cache.set(key, body); }
      const data = await body;
      res.vary("Accept-Encoding");
      res.set({ "Content-Type": name[2] === "js" ? "text/javascript; charset=utf-8" : "text/css; charset=utf-8", "Content-Encoding": encoding, "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" }).send(data);
    } catch { cache.delete(key); next(); }
  };
}
