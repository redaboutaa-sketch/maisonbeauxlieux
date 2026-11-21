import type { Express, Request, RequestHandler } from "express";
import { z } from "zod";
import { reviewForm, reviewModeration, reviewScope, reviewStatuses, reviewToken } from "@shared/reviews";
import { db } from "../db";
import { mailHealth } from "../support/mail";
import { SupportError, getActor, limit } from "../support/service";
import { reviewMailEnabled } from "./invitations";
import { adminReviewPageSize, invitationContext, moderateReview, ownReview, publicReviews, submitReview, teamReview, teamReviews, withdrawOwnReview } from "./service";

async function actor(req: Request, admin = false) {
  if (!req.session?.userId) throw new SupportError(401, "Connectez-vous pour accéder à cette page.");
  const member = await getActor(req.session.userId, admin);
  if (!member || (admin && member.mode !== "admin")) throw new SupportError(403, "Accès réservé à l’administration.");
  return member.id;
}

function route(fn: (req: Request) => Promise<unknown>): RequestHandler {
  return async (req, res) => {
    res.set({ "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" });
    try {
      if (["POST", "PATCH"].includes(req.method) && (!req.is("application/json") || req.get("X-Site-Request") !== "1")) {
        throw new SupportError(400, "Utilisez le formulaire du site.");
      }
      res.json(await fn(req));
    } catch (error) {
      if (error instanceof SupportError) res.status(error.status).json({ message: error.message });
      else if (error instanceof z.ZodError) res.status(400).json({ message: "Vérifiez les champs du formulaire et le format du lien." });
      else {
        // The error may quote a request value; never log token or submitted content.
        console.error("Avis : opération indisponible");
        res.status(500).json({ message: "Le service d’avis est temporairement indisponible." });
      }
    }
  };
}

export function registerReviewRoutes(app: Express) {
  const uuid = z.string().uuid();
  app.get("/api/avis", route(async req => publicReviews(reviewScope.parse(req.query))));
  app.post("/api/avis/invitation", route(async req => {
    await limit(db, "review-link", req.ip ?? "unknown", 60, 15 * 60_000);
    const token = reviewToken.safeParse(req.body?.token);
    if (!token.success) throw new SupportError(404, "Ce lien est invalide, a expiré ou a déjà été utilisé.");
    return invitationContext(token.data);
  }));
  app.post("/api/avis/depot", route(async req => {
    await limit(db, "review-submit", req.ip ?? "unknown", 15, 15 * 60_000);
    return submitReview(reviewForm.parse(req.body));
  }));
  app.get("/api/avis/mes-experiences/:threadId", route(async req => ownReview(uuid.parse(req.params.threadId), await actor(req))));
  app.post("/api/avis/mes-experiences/:threadId/retrait", route(async req => withdrawOwnReview(uuid.parse(req.params.threadId), await actor(req))));
  app.get("/api/admin/avis", route(async req => {
    await actor(req, true);
    const query = z.object({ status: reviewStatuses.optional(), page: z.coerce.number().int().min(0).max(10_000).default(0) }).strict().parse(req.query);
    const rows = await teamReviews(query.status, query.page);
    const health = mailHealth();
    return { rows: rows.slice(0, adminReviewPageSize), hasMore: rows.length > adminReviewPageSize,
      invitationsEnabled: reviewMailEnabled() && health.enabled && health.smtpConfigured && health.siteConfigured };
  }));
  app.get("/api/admin/avis/:id", route(async req => { await actor(req, true); return teamReview(uuid.parse(req.params.id)); }));
  app.patch("/api/admin/avis/:id", route(async req => {
    const member = await actor(req, true);
    return moderateReview(uuid.parse(req.params.id), member, reviewModeration.parse(req.body));
  }));
}
