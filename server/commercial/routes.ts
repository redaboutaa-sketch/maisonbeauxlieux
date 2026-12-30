import type { Express, Request, RequestHandler } from "express";
import { z } from "zod";
import { getActor, SupportError } from "../support/service";
import * as s from "./service";

const uuid = z.string().uuid();
export function teamApi(name: string, run: (req: Request) => Promise<unknown>): RequestHandler {
  return async (req, res) => {
    res.set({ "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" });
    try {
      if (req.method !== "GET" && (!req.is("application/json") || req.get("x-site-request") !== "1")) throw new SupportError(403, "Action refusée. Actualisez la page et réessayez.");
      res.json(await run(req));
    } catch (error) {
      if (error instanceof SupportError) res.status(error.status).json({ message: error.message });
      else if (error instanceof z.ZodError) {
        const message = error.issues[0]?.message;
        res.status(400).json({ message: message && !/^(Invalid|Required|Expected|Unrecognized|String|Number|Array)/.test(message) ? message : "Vérifiez les champs du formulaire." });
      } else { console.error(`${name} : opération indisponible`); res.status(503).json({ message: "Service momentanément indisponible. Réessayez dans quelques instants." }); }
    }
  };
}
async function team(req: Request) {
  if (!req.session.userId) throw new SupportError(401, "Connectez-vous pour continuer.");
  const actor = await getActor(req.session.userId, true);
  if (!actor) throw new SupportError(403, "Accès réservé à l’équipe.");
  return actor;
}
export function registerCommercial(app: Express) {
  const T = "/api/team/commercial", api = (run: (req: Request) => Promise<unknown>) => teamApi("Suivi commercial", run);
  const id = (req: Request) => uuid.parse(req.params.id);
  app.get(`${T}/prospects`, api(async req => s.prospects(await team(req), req.query.vue === "closes" ? "closed" : "open")));
  app.post(`${T}/prospects/:id`, api(async req => s.followUp(await team(req), id(req), s.followUpInput.parse(req.body))));
  app.get(`${T}/chiffres`, api(async req => {
    const q = z.object({ from: z.string().max(10), to: z.string().max(10) }).parse(req.query);
    return s.figures(await team(req), q.from, q.to);
  }));
  app.get(`${T}/heures`, api(async req => s.offeredHours(await team(req))));
  app.post(`${T}/heures`, api(async req => s.grantHours(await team(req), uuid.parse(req.body?.dossierId))));
  app.get(`${T}/heures/:id/locations`, api(async req => s.grantRentals(await team(req), id(req))));
  app.post(`${T}/heures/:id/locations`, api(async req => s.useHours(await team(req), id(req), uuid.parse(req.body?.rentalId))));
  app.post(`${T}/heures/:id/retrait`, api(async req => s.cancelGrant(await team(req), id(req), z.string().max(300).parse(req.body?.reason ?? ""))));
  app.post(`${T}/locations/:id/detacher`, api(async req => s.releaseHours(await team(req), id(req))));
}
