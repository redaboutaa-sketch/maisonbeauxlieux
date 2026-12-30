import type { Express, Request, RequestHandler } from "express";
import { z } from "zod";
import { teamApi } from "../commercial/routes";
import { getActor, SupportError } from "../support/service";
import * as s from "./service";

const uuid = z.string().uuid();
const api = (run: (req: Request) => Promise<unknown>) => teamApi("E-learning", run);
const param = (req: Request, name = "id") => uuid.parse(req.params[name]);
function user(req: Request) {
  if (!req.session.userId) throw new SupportError(401, "Connectez-vous pour continuer.");
  return req.session.userId;
}
/** Suivi des stagiaires : direction et responsable planning. Contenus et attestations : direction. */
async function lead(req: Request, direction = false) {
  const actor = await getActor(user(req), true);
  if (!actor || !(direction ? ["direction"] : ["direction", "planning"]).includes(actor.role ?? "")) throw new SupportError(403, direction ? "Réservé à la direction." : "Accès réservé à la direction et au responsable planning.");
  return actor;
}
const file = (run: (req: Request) => Promise<{ name: string; data: string }>): RequestHandler => async (req, res) => {
  res.set({ "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "X-Content-Type-Options": "nosniff" });
  try {
    const { name, data } = await run(req);
    const encoded = encodeURIComponent(name.toLowerCase().endsWith(".pdf") ? name : `${name}.pdf`).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
    res.type("application/pdf").set("Content-Disposition", `inline; filename*=UTF-8''${encoded}`).send(Buffer.from(data, "base64"));
  } catch (error) { res.status(error instanceof SupportError ? error.status : error instanceof z.ZodError ? 400 : 503).json({ message: error instanceof SupportError ? error.message : "Document indisponible." }); }
};

export function registerElearning(app: Express) {
  const T = "/api/team/elearning", L = "/api/elearning";
  app.get(T, api(async req => { const actor = await lead(req); return { ...await s.teamOverview(), direction: actor.role === "direction" }; }));
  app.post(`${T}/modules`, api(async req => s.saveModule(await lead(req, true), s.moduleInput.parse(req.body))));
  app.put(`${T}/modules/:id`, api(async req => s.saveModule(await lead(req, true), s.moduleInput.parse(req.body), param(req))));
  app.post(`${T}/modules/:id/lecons`, api(async req => { await lead(req, true); return s.saveLesson(param(req), s.lessonInput.parse(req.body)); }));
  app.put(`${T}/modules/:id/lecons/:lesson`, api(async req => { await lead(req, true); return s.saveLesson(param(req), s.lessonInput.parse(req.body), param(req, "lesson")); }));
  app.post(`${T}/modules/:id/ordre`, api(async req => { await lead(req, true); return s.orderLessons(param(req), z.array(uuid).max(200).parse(req.body?.ids)); }));
  app.post(`${T}/modules/:id/lecons/:lesson/retrait`, api(async req => { await lead(req, true); return s.removeLesson(param(req), param(req, "lesson")); }));
  app.post(`${T}/modules/:id/inscriptions`, api(async req => s.enrol(await lead(req), param(req), z.string().trim().email("Adresse e-mail invalide.").max(254).parse(req.body?.email))));
  app.post(`${T}/acces/:id`, api(async req => { await lead(req); return s.setAccess(param(req), z.boolean().parse(req.body?.revoked)); }));
  app.post(`${T}/acces/:id/pratique`, api(async req => s.validatePractical(await lead(req), param(req), z.boolean().parse(req.body?.done))));
  app.post(`${T}/acces/:id/attestation`, api(async req => s.deliverCertificate(await lead(req, true), param(req), s.certificateInput.parse(req.body))));
  app.get(`${T}/lecons/:id/fichier`, file(async req => { await lead(req); return s.lessonFile(param(req), null); }));

  app.get(L, api(async req => s.learnerModules(user(req))));
  app.get(`${L}/lecons/:id/fichier`, file(async req => s.lessonFile(param(req), user(req))));
  app.get(`${L}/:id`, api(async req => s.learnerModule(user(req), param(req))));
  app.post(`${L}/:id/lecons/:lesson`, api(async req => s.completeLesson(user(req), param(req), param(req, "lesson"), s.answersInput.parse(req.body))));
  app.post(`${L}/:id/question`, api(async req => s.askTrainer(user(req), param(req), s.messageInput.parse(req.body))));
  app.get(`${L}/:id/attestation`, file(async req => s.certificateFile(param(req), user(req))));
}
