import type { Express, Request, RequestHandler } from "express";
import { z } from "zod";
import { getActor, limit, SupportError } from "../support/service";
import { db } from "../db";
import { mailSettings } from "../support/mail";
import * as s from "./service";

const uuid = z.string().uuid();
const link = z.object({ id: uuid, token: z.string().min(20).max(100) }).strict();
function api(run: (req: Request) => Promise<unknown>): RequestHandler {
  return async (req, res) => {
    res.set({ "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" });
    try {
      if (req.method !== "GET" && (!req.is("application/json") || req.get("x-site-request") !== "1")) throw new SupportError(403, "Action refusée. Actualisez la page et réessayez.");
      res.json(await run(req));
    } catch (error) {
      if (error instanceof SupportError) res.status(error.status).json({ message: error.message, ...(error.details ?? {}) });
      else if (error instanceof z.ZodError) res.status(400).json({ message: error.issues[0]?.message && !/^(Invalid|Required|Expected|Unrecognized|String|Number)/.test(error.issues[0].message) ? error.issues[0].message : "Vérifiez les champs obligatoires." });
      else { console.error("Modèles : opération indisponible"); res.status(503).json({ message: "Service momentanément indisponible. Réessayez dans quelques instants." }); }
    }
  };
}
/** Direction et responsable planning : les réponses au questionnaire ne sont jamais ouvertes aux autres accès. */
async function lead(req: Request) {
  if (!req.session.userId) throw new SupportError(401, "Connectez-vous pour continuer.");
  const actor = await getActor(req.session.userId, true);
  if (!actor || !["direction", "planning"].includes(actor.role ?? "")) throw new SupportError(403, "Accès réservé à la direction et au responsable planning.");
  return actor;
}
const id = (req: Request) => uuid.parse(req.params.id);

export function registerModeles(app: Express) {
  app.get("/api/modeles", async (_req, res) => {
    try { res.set("Cache-Control", "no-cache").json(await s.publicModeles()); } catch { res.status(503).json({ message: "Rendez-vous momentanément indisponibles." }); }
  });
  app.post("/api/modeles/reservations", api(async req => ({ ...await s.book(s.bookInput.parse(req.body), req.ip ?? ""), emailEnabled: mailSettings().enabled })));
  const own = (run: (id: string, token: string) => Promise<unknown>) => api(async req => {
    await limit(db, "modele-lien", req.ip ?? "", 60, 3600_000);
    const { id, token } = link.parse(req.body); return run(id, token);
  });
  app.post("/api/modeles/rendez-vous", own(s.appointment));
  app.post("/api/modeles/rendez-vous/annuler", own(s.clientCancel));
  app.post("/api/modeles/rendez-vous/accepter", own(s.clientAccept));

  const T = "/api/team/modeles";
  app.get(T, api(async req => { const actor = await lead(req); return { ...await s.teamModeles(), direction: actor.role === "direction" }; }));
  app.put(`${T}/reglages`, api(async req => {
    if ((await lead(req)).role !== "direction") throw new SupportError(403, "La publication est réservée à la direction.");
    return s.saveSettings(s.settingsInput.parse(req.body));
  }));
  app.post(`${T}/prestations`, api(async req => s.saveService(await lead(req), s.serviceInput.parse(req.body))));
  app.put(`${T}/prestations/:id`, api(async req => s.saveService(await lead(req), s.serviceInput.parse(req.body), id(req))));
  app.post(`${T}/creneaux`, api(async req => s.createSlot(await lead(req), s.slotInput.parse(req.body))));
  app.put(`${T}/creneaux/:id`, api(async req => { await lead(req); return s.updateSlot(id(req), s.slotInput.parse(req.body)); }));
  app.post(`${T}/creneaux/:id/annulation`, api(async req => s.cancelSlot(await lead(req), id(req), s.actionInput.shape.message.parse(req.body?.message ?? ""))));
  app.post(`${T}/creneaux/:id/reservations`, api(async req => s.addBooking(await lead(req), id(req), s.manualInput.parse(req.body))));
  app.post(`${T}/reservations/:id/action`, api(async req => s.bookingAction(await lead(req), id(req), s.actionInput.parse(req.body))));
  app.post(`${T}/reservations/:id/deplacement`, api(async req => s.moveBooking(await lead(req), id(req), uuid.parse(req.body?.slotId))));
}
