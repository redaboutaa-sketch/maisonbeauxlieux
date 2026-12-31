import express, { type Express, type Request, type Response } from "express";
import QRCode from "qrcode";
import { desc } from "drizzle-orm";
import { z } from "zod";
import { googleRequests } from "@shared/schema";
import { DEFAULT_PLACE_ID, reviewLinks, settingsInput, type GoogleReviewsDashboard } from "@shared/google-reviews";
import { db } from "../db";
import { mailSettings } from "../support/mail";
import { reviewMailEnabled } from "../reviews/invitations";
import { handle, Refused } from "../visibility/admin";
import { activeSource, businessConfigured, GoogleError, placesConfigured } from "./sources";
import { currentReviews, currentSettings, monthlyCap, publicConfig, saveSettings, signPhotos, usage, validPhoto } from "./service";
import { optOut, requestsHostEnabled } from "./requests";
import { requireDirection } from "../space-photos";

// Garde-fou contre les appels en rafale : 30 lectures par minute et par adresse, gardées en mémoire seulement.
const hits = new Map<string, { n: number; until: number }>();
function tooMany(ip: string) {
  const now = Date.now();
  if (hits.size > 5000) hits.clear();
  const hit = hits.get(ip);
  if (!hit || hit.until < now) { hits.set(ip, { n: 1, until: now + 60_000 }); return false; }
  return ++hit.n > 30;
}

async function dashboard(check = false): Promise<GoogleReviewsDashboard> {
  const { value } = await currentSettings(true), source = activeSource();
  let state: GoogleReviewsDashboard["state"] = source ? "ready" : "missing", error: string | null = null, data: GoogleReviewsDashboard["data"] = null;
  // Places : chaque lecture compte. Elle n'a lieu que sur demande (bouton), jamais à l'ouverture de l'écran.
  if (source && (check || source !== "places")) {
    try {
      const found = await currentReviews(check);
      if (found) { state = "ok"; data = { rating: found.data.rating, count: found.data.count, displayed: found.data.reviews.length, withText: found.data.reviews.filter(r => r.text).length }; }
    } catch (e) { state = "error"; error = e instanceof GoogleError ? e.message : "Vérification impossible pour le moment."; }
  }
  const counted = source === "places" || source === "business" ? await usage(source) : null;
  if (!check && counted?.lastError) { error = counted.lastError; if (!data) state = "error"; }
  const rows = await db.select().from(googleRequests).orderBy(desc(googleRequests.createdAt)).limit(100), mail = mailSettings();
  return { settings: value, links: reviewLinks(value), placeId: value.placeId || DEFAULT_PLACE_ID, source, configured: { places: placesConfigured(), business: businessConfigured() },
    state, error, lastSuccessAt: counted?.lastSuccessAt ?? null, data, usage: source === "places" && counted ? { month: counted.month, calls: counted.calls, cap: monthlyCap() } : null,
    requests: { hostEnabled: requestsHostEnabled(), mailReady: mail.enabled && mail.smtp && Boolean(mail.origin), otherInvitations: reviewMailEnabled(),
      rows: rows.map(r => ({ id: r.id, kind: r.kind, status: r.status, reason: r.reason, dueAt: r.dueAt.toISOString(), sentAt: r.sentAt?.toISOString() ?? null, createdAt: r.createdAt.toISOString() })) } };
}

const page = (title: string, body: string) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title></head><body style="margin:0;background:#f8f5f0;color:#3f2c22;font-family:Georgia,serif;"><main style="max-width:32rem;margin:12vh auto;padding:0 1.5rem;line-height:1.6;"><h1 style="font-weight:500;">${title}</h1>${body}<p><a href="/" style="color:#80603a;">Retour au site</a></p></main></body></html>`;

export function registerGoogleReviews(app: Express) {
  app.get("/api/avis-google/config", async (_req, res) => {
    try { res.set("Cache-Control", "no-cache").json(await publicConfig()); } catch { res.status(503).json({ message: "Avis indisponibles." }); }
  });
  // Toujours 200 : une panne de Google laisse la page intacte, avec ses liens.
  app.get("/api/avis-google", async (req, res) => {
    res.set({ "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" });
    if (tooMany(req.ip ?? "?")) return res.json({ data: null });
    try { const found = await currentReviews(); res.json(found ? { data: signPhotos(found.data), links: found.links } : { data: null }); }
    catch (error) { if (!(error instanceof GoogleError)) console.error("Avis Google : lecture indisponible"); res.json({ data: null }); }
  });
  app.get("/api/avis-google/photo", async (req, res) => {
    const url = String(req.query.u ?? "");
    if (url.length > 1000 || !validPhoto(url, String(req.query.s ?? ""))) return res.status(404).end();
    try {
      const image = await fetch(url.replace(/=[^=/]*$/, "") + "=s96-c", { redirect: "error", signal: AbortSignal.timeout(6_000) });
      const type = image.headers.get("content-type") ?? "";
      if (!image.ok || !/^image\/(png|jpeg|webp|gif)/.test(type) || Number(image.headers.get("content-length") ?? 0) > 300_000) return res.status(404).end();
      const bytes = Buffer.from(await image.arrayBuffer());
      if (bytes.length > 300_000) return res.status(404).end();
      res.set({ "Content-Type": type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" }).send(bytes);
    } catch { res.status(404).end(); }
  });
  // La visite seule n'inscrit rien (certaines messageries ouvrent les liens) : il faut confirmer, ou passer par le bouton de la messagerie.
  app.get("/api/avis-google/refus", (req, res) => {
    const token = String(req.query.j ?? "");
    res.set({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" });
    if (!/^[0-9a-f-]{36}\.[\w-]{43}$/.test(token)) return res.status(404).send(page("Lien invalide", "<p>Ce lien est incomplet. Rouvrez-le depuis l’e-mail reçu.</p>"));
    res.send(page("Ne plus recevoir ces demandes", `<p>Confirmez pour ne plus recevoir de demande d’avis de Maison Beaux Lieux.</p><form method="post" action="/api/avis-google/refus?j=${token}"><button style="background:#80603a;color:#fff;border:0;border-radius:6px;padding:.9rem 1.5rem;font:inherit;cursor:pointer;">Confirmer</button></form>`));
  });
  app.post("/api/avis-google/refus", express.urlencoded({ extended: false, limit: "2kb" }), async (req: Request, res: Response) => {
    res.set({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex" });
    try { const done = await optOut(String(req.query.j ?? "")); res.status(done ? 200 : 404).send(done ? page("C’est enregistré", "<p>Vous ne recevrez plus de demande d’avis.</p>") : page("Lien invalide", "<p>Rouvrez le lien depuis l’e-mail reçu.</p>")); }
    catch { res.status(503).send(page("Indisponible", "<p>Réessayez dans quelques minutes.</p>")); }
  });

  const root = "/api/admin/visibilite/avis-google";
  app.get(root, handle(async () => dashboard()));
  app.post(`${root}/verifier`, handle(async () => dashboard(true)));
  app.put(root, handle(async (req, actor) => { await saveSettings(settingsInput.parse(req.body), actor); }));
  app.get(`${root}/qr`, async (req, res) => {
    res.set({ "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" });
    try {
      await requireDirection(req);
      const format = z.enum(["png", "svg"]).parse(req.query.format), link = reviewLinks((await currentSettings(true)).value).write;
      const options = { errorCorrectionLevel: "Q" as const, margin: 4, color: { dark: "#3f2c22ff", light: "#ffffffff" } };
      if (req.query.apercu !== "1") res.attachment(`avis-google-maison-beaux-lieux.${format}`);
      if (format === "png") res.type("png").send(await QRCode.toBuffer(link, { ...options, width: 1200 }));
      else res.type("svg").send(await QRCode.toString(link, { ...options, type: "svg" }));
    } catch (error) {
      const status = error instanceof Refused || (error as { status?: number }).status ? (error as { status: number }).status : error instanceof z.ZodError ? 400 : 503;
      res.status(status).json({ message: status === 401 || status === 403 ? "Accès réservé à la direction." : "QR code indisponible." });
    }
  });
}
