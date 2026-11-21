import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { Express, Request } from "express";
import { z } from "zod";
import { conversionReceipts, conversionTicket, measureRequest, measureRoutes, type MeasureChoice } from "@shared/measurement";
import { SITE_URL } from "@shared/seo";
import { db } from "./db";
import { limit, SupportError } from "./support/service";

const cookie = "mbl_audience";
const ttl = 180 * 86400_000;
const root = "/api/mesure";
const ticketLife = 10 * 60_000;
type Config = { id: string; secret: string; signer: string };
type Protocol = {
  client_id: string;
  consent: { ad_user_data: "DENIED"; ad_personalization: "DENIED" };
  events: { name: string; params: Record<string, string | number> }[];
};
export function measurementConfig(): Config | null {
  if (process.env.NODE_ENV === "test") return null;
  const { GA4_MEASUREMENT_ID: id, GA4_API_SECRET: secret, SESSION_SECRET: signer } = process.env;
  return id && /^G-[A-Z0-9]{5,20}$/.test(id) && secret && signer ? { id, secret, signer } : null;
}

function sign(value: string, config: Config) {
  return createHmac("sha256", config.signer).update(`audience:v1:${value}`).digest("hex");
}

function consent(req: Request, config: Config | null): { choice: MeasureChoice; client?: string } {
  const found = req.get("cookie")?.split(";").map(v => v.trim()).find(v => v.startsWith(`${cookie}=`))?.slice(cookie.length + 1);
  if (found === "refused") return { choice: "refused" };
  if (!config || !found || !/^[a-f0-9-]{36}\.\d{13}\.[a-f0-9]{64}$/.test(found)) return { choice: "unset" };
  const [client, expiry, mac] = found.split(".");
  const expected = sign(`${client}.${expiry}`, config);
  return Number(expiry) > Date.now() && timingSafeEqual(Buffer.from(mac), Buffer.from(expected))
    ? { choice: "accepted", client } : { choice: "unset" };
}

type Conversion = Omit<z.input<typeof conversionTicket>, "nonce" | "until">;
export function issueConversion(req: Request, conversion: Conversion, settings = measurementConfig) {
  const config = settings();
  const { client } = consent(req, config);
  if (!config || !client || req.session?.userId) return undefined;
  const encoded = Buffer.from(JSON.stringify(conversionTicket.parse({ ...conversion, nonce: randomUUID(), until: Date.now() + ticketLife }))).toString("base64url");
  return `${encoded}.${sign(`conversion:${client}:${encoded}`, config)}`;
}

function readTicket(ticket: string | undefined, client: string, config: Config) {
  if (!ticket) return undefined;
  const [encoded, sig] = ticket.split(".");
  if (!timingSafeEqual(Buffer.from(sig), Buffer.from(sign(`conversion:${client}:${encoded}`, config)))) return undefined;
  try {
    const value = conversionTicket.parse(JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")));
    return value.until > Date.now() ? value : undefined;
  } catch { return undefined; }
}

async function sendGA(payload: Protocol, config: Config) {
  const endpoint = new URL("https://region1.google-analytics.com/mp/collect");
  endpoint.searchParams.set("measurement_id", config.id);
  endpoint.searchParams.set("api_secret", config.secret);
  const result = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload), redirect: "error", signal: AbortSignal.timeout(3000) });
  if (!result.ok) throw new Error("Mesure d’audience indisponible.");
}

export function registerMeasurement(app: Express, settings = measurementConfig, deliver = sendGA) {
  app.use(root, (_req, res, next) => { res.set({ "Referrer-Policy": "no-referrer", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" }); next(); });
  app.get(root, (req, res) => {
    const config = settings();
    res.json({ available: Boolean(config), choice: consent(req, config).choice });
  });
  app.post(`${root}/consentement`, (req, res) => {
    const config = settings();
    const parsed = z.object({ choice: z.enum(["accepted", "refused"]) }).strict().safeParse(req.body);
    if (!parsed.success || req.get("X-Site-Request") !== "1" || !req.is("application/json")) return res.status(400).json({ message: "Choix invalide." });
    if (parsed.data.choice === "accepted" && !config) return res.status(503).json({ message: "La mesure d’audience n’est pas configurée." });
    const old = consent(req, config);
    const base = `${old.client || randomUUID()}.${Date.now() + ttl}`;
    const value = parsed.data.choice === "refused" ? "refused" : `${base}.${sign(base, config!)}`;
    res.cookie(cookie, value, { path: "/api", maxAge: ttl, secure: req.secure || process.env.NODE_ENV === "production", httpOnly: true, sameSite: "strict" });
    return res.json({ available: Boolean(config), choice: parsed.data.choice });
  });
  app.post(`${root}/evenement`, async (req, res) => {
    const config = settings();
    const approval = consent(req, config);
    if (!config || approval.choice !== "accepted" || !approval.client || req.session?.userId) return res.sendStatus(204);
    const event = measureRequest.safeParse(req.body);
    if (!event.success || req.get("X-Site-Request") !== "1" || !req.is("application/json")) return res.status(400).json({ message: "Événement non autorisé." });
    const { name, route, session, ticket } = event.data;
    const isConversion = conversionReceipts.safeParse(name).success;
    const conversion = isConversion ? readTicket(ticket, approval.client, config) : undefined;
    if ((isConversion && conversion?.name !== name) || (!isConversion && ticket)) return res.sendStatus(400);
    const { trainingId, spaceId, sessionId } = conversion ?? event.data;
    const placement = conversion ? "form" : event.data.placement;
    const [path, title] = measureRoutes[route];
    const payload: Protocol = { client_id: approval.client, consent: { ad_user_data: "DENIED", ad_personalization: "DENIED" },
      events: [{ name, params: { page_location: `${SITE_URL}${path}`, page_title: title, page_referrer: "",
        session_id: session, ...(trainingId && { training_id: trainingId }),
        ...(spaceId && { space_id: spaceId }), ...(sessionId && { course_session_id: sessionId }),
        ...(placement && { placement }) } }] };
    try {
      await limit(db, "audience-ip", req.ip ?? "unknown", 360, 15 * 60_000);
      if (res.destroyed) return;
      if (conversion) await limit(db, "audience-conversion", conversion.nonce, 1, ticketLife);
      if (res.destroyed) return;
      await deliver(payload, config);
    } catch (error) {
      if (error instanceof SupportError) return res.sendStatus(429);
      // Never log the endpoint query, payload or client identifiers.
      console.error("Mesure d’audience : transmission indisponible");
    }
    return res.sendStatus(204);
  });
}
