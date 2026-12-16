import type { Express, Request, RequestHandler } from "express";
import { commercialIndicators } from "./commercial";
import { z } from "zod";
import { dateKey, monthKey, agendaId } from "@shared/agenda";
import { getActor, SupportError } from "../support/service";
import { board, monthSummary, overview, requestList, fiche, search, reservations, sessionImpact, type RequestView } from "./board";
import {
  attachSession, convertInput, convertQuestion, createTeamRequest, grantRole, moveDossier, moveInput, previewMove, resolveAlert,
  revokeRole, setRetroGrant, takeThread, teamMembers, teamRequestInput, updateSetting, withdrawMove,
} from "./actions";
import { regularize, retroInput, retroPreview } from "./retro";
import { and, desc, eq, sql } from "drizzle-orm";
import { agendaEvents, users } from "@shared/schema";
import { db } from "../db";
import { cancelForfaitSlot, correctForfaitUse, forfaitLedger, recordPurchaseDate } from "./credit";
import { packAdmin, setPackStatus } from "./packs";
import { fixedDecisions, permissionsFor, readSettings, settingDefaults, settingLabels, type SettingKey } from "./permissions";
import { setVatRate, taxConfig } from "../tarif/tax";
import { vatRates } from "@shared/vat";

const uuid = z.string().uuid();
const id = z.coerce.number().pipe(agendaId);
async function team(req: Request) {
  if (!req.session.userId) throw new SupportError(401, "Connectez-vous pour accéder au planning.");
  const found = await getActor(req.session.userId, true);
  if (!found) throw new SupportError(403, "Accès réservé à l’équipe.");
  return found;
}
function api(run: (req: Request) => Promise<unknown>): RequestHandler {
  return async (req, res) => {
    res.set({ "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" });
    try {
      if (req.method !== "GET" && (!req.is("application/json") || req.get("x-site-request") !== "1")) throw new SupportError(403, "Action refusée. Actualisez la page et réessayez.");
      res.json(await run(req));
    } catch (error) {
      if (error instanceof SupportError) res.status(error.status).json({ message: error.message, ...(error.details ?? {}) });
      else if (error instanceof z.ZodError) res.status(400).json({ message: "Vérifiez les champs obligatoires et le format des informations." });
      else { console.error("Planning : opération indisponible", error instanceof Error ? error.message : ""); res.status(503).json({ message: "Service momentanément indisponible." }); }
    }
  };
}

export function registerPlanningRoutes(app: Express) {
  const base = "/api/team/planning";
  app.get(`${base}/me`, api(async req => {
    const actor = await team(req);
    return { role: actor.role, permissions: await permissionsFor(actor) };
  }));
  app.get(`${base}/overview`, api(async req => overview(await team(req))));
  // Indicateurs commerciaux (direction) : période en jours de Paris, données réelles uniquement.
  app.get(`${base}/commercial`, api(async req => {
    const q = z.object({ from: z.string().max(10), to: z.string().max(10) }).parse(req.query);
    return commercialIndicators(await team(req), q.from, q.to);
  }));
  app.get(`${base}/board`, api(async req => {
    const q = z.object({ from: z.string().pipe(dateKey), days: z.coerce.number().int().min(1).max(8).default(7), space: id.optional(), history: z.enum(["0", "1"]).optional() }).parse(req.query);
    return board(await team(req), { from: q.from, days: q.days, space: q.space, history: q.history === "1" });
  }));
  app.get(`${base}/summary`, api(async req => {
    const q = z.object({ month: z.string().pipe(monthKey), space: id.optional() }).parse(req.query);
    return monthSummary(await team(req), q.month, q.space);
  }));
  app.get(`${base}/requests`, api(async req => {
    const q = z.object({ view: z.enum(["todo", "waiting", "unassigned", "unread", "mine", "confirmed", "closed", "retro", "all"]).default("todo"),
      when: z.enum(["upcoming", "past"]).optional(), sort: z.enum(["created", "oldest", "slot"]).optional(),
      type: z.enum(["rental", "training", "interest", "question"]).optional(), q: z.string().trim().max(160).optional(),
      period: z.coerce.number().int().refine(v => [7, 30, 90, 365].includes(v)).optional(), page: z.coerce.number().int().min(0).max(5000).default(0) }).parse(req.query);
    return requestList(await team(req), { ...q, view: q.view as RequestView, q: q.q || undefined });
  }));
  app.post(`${base}/requests`, api(async req => createTeamRequest(await team(req), teamRequestInput.parse(req.body))));
  app.get(`${base}/fiche/:id`, api(async req => fiche(await team(req), uuid.parse(req.params.id))));
  app.get(`${base}/search`, api(async req => search(await team(req), z.string().trim().min(2).max(160).parse(req.query.q))));
  app.get(`${base}/reservations`, api(async req => reservations(await team(req), z.enum(["upcoming", "past", "cancelled", "completed", "unpaid"]).default("upcoming").parse(req.query.filter))));
  // Gestion rétroactive (réglage de la direction, permission vérifiée côté serveur à chaque appel).
  app.post(`${base}/dossiers/:id/retro/preview`, api(async req => retroPreview(await team(req), uuid.parse(req.params.id),
    z.object({ spaceId: id.optional(), slot: z.object({ start: z.string().max(40), end: z.string().max(40) }).strict().optional() }).strict().parse(req.body))));
  app.post(`${base}/dossiers/:id/retro`, api(async req => regularize(await team(req), uuid.parse(req.params.id), retroInput.parse(req.body))));
  app.get(`${base}/sessions/:id/impact`, api(async req => sessionImpact(await team(req), uuid.parse(req.params.id))));
  app.post(`${base}/threads/:id/take`, api(async req => takeThread(await team(req), uuid.parse(req.params.id))));
  app.post(`${base}/threads/:id/convert`, api(async req => convertQuestion(await team(req), uuid.parse(req.params.id), convertInput.parse(req.body))));
  app.post(`${base}/dossiers/:id/attach`, api(async req => attachSession(await team(req), uuid.parse(req.params.id),
    z.object({ key: z.string().uuid(), sessionId: z.string().uuid(), version: z.string().max(40).optional() }).strict().parse(req.body))));
  app.post(`${base}/dossiers/:id/move/preview`, api(async req => previewMove(await team(req), uuid.parse(req.params.id), moveInput.parse(req.body))));
  app.post(`${base}/dossiers/:id/move`, api(async req => moveDossier(await team(req), uuid.parse(req.params.id), moveInput.parse(req.body))));
  app.post(`${base}/dossiers/:id/move/withdraw`, api(async req => withdrawMove(await team(req), uuid.parse(req.params.id),
    z.object({ key: z.string().uuid().optional(), clientMessage: z.string().trim().min(4).max(700), internalReason: z.string().trim().max(700).optional() }).strict().parse(req.body))));
  app.post(`${base}/alerts/:id/resolve`, api(async req => resolveAlert(await team(req), id.parse(req.params.id), z.string().trim().min(4).max(400).parse(req.body?.reason))));
  app.post(`${base}/forfait-slots/:id/cancel`, api(async req => {
    const body = z.object({ reason: z.string().trim().min(4).max(700), correction: z.boolean().optional() }).strict().parse(req.body);
    return cancelForfaitSlot(id.parse(req.params.id), { team: await team(req) }, body.reason, { correction: body.correction });
  }));
  // Correction explicite de la direction après le début d'une réservation réglée par forfait (tracée).
  app.post(`${base}/dossiers/:id/forfait-correction`, api(async req => correctForfaitUse(await team(req), uuid.parse(req.params.id),
    z.object({ reason: z.string().trim().min(4).max(700) }).strict().parse(req.body).reason)));
  // Date d'achat validée (direction) : ouvre la validité de 12 mois, jamais rétroactivement.
  app.put(`${base}/forfaits/:id/purchase-date`, api(async req => {
    const body = z.object({ date: z.string(), reason: z.string().trim().min(4).max(400) }).strict().parse(req.body);
    return recordPurchaseDate(await team(req), id.parse(req.params.id), body.date, body.reason);
  }));
  app.get(`${base}/forfaits`, api(async req => forfaitLedger(await team(req), req.query.booking ? id.parse(req.query.booking) : undefined)));
  // Administration › Packs d'heures : catalogue, packs détenus, désactivation ou réactivation tracée (direction).
  app.get(`${base}/packs`, api(async req => packAdmin(await team(req))));
  app.post(`${base}/packs/:id/status`, api(async req => {
    const body = z.object({ status: z.enum(["confirmed", "cancelled", "refunded"]), reason: z.string().trim().min(4).max(400) }).strict().parse(req.body);
    return setPackStatus(await team(req), id.parse(req.params.id), body);
  }));
  app.get(`${base}/team`, api(async req => {
    const actor = await team(req);
    const settings = await readSettings();
    const history = await db.select({ to: agendaEvents.to, reason: agendaEvents.reason, at: agendaEvents.at, data: agendaEvents.data, first: users.firstName, last: users.lastName })
      .from(agendaEvents).leftJoin(users, eq(users.id, agendaEvents.actorId)).where(and(eq(agendaEvents.field, "setting"), sql`${agendaEvents.threadId} is null`)).orderBy(desc(agendaEvents.id)).limit(200);
    return { members: await teamMembers(actor), settings: Object.entries(settingLabels).map(([key, label]) => {
      const row = settings.rows.find(r => r.key === key);
      return { key, label, enabled: row?.enabled ?? settingDefaults[key as SettingKey], reason: row?.reason ?? (row ? null : ["rules_derogation", "pack_online_sales", "confirmed_online_payment", "training_online_payment", "retro_management", "past_online_payment", "hourly_prices_ht", "seat_booking"].includes(key) ? "Non validée : désactivée par défaut" : "Décision de la direction du 29/11/2026 (valeur par défaut)"), updatedAt: row?.updatedAt?.toISOString() ?? null,
        history: history.filter(h => (h.data as { key?: string } | null)?.key === key).slice(0, 5).map(h => ({ to: h.to, reason: h.reason, at: h.at.toISOString(), by: h.first ? `${h.first} ${h.last?.[0] ?? ""}.`.trim() : null })) };
    }), decisions: fixedDecisions,
      // Taux de TVA confirmé par la direction (aucun par défaut) et son historique.
      vat: { rateBp: (await taxConfig()).vatRateBp, rates: Object.entries(vatRates).map(([bp, label]) => ({ bp: Number(bp), label })),
        history: history.filter(h => (h.data as { key?: string } | null)?.key === "vat_rate").slice(0, 5).map(h => ({ to: h.to, reason: h.reason, at: h.at.toISOString(), by: h.first ? `${h.first} ${h.last?.[0] ?? ""}.`.trim() : null })) } };
  }));
  app.put(`${base}/team/vat-rate`, api(async req => {
    const body = z.object({ rateBp: z.number().int().nullable(), reason: z.string().trim().min(4).max(400), confirmed: z.literal(true) }).strict().parse(req.body);
    return setVatRate(await team(req), body.rateBp, body.reason);
  }));
  app.post(`${base}/team/roles`, api(async req => grantRole(await team(req), z.object({
    email: z.string().trim().email().max(254).transform(v => v.toLowerCase()), role: z.enum(["planning", "accueil"]), verified: z.literal(true) }).strict().parse(req.body))));
  app.post(`${base}/team/roles/:id/revoke`, api(async req => revokeRole(await team(req), id.parse(req.params.id))));
  app.put(`${base}/team/retro-grants/:id`, api(async req => {
    const body = z.object({ enabled: z.boolean(), reason: z.string().trim().min(4).max(400) }).strict().parse(req.body);
    return setRetroGrant(await team(req), id.parse(req.params.id), body.enabled, body.reason);
  }));
  app.put(`${base}/team/settings/:key`, api(async req => {
    const body = z.object({ enabled: z.boolean(), reason: z.string().trim().min(4).max(400) }).strict().parse(req.body);
    return updateSetting(await team(req), z.string().max(60).parse(req.params.key), body.enabled, body.reason);
  }));
}
