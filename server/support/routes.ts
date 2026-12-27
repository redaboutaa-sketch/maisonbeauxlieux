import { issueConversion } from "../measurement";
import type { Express, Request, RequestHandler } from "express";
import { and, asc, eq, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { supportAgents, supportMail, supportMailEvents, users } from "@shared/schema";
import { contactRequest } from "@shared/contact-request";
import { categoryKeys, claimRequest, referenceSchema, replyRequest, statusKeys } from "@shared/support";
import { db } from "../db";
import {
  SupportError, claimThread, createContact, editThread, getActor, getThread, listThreads, markRead,
  reissueClaim, sendReply, type Actor,
} from "./service";
import { mailHealth, retrySupportMail } from "./mail";

const uuid = z.string().uuid();
const positive = z.coerce.number().int().min(1).max(2147483647);
const reviewDays = z.coerce.number().int().min(1).max(3650).safeParse(process.env.SUPPORT_ARCHIVE_REVIEW_DAYS);
const filters = z.object({
  search: z.string().trim().max(160).optional(),
  category: z.enum(categoryKeys).optional(),
  status: z.enum(statusKeys).optional(),
  assignee: z.union([z.number().int().positive().max(2147483647), z.literal("none")]).optional(),
  page: z.number().int().min(0).max(10_000).default(0),
});

function safe(handler: (req: Request) => Promise<unknown>, status = 200): RequestHandler {
  return async (req, res) => {
    res.set({ "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" });
    try {
      if (req.method !== "GET" && (
        !req.is("application/json") || req.get("x-site-request") !== "1"
      )) throw new SupportError(403, "Action refusée. Actualisez la page et réessayez.");
      res.status(status).json(await handler(req));
    } catch (err) {
      if (err instanceof SupportError) res.status(err.status).json({ message: err.message });
      else if (err instanceof z.ZodError) res.status(400).json({ message: "Vérifiez les informations saisies puis réessayez." });
      else {
        console.error("Messagerie : opération indisponible");
        res.status(503).json({ message: "Service momentanément indisponible. Réessayez dans quelques instants." });
      }
    }
  };
}

async function actor(req: Request, team = false, admin = false): Promise<Actor> {
  if (!req.session.userId) throw new SupportError(401, "Connectez-vous pour accéder à vos messages.");
  const member = await getActor(req.session.userId, team);
  if (!member || (admin && member.mode !== "admin")) throw new SupportError(403, "Accès interdit.");
  return member;
}

export function registerSupportRoutes(app: Express, ticket = issueConversion) {
  app.post("/api/contact", safe(async req => {
    const input = contactRequest.parse(req.body);
    const contact = await createContact(input, req.ip ?? "unknown");
    const mail = mailHealth();
    const audienceTicket = contact.created ? ticket(req, { name: input.training || input.space ? "send_first_message" : "submit_contact" }) : undefined;
    return { ...contact, audienceTicket, emailEnabled: mail.enabled && mail.smtpConfigured && mail.siteConfigured };
  }));
  app.get("/api/support/access", safe(async req => {
    const team = req.session.userId ? await getActor(req.session.userId, true) : null;
    return { mode: team?.mode ?? null };
  }));
  app.post("/api/support/claim", safe(async req => {
    const user = await actor(req);
    const input = claimRequest.parse(req.body);
    return claimThread(user.id, input.reference, input.code);
  }));
  app.post("/api/support/reissue", safe(async req => {
    const user = await actor(req);
    await reissueClaim(user.id, referenceSchema.parse(req.body?.reference));
    return { ok: true };
  }, 202));
  app.get("/api/support/threads", safe(async req => {
    const who = await actor(req);
    const list = await listThreads(who, { page: z.coerce.number().int().min(0).max(10_000).default(0).parse(req.query.page) });
    if (who.mode !== "client") return list;
    // Client : statut de paiement de chaque demande (même calcul que l'application et que la fiche).
    const { clientPaymentSummaries } = await import("../payment/settlement-state");
    const payments = await clientPaymentSummaries(list.rows.filter(r => r.kind === "space_request" || r.kind === "training_application").map(r => r.id));
    return { ...list, rows: list.rows.map(r => ({ ...r, payment: payments.get(r.id) ?? null })) };
  }));
  app.post("/api/team/support/search", safe(async req => listThreads(await actor(req, true), filters.parse(req.body))));

  for (const team of [false, true]) {
    const base = team ? "/api/team/support/threads" : "/api/support/threads";
    app.get(`${base}/:id`, safe(async req =>
      getThread(uuid.parse(req.params.id), await actor(req, team), positive.optional().parse(req.query.before))));
    app.post(`${base}/:id/read`, safe(async req => {
      await markRead(uuid.parse(req.params.id), await actor(req, team), positive.parse(req.body?.through));
      return { ok: true };
    }));
    app.post(`${base}/:id/reply`, safe(async req =>
      sendReply(uuid.parse(req.params.id), await actor(req, team), replyRequest.parse(req.body), false)));
  }

  app.post("/api/team/support/threads/:id/note", safe(async req =>
    sendReply(uuid.parse(req.params.id), await actor(req, true), replyRequest.parse(req.body), true)));
  app.patch("/api/team/support/threads/:id", safe(async req => {
    const member = await actor(req, true);
    const input = z.object({
      status: z.enum(statusKeys).optional(),
      assigneeId: z.number().int().min(1).max(2147483647).nullable().optional(),
    }).strict().refine(v => v.status !== undefined || v.assigneeId !== undefined).parse(req.body);
    await editThread(uuid.parse(req.params.id), member, input);
    return { ok: true };
  }));
  app.get("/api/team/support/settings", safe(async req => {
    const member = await actor(req, true);
    const members = member.mode === "admin" ? await db.select({
      id: users.id, firstName: users.firstName, lastName: users.lastName, email: users.email, role: users.role,
    }).from(users).leftJoin(supportAgents, and(eq(supportAgents.userId, users.id), isNull(supportAgents.revokedAt)))
      .where(or(eq(users.role, "admin"), eq(users.id, supportAgents.userId))).orderBy(asc(users.lastName), asc(users.id)) : [];
    return { mode: member.mode, members, mail: mailHealth(), reviewDays: reviewDays.success ? reviewDays.data : null };
  }));
  app.post("/api/team/support/agents", safe(async req => {
    const member = await actor(req, true, true);
    const { email } = z.object({
      email: z.string().trim().email().max(254).transform(v => v.toLowerCase()),
      verified: z.literal(true),
    }).strict().parse(req.body);
    const [user] = await db.select({ id: users.id, role: users.role }).from(users).where(eq(users.email, email));
    if (!user || user.role !== "client") throw new SupportError(400, "Sélectionnez un compte client existant et vérifié par l’équipe.");
    await db.insert(supportAgents).values({ userId: user.id, grantedBy: member.id })
      .onConflictDoUpdate({ target: supportAgents.userId, set: { grantedBy: member.id, grantedAt: new Date(), revokedAt: null } });
    return { ok: true };
  }));
  app.delete("/api/team/support/agents/:id", safe(async req => {
    await actor(req, true, true);
    await db.update(supportAgents).set({ revokedAt: new Date() }).where(eq(supportAgents.userId, positive.parse(req.params.id)));
    return { ok: true };
  }));
  app.get("/api/team/support/mail/:id/events", safe(async req => {
    await actor(req, true, true);
    return db.select({
      id: supportMailEvents.id, status: supportMailEvents.status, reason: supportMailEvents.reason, at: supportMailEvents.createdAt,
      actor: users.firstName,
    }).from(supportMailEvents).leftJoin(users, eq(users.id, supportMailEvents.actorId))
      .where(eq(supportMailEvents.mailId, uuid.parse(req.params.id))).orderBy(asc(supportMailEvents.id)).limit(100);
  }));
  app.post("/api/team/support/mail/:id/retry", safe(async req => {
    const member = await actor(req, true, true);
    if (!mailHealth().enabled || !mailHealth().smtpConfigured || !mailHealth().siteConfigured) {
      throw new SupportError(409, "L’envoi d’e-mails n’est pas encore configuré.");
    }
    const id = uuid.parse(req.params.id);
    const [job] = await db.select({ kind: supportMail.kind }).from(supportMail).where(eq(supportMail.id, id));
    if (!job) throw new SupportError(404, "Envoi introuvable.");
    if (job.kind === "team" && !mailHealth().teamConfigured) throw new SupportError(409, "Le destinataire équipe n’est pas configuré.");
    await retrySupportMail(id, member.id);
    return { ok: true };
  }));
}
