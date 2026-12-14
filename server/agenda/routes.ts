import { issueConversion } from "../measurement";
import type { Express, Request, RequestHandler } from "express";
import { z } from "zod";
import { agendaId, dateKey, fundingModes, keys, monthKey, rentalForm, rentalQuoteInput, scheduleInput, sessionInput, slotInput, trainingForm, trainingQuoteInput, yyyyMm } from "@shared/agenda";
import { getActor, limit, SupportError } from "../support/service";
import { db } from "../db";
import { eq } from "drizzle-orm";
import { users } from "@shared/schema";
import { answerProposal, assessRental, decideDossier, decisionInput, dossierDetail, submitAgenda, teamDossiers } from "./dossiers";
import { addBlock, planning, releaseBlock, roomConfiguration, savePolicy, validLocal, validSlot } from "./rooms";
import { priceTraining, publicSessions, saveSession, teamSessions } from "./sessions";

const uuid = z.string().uuid();
const id = z.coerce.number().pipe(agendaId);
const day = z.string().pipe(dateKey);
const reason = z.string().trim().min(4).max(400);
async function actor(req: Request, kind: "client" | "team" | "admin") {
  if (!req.session.userId) throw new SupportError(401, "Connectez-vous pour accéder à ce dossier.");
  const found = await getActor(req.session.userId, kind !== "client");
  // Règles d'espace, blocages, sessions et ancien planning : direction (admin) et responsable planning.
  if (!found || (kind === "admin" && found.mode !== "admin" && found.role !== "planning")) throw new SupportError(403, "Accès non autorisé.");
  return found;
}
function api(run: (req: Request) => Promise<unknown>, shared = false): RequestHandler {
  return async (req, res) => {
    if (!shared) res.set({ "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" });
    else res.set({ "Cache-Control": "no-cache", "X-Robots-Tag": "noindex" });
    try {
      if (req.method !== "GET" && (!req.is("application/json") || req.get("x-site-request") !== "1")) {
        throw new SupportError(403, "Action refusée. Actualisez la page et réessayez.");
      }
      const result = await run(req);
      res.json(result);
    } catch (error) {
      if (error instanceof SupportError) res.status(error.status).json({ message: error.message });
      else if (error instanceof z.ZodError) res.status(400).json({ message: "Vérifiez les champs obligatoires et le format des informations." });
      else { console.error("Agenda : opération indisponible"); res.status(503).json({ message: "Service momentanément indisponible." }); }
    }
  };
}

export function registerAgendaRoutes(app: Express, ticket = issueConversion) {
  app.get("/api/agenda/calendar", api(async req => {
    const filter = z.object({ month: monthKey.optional(), months: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])(,20\d{2}-(0[1-9]|1[0-2])){0,11}$/).optional(), training: z.string().regex(/^[a-z0-9-]{1,100}$/).optional(),
      availability: z.enum(["open", "waitlist", "closed", "cancelled"]).optional(), upcoming: z.literal("1").optional(),
    }).parse(req.query);
    // Plusieurs mois (ex. 2027-01,2027-02) : sessions de chacun des mois choisis, triées par date.
    const months = filter.months ? Array.from(new Set(filter.months.split(","))).sort() : [filter.month ?? yyyyMm()];
    const lists = await Promise.all(months.map(month => {
      const start = `${month}-01`;
      const next = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 1)).toISOString().slice(0, 10);
      return publicSessions({ slug: filter.training, availability: filter.availability,
        from: filter.upcoming ? undefined : validLocal(`${start}T00:00`), to: filter.upcoming ? undefined : validLocal(`${next}T00:00`) });
    }));
    const seen = new Set<string>();
    return lists.flat().filter(s => !seen.has(s.id) && seen.add(s.id)).sort((a, b) => a.slots[0].start.localeCompare(b.slots[0].start));
  }, true));
  app.get("/api/agenda/training/:id", api(async req => publicSessions({ id: id.parse(req.params.id) }), true));
  app.post("/api/agenda/training/quote", api(async req => {
    await limit(db, "agenda-quote", req.ip ?? "unknown", 100, 15 * 60_000);
    return priceTraining(db, trainingQuoteInput.parse(req.body));
  }));
  app.post("/api/agenda/rental/quote", api(async req => {
    await limit(db, "agenda-quote", req.ip ?? "unknown", 100, 15 * 60_000);
    const data = rentalQuoteInput.parse(req.body);
    return assessRental(db, data, validSlot(data.slot));
  }));
  app.post("/api/agenda/training", api(async req => {
    const input = trainingForm.parse(req.body);
    const { threadId: _thread, ...receipt } = await submitAgenda("training", input, req.ip ?? "unknown");
    return { ...receipt, audienceTicket: receipt.created ? ticket(req, {
      name: input.sessionId ? "submit_training_application" : "submit_training_date_interest",
      trainingId: input.trainingId, sessionId: input.sessionId ?? undefined,
    }) : undefined };
  }));
  app.post("/api/agenda/rental", api(async req => {
    const input = rentalForm.parse(req.body);
    // Client connecté qui dépose la demande à l'adresse de son compte : rattachée d'office, comme dans l'application (même suivi,
    // même paiement). Une autre adresse garde le rattachement par code, pour ne jamais lier la demande d'un tiers.
    let origin: { clientId: number; channel: "site" } | undefined;
    if (req.session.userId) {
      const [account] = await db.select({ email: users.email }).from(users).where(eq(users.id, req.session.userId));
      if (account && account.email.trim().toLowerCase() === input.email.trim().toLowerCase()) origin = { clientId: req.session.userId, channel: "site" };
    }
    const { threadId: _thread, ...receipt } = await submitAgenda("rental", input, req.ip ?? "unknown", origin);
    return { ...receipt, audienceTicket: receipt.created ? ticket(req, { name: "submit_space_request", spaceId: input.spaceId }) : undefined };
  }));
  app.get("/api/agenda/my/:threadId", api(async req => dossierDetail(uuid.parse(req.params.threadId), await actor(req, "client"))));
  app.post("/api/agenda/my/:threadId/proposal", api(async req => {
    const data = z.object({ version: z.string().regex(/^\d{1,10}$/), accept: z.boolean() }).strict().parse(req.body);
    return answerProposal(uuid.parse(req.params.threadId), await actor(req, "client"), data.version, data.accept);
  }));

  const admin = "/api/admin/agenda";
  app.get(`${admin}/sessions`, api(async req => { await actor(req, "admin"); return teamSessions(); }));
  app.post(`${admin}/sessions`, api(async req => {
    const member = await actor(req, "admin");
    return saveSession(null, sessionInput.parse(req.body), member.id);
  }));
  app.patch(`${admin}/sessions/:id`, api(async req => {
    const member = await actor(req, "admin");
    return saveSession(uuid.parse(req.params.id), sessionInput.parse(req.body), member.id);
  }));
  app.get(`${admin}/rooms/:id`, api(async req => { await actor(req, "admin"); return roomConfiguration(db, id.parse(req.params.id)); }));
  app.put(`${admin}/rooms/:id`, api(async req => {
    await savePolicy(id.parse(req.params.id), scheduleInput.parse(req.body), (await actor(req, "admin")).id);
    return { ok: true };
  }));
  app.get(`${admin}/planning`, api(async req => {
    await actor(req, "admin");
    const data = z.object({ from: day, to: day, space: id.optional() }).parse(req.query);
    const from = validLocal(`${data.from}T00:00`);
    const to = validLocal(`${data.to}T00:00`);
    if (to <= from || to.getTime() - from.getTime() > 8 * 86_400_000) throw new SupportError(400, "Sélectionnez un jour ou une semaine.");
    return planning(from.toISOString(), to.toISOString(), data.space);
  }));
  app.post(`${admin}/blocks`, api(async req => {
    const member = await actor(req, "admin");
    const data = z.object({ spaceId: agendaId, type: z.enum(["block", "closure"]), slot: slotInput, reason }).strict().parse(req.body);
    return addBlock(data.spaceId, validSlot(data.slot, 31 * 24), data.type, data.reason, member.id);
  }));
  app.post(`${admin}/blocks/:id/release`, api(async req =>
    releaseBlock(uuid.parse(req.params.id), reason.parse(req.body?.reason), (await actor(req, "admin")).id)));

  const team = "/api/team/agenda";
  app.get(`${team}/dossiers`, api(async req => teamDossiers(await actor(req, "team"), z.object({
    kind: z.enum(["training", "interest", "rental"]).optional(), status: z.string().regex(/^[a-z_]{1,24}$/).optional(),
    id: id.optional(), session: uuid.optional(), funding: z.enum(keys(fundingModes)).optional(), page: z.coerce.number().int().min(0).max(5000).default(0),
  }).parse(req.query))));
  app.get(`${team}/dossiers/:id`, api(async req => dossierDetail(uuid.parse(req.params.id), await actor(req, "team"))));
  app.patch(`${team}/dossiers/:id`, api(async req => decideDossier(uuid.parse(req.params.id), await actor(req, "team"), decisionInput.parse(req.body))));
}
