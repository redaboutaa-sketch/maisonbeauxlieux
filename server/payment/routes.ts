// Routes du paiement en ligne : communes au site et à l'application (même API, mêmes contrôles).
import type { Express, Request, RequestHandler } from "express";
import { z } from "zod";
import { getActor, SupportError } from "../support/service";
import { permissionsFor } from "../planning/permissions";
import { db } from "../db";
import { and, eq } from "drizzle-orm";
import { paymentOrders, supportThreads } from "@shared/schema";
import { paymentConfig, paymentDiagnostic, stripeClient } from "./config";
import { settlementModes } from "./settlement-state";
import { clientSettlement, exemptSettlement, manualMethods, openSettlement, recordManualSettlement, sendPaymentLink, startSettlement, teamSettlement, voidSettlement } from "./settlement";
import { dateKey, money } from "@shared/agenda";
import { ownOrder, packSales, processEvent, recordEvent, reconcile, retryFulfillment, startCheckout, startPackCheckout, syncOrder, teamOrders, threadOrder, withdrawOrder } from "./service";

const uuid = z.string().uuid();
const surface = z.enum(["app", "site"]).default("site");

function api(run: (req: Request) => Promise<unknown>, shared = false): RequestHandler {
  return async (req, res) => {
    res.set(shared ? { "Cache-Control": "no-cache", "X-Robots-Tag": "noindex" } : { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" });
    try {
      if (req.method !== "GET" && (!req.is("application/json") || req.get("x-site-request") !== "1")) throw new SupportError(403, "Action refusée. Actualisez la page et réessayez.");
      res.json(await run(req));
    } catch (error) {
      if (error instanceof SupportError) res.status(error.status).json({ message: error.message });
      else if (error instanceof z.ZodError) res.status(400).json({ message: "Vérifiez les informations envoyées." });
      else { console.error("Paiement : opération indisponible"); res.status(503).json({ message: "Service de paiement momentanément indisponible." }); }
    }
  };
}
async function client(req: Request) {
  if (!req.session.userId) throw new SupportError(401, "Connectez-vous pour payer ou consulter un paiement.");
  return req.session.userId;
}
/** Paiements de l'équipe : responsable planning et direction (rôles existants), jamais l'accueil. */
async function team(req: Request) {
  if (!req.session.userId) throw new SupportError(401, "Connectez-vous.");
  const actor = await getActor(req.session.userId, true);
  if (!actor || actor.mode === "client") throw new SupportError(403, "Accès non autorisé.");
  const perms = await permissionsFor(actor);
  if (!perms.amounts || !["direction", "planning"].includes(perms.role)) throw new SupportError(403, "Réservé au responsable planning et à la direction.");
  return actor;
}

export function registerPaymentRoutes(app: Express) {
  // Webhook commun (site et application) : sans session utilisateur, signature Stripe vérifiée sur le corps brut.
  app.post("/api/payments/stripe/webhook", async (req, res) => {
    const config = paymentConfig();
    res.set({ "Cache-Control": "no-store" });
    if (!config.receiving) return res.status(503).json({ message: "Paiement non configuré" });
    const signature = req.get("stripe-signature");
    const raw = (req as unknown as { rawBody?: unknown }).rawBody;
    if (!signature || !Buffer.isBuffer(raw)) return res.status(400).json({ message: "Signature absente" });
    let event;
    try { event = stripeClient().webhooks.constructEvent(raw, signature, config.webhook); } catch { return res.status(400).json({ message: "Signature invalide" }); }
    let process = false;
    try { process = await recordEvent(event); } catch {
      // Base indisponible : pas d'accusé de réception, Stripe renverra l'événement.
      console.error("Paiement : événement non enregistré (nouvel envoi attendu)");
      return res.status(500).json({ message: "Enregistrement impossible" });
    }
    res.json({ received: true });
    if (process) setImmediate(() => { processEvent(event.id).catch(() => undefined); });
  });

  app.get("/api/payments/config", api(async () => {
    const config = paymentConfig();
    const packs = await packSales();
    // settlement : paiement des réservations confirmées tel que le client le vit (réglage de la direction + interrupteur général) ;
    // les deux interfaces en tirent leurs textes, sans valeur codée en dur.
    return { enabled: config.enabled, test: !config.livemode, settlement: await settlementModes(), packs: { enabled: packs.enabled, reason: packs.reason, validity: packs.enabled ? packs.rule(10)?.label ?? null : null,
      catalog: packs.catalog.map(({ hours, name, enabled, validity }) => ({ hours, name, enabled, validity })) } };
  }, true));

  // Location acceptée sous réserve du paiement : la commande ouverte du dossier du client.
  app.get("/api/payments/thread/:threadId", api(async req => {
    const userId = await client(req);
    const threadId = uuid.parse(req.params.threadId);
    const [thread] = await db.select({ clientId: supportThreads.clientId }).from(supportThreads).where(eq(supportThreads.id, threadId));
    if (!thread || thread.clientId !== userId) throw new SupportError(404, "Dossier introuvable.");
    // order : option « sous réserve du paiement » (parcours B) · settlement : règlement d'une réservation confirmée (parcours A).
    return { order: await threadOrder(threadId), settlement: await clientSettlement(userId, threadId) };
  }));
  // « Payer ma réservation » : le serveur calcule le reste à régler (aucun montant n'est lu dans la requête).
  app.post("/api/payments/thread/:threadId/settle", api(async req => {
    const userId = await client(req);
    const threadId = uuid.parse(req.params.threadId);
    const { surface: from } = z.object({ surface }).strict().parse(req.body ?? {});
    return startSettlement(userId, threadId, from);
  }));
  app.post("/api/payments/thread/:threadId/checkout", api(async req => {
    const userId = await client(req);
    const threadId = uuid.parse(req.params.threadId);
    const { surface: from } = z.object({ surface }).parse(req.body ?? {});
    const [order] = await db.select({ id: paymentOrders.id }).from(paymentOrders)
      .where(and(eq(paymentOrders.threadId, threadId), eq(paymentOrders.userId, userId), eq(paymentOrders.payment, "due")));
    if (!order) throw new SupportError(409, "Aucun paiement n’est attendu pour cette demande.");
    return startCheckout(userId, order.id, from);
  }));
  app.post("/api/payments/packs/checkout", api(async req => {
    const userId = await client(req);
    const input = z.object({ spaceId: z.number().int().positive(), hours: z.union([z.literal(10), z.literal(30), z.literal(60), z.literal(90)]), accepted: z.literal(true), surface }).strict().parse(req.body);
    return startPackCheckout(userId, input, input.surface);
  }));
  app.get("/api/payments/orders/:id", api(async req => ownOrder(await client(req), uuid.parse(req.params.id), req.query.verifier === "1")));

  // Équipe : suivi, reprise contrôlée, retrait d'option.
  app.get("/api/team/payments", api(async req => {
    await team(req);
    const filter = z.enum(["tous", "attente", "payes", "reprendre", "remboursement", "expirees"]).optional().parse(req.query.filtre);
    return { diagnostic: paymentDiagnostic(), orders: await teamOrders(filter) };
  }));
  app.post("/api/team/payments/:id/sync", api(async req => {
    const actor = await team(req);
    return { outcomes: await syncOrder(uuid.parse(req.params.id), "equipe", actor.id) };
  }));
  app.post("/api/team/payments/:id/retry", api(async req => {
    const actor = await team(req);
    const { reason } = z.object({ reason: z.string().trim().min(4).max(400) }).parse(req.body);
    return retryFulfillment(uuid.parse(req.params.id), actor.id, reason);
  }));
  app.post("/api/team/payments/:id/withdraw", api(async req => {
    const actor = await team(req);
    const input = z.object({ next: z.enum(["review", "refused", "cancelled"]), reason: z.string().trim().min(4).max(700), internalReason: z.string().trim().max(400).optional() }).parse(req.body);
    return withdrawOrder(uuid.parse(req.params.id), actor.id, input);
  }));
  // Règlement d'une réservation confirmée : fiche, règlement hors ligne, ouverture, dispense, lien de paiement, neutralisation.
  const decisionBody = z.object({ key: z.string().uuid(), reason: z.string().trim().min(4).max(400) }).strict();
  app.get("/api/team/payments/thread/:threadId", api(async req => teamSettlement(await team(req), uuid.parse(req.params.threadId))));
  app.post("/api/team/payments/thread/:threadId/manual", api(async req => {
    const actor = await team(req);
    const input = decisionBody.extend({ amount: money, method: z.enum(Object.keys(manualMethods) as [keyof typeof manualMethods, ...(keyof typeof manualMethods)[]]), receivedOn: dateKey }).strict().parse(req.body);
    return recordManualSettlement(actor, uuid.parse(req.params.threadId), input);
  }));
  app.post("/api/team/payments/thread/:threadId/exempt", api(async req => exemptSettlement(await team(req), uuid.parse(req.params.threadId), decisionBody.parse(req.body))));
  app.post("/api/team/payments/thread/:threadId/open", api(async req => openSettlement(await team(req), uuid.parse(req.params.threadId), decisionBody.parse(req.body))));
  app.post("/api/team/payments/thread/:threadId/link", api(async req => sendPaymentLink(await team(req), uuid.parse(req.params.threadId))));
  app.post("/api/team/payments/settlements/:id/void", api(async req => {
    const actor = await team(req);
    const { reason } = z.object({ reason: z.string().trim().min(4).max(400) }).strict().parse(req.body);
    return voidSettlement(actor, uuid.parse(req.params.id), reason);
  }));
  app.post("/api/team/payments/reconcile", api(async req => { await team(req); return reconcile("equipe"); }));
}

/** Réconciliation périodique (événements manqués, sessions expirées, finalisations interrompues). */
export function startPaymentReconciler() {
  const run = () => { if (paymentConfig().receiving) reconcile().catch(() => console.error("Paiement : réconciliation interrompue")); };
  const timer = setInterval(run, 5 * 60_000);
  timer.unref();
  setTimeout(run, 30_000).unref();
}
