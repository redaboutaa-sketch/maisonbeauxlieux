import { registerGoogleReviews } from "./google-reviews/routes";
import type { Express, Request } from "express";
import { legacySpaceSlugs } from "@shared/space-slugs";
import { createServer, type Server } from "http";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { sendPasswordResetEmail, smtpConfigured } from "./email";
import { storage } from "./storage";
import { registerSchema, loginSchema } from "@shared/schema";
import { z } from "zod";
import { ONLINE_PAYMENTS_ENABLED, PAYMENTS_UNAVAILABLE_MESSAGE } from "../shared/payment-policy";
import { SITE_URL } from "@shared/seo";
import { shortSpaceName } from "@shared/agenda";
import { registerSupportRoutes } from "./support/routes";
import { registerAgendaRoutes } from "./agenda/routes";
import { registerCoworkingRoutes } from "./coworking/routes";
import { registerPaymentRoutes, startPaymentReconciler } from "./payment/routes";
import { registerSpacePhotoRoutes } from "./space-photos";
import { registerSiteImageRoutes } from "./site-images";
import { registerPublicVisibility } from "./visibility/public";
import { registerPublicSite } from "./public-site";
import { ownForm, registerOffer, withoutOffer } from "./offer";
import { registerParcours } from "./parcours";
import { registerModeles } from "./modeles/routes";
import { registerCommercial } from "./commercial/routes";
import { registerElearning } from "./elearning/routes";
import { registerVisibilityAdmin } from "./visibility/admin";
import { isHomeImageKey } from "@shared/home-images";
import { isAppHost, nativeOrigins } from "./coworking/host";
import { registerPlanningRoutes } from "./planning/routes";
import { cancelForfaitSlot, recordDebit } from "./planning/credit";
import { traceLegacyCancel } from "./planning/actions";
import { registerReviewRoutes } from "./reviews/routes";
import { issueConversion, registerMeasurement } from "./measurement";
import { registerIndicators } from "./indicators";
import { publicOrigin } from "./support/mail";
import { digest, limit, SupportError } from "./support/service";
import { db } from "./db";

declare module "express-session" {
  interface SessionData {
    userId?: number;
  }
}

export async function registerRoutes(
  httpServer: Server,
  app: Express,
  fixtureAudience?: { settings: NonNullable<Parameters<typeof registerMeasurement>[1]>; deliver: NonNullable<Parameters<typeof registerMeasurement>[2]> },
): Promise<Server> {
  if (fixtureAudience && process.env.NODE_ENV !== "test") throw new Error("Le transport synthétique est réservé aux tests.");
  const deployed = process.env.NODE_ENV === "production" || process.env.REPLIT_DEPLOYMENT === "1";
  const secret = process.env.SESSION_SECRET;
  if (!secret && deployed) throw new Error("SESSION_SECRET doit être configuré.");
  const PgSession = connectPgSimple(session);
  app.use("/api", (req, res, next) => {
    if (!/^\/(?:spaces|trainings|training-sessions|content)(?:\/|$)/.test(req.path)) {
      res.set({ "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" });
    }
    const writes = !["GET", "HEAD", "OPTIONS"].includes(req.method);
    // Webhooks Stripe : sans session ni origine navigateur, authentifiés par leur signature (vérifiée dans la route).
    if (!writes || req.path === "/stripe/webhook" || req.path === "/payments/stripe/webhook") return next();
    const origin = req.get("origin");
    // Application native (Capacitor) : origine propre à l'application installée, acceptée seulement sur l'hôte de l'application.
    // Le cookie de session SameSite=Lax n'est pas envoyé par une page tierce : aucune action authentifiée forgée possible.
    if (origin && isAppHost(req) && nativeOrigins().includes(origin)) return next();
    if (req.get("sec-fetch-site") === "cross-site") return res.status(403).json({ message: "Origine non autorisée" });
    if (origin) {
      try {
        if (new URL(origin).host !== req.get("host")) return res.status(403).json({ message: "Origine non autorisée" });
      } catch { return res.status(403).json({ message: "Origine non autorisée" }); }
    }
    next();
  });
  app.use(
    session({
      store: new PgSession({
        conString: process.env.DATABASE_URL,
        tableName: "session",
      }),
      secret: secret || crypto.randomBytes(32).toString("hex"),
      resave: false,
      saveUninitialized: false,
      cookie: {
        secure: deployed ? true : "auto",
        maxAge: 7 * 24 * 60 * 60 * 1000,
        sameSite: "lax",
        httpOnly: true,
      },
    })
  );

  async function startSession(req: Request, userId: number) {
    await new Promise<void>((resolve, reject) => req.session.regenerate(err => err ? reject(err) : resolve()));
    req.session.userId = userId;
    await new Promise<void>((resolve, reject) => req.session.save(err => err ? reject(err) : resolve()));
  }

  function authRateError(error: unknown) {
    return error instanceof SupportError && error.status === 429;
  }

  function requireAuth(req: any, res: any, next: any) {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Non autorisé" });
    }
    next();
  }

  function requireOnlinePayments(_req: any, res: any, next: any) {
    if (!ONLINE_PAYMENTS_ENABLED) {
      return res.status(503).set({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }).json({
        code: "ONLINE_PAYMENTS_DISABLED",
        message: PAYMENTS_UNAVAILABLE_MESSAGE,
      });
    }
    next();
  }

  // Ancien parcours Replit (paiement de l'ancienne table de réservations) : toujours fermé. Le paiement en ligne actuel
  // (server/payment) a ses propres routes et sa propre configuration.
  app.use(["/api/payments/publishable-key", "/api/payments/create-checkout", "/api/payments/verify", "/api/stripe"], requireOnlinePayments);

  async function requireAdmin(req: any, res: any, next: any) {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Non autorisé" });
    }
    const user = await storage.getUser(req.session.userId);
    if (!user || user.role !== "admin") {
      return res.status(403).json({ message: "Accès interdit" });
    }
    next();
  }

  app.post("/api/auth/register", async (req, res) => {
    try {
      const parsed = registerSchema.parse(req.body);
      if (Buffer.byteLength(parsed.password) > 72) return res.status(400).json({ message: "Mot de passe trop long." });
      await limit(db, "register", req.ip ?? "unknown", 12, 30 * 60_000);
      parsed.email = parsed.email.toLowerCase().trim();
      const existing = await storage.getUserByEmail(parsed.email);
      if (existing) {
        return res.status(400).json({ message: "Un compte existe déjà avec cet e-mail" });
      }
      const hashedPassword = await bcrypt.hash(parsed.password, 10);
      const user = await storage.createUser({
        firstName: parsed.firstName,
        lastName: parsed.lastName,
        email: parsed.email,
        password: hashedPassword,
        phone: parsed.phone || null,
        role: "client",
      });
      await startSession(req, user.id);
      res.json({ id: user.id, firstName: user.firstName, lastName: user.lastName, email: user.email, role: user.role });
    } catch (e: any) {
      if (authRateError(e)) return res.status(429).json({ message: e.message });
      if (e instanceof z.ZodError) {
        return res.status(400).json({ message: "Données invalides" });
      }
      res.status(500).json({ message: "Inscription momentanément indisponible." });
    }
  });

  app.post("/api/auth/login", async (req, res) => {
    try {
      const parsed = loginSchema.parse(req.body);
      await limit(db, "login", req.ip ?? "unknown", 40, 15 * 60_000);
      const user = await storage.getUserByEmail(parsed.email) || await storage.getUserByEmail(parsed.email.toLowerCase());
      if (!user) {
        return res.status(401).json({ message: "Identifiants invalides" });
      }
      const valid = await bcrypt.compare(parsed.password, user.password);
      if (!valid) {
        return res.status(401).json({ message: "Identifiants invalides" });
      }
      await startSession(req, user.id);
      res.json({ id: user.id, firstName: user.firstName, lastName: user.lastName, email: user.email, role: user.role });
    } catch (e: any) {
      if (authRateError(e)) return res.status(429).json({ message: e.message });
      if (e instanceof z.ZodError) {
        return res.status(400).json({ message: "Données invalides" });
      }
      res.status(500).json({ message: "Connexion momentanément indisponible." });
    }
  });

  app.post("/api/auth/logout", (req, res) => {
    req.session.destroy(err => {
      if (err) return res.status(503).json({ message: "Déconnexion momentanément indisponible." });
      res.clearCookie("connect.sid").json({ ok: true });
    });
  });

  app.post("/api/auth/forgot-password", async (req, res) => {
    const email = z.string().trim().email().max(254).safeParse(req.body?.email);
    if (!email.success) return res.status(400).json({ message: "Adresse e-mail requise." });
    try {
      await limit(db, "reset-ip", req.ip ?? "unknown", 12, 60 * 60_000);
      await limit(db, "reset-address", email.data.toLowerCase(), 3, 60 * 60_000);
      const user = await storage.getUserByEmail(email.data) || await storage.getUserByEmail(email.data.toLowerCase());
      const baseUrl = publicOrigin() || (deployed ? SITE_URL : null);
      if (user && baseUrl && smtpConfigured()) {
        const token = crypto.randomBytes(32).toString("hex");
        await storage.issuePasswordReset(user.id, `sha256:${digest(token)}`, new Date(Date.now() + 60 * 60_000));
        void sendPasswordResetEmail(user.email, `${baseUrl}/reinitialiser-mot-de-passe#token=${token}`)
          .catch(() => console.error("Envoi de réinitialisation indisponible"));
      }
    } catch (e: any) {
      if (authRateError(e)) return res.status(429).json({ message: e.message });
      console.error("Demande de réinitialisation indisponible");
    }
    res.status(202).json({ message: "Si cette adresse est liée à un compte, vérifiez votre boîte de réception." });
  });

  app.post("/api/auth/reset-password", async (req, res) => {
    try {
      const { token, password } = req.body;
      if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token) || typeof password !== "string" || password.length < 10 || Buffer.byteLength(password) > 72) {
        return res.status(400).json({ message: "Lien ou mot de passe invalide (10 caractères minimum)." });
      }
      await limit(db, "reset-use", req.ip ?? "unknown", 14, 30 * 60_000);
      const hash = await bcrypt.hash(password, 10);
      if (!await storage.consumePasswordReset(`sha256:${digest(token)}`, hash)) return res.status(400).json({ message: "Lien invalide, expiré ou déjà utilisé." });
      res.json({ message: "Mot de passe mis à jour avec succès" });
    } catch (e: any) {
      if (authRateError(e)) return res.status(429).json({ message: e.message });
      res.status(500).json({ message: "Réinitialisation momentanément indisponible." });
    }
  });

  app.get("/api/auth/me", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Non authentifié" });
    }
    const user = await storage.getUser(req.session.userId);
    if (!user) {
      return res.status(401).json({ message: "Utilisateur introuvable" });
    }
    res.json({ id: user.id, firstName: user.firstName, lastName: user.lastName, email: user.email, role: user.role, phone: user.phone, createdAt: user.createdAt });
  });

  app.patch("/api/users/me", requireAuth, async (req, res) => {
    try {
      const { firstName, lastName, phone } = req.body;
      const data: any = {};
      if (firstName && typeof firstName === "string" && firstName.trim().length >= 2) data.firstName = firstName.trim();
      if (lastName && typeof lastName === "string" && lastName.trim().length >= 2) data.lastName = lastName.trim();
      if (phone !== undefined) data.phone = phone ? String(phone).trim() : null;
      if (Object.keys(data).length === 0) return res.status(400).json({ message: "Aucune donnée à mettre à jour" });
      const updated = await storage.updateUser(req.session.userId!, data);
      res.json({ id: updated.id, firstName: updated.firstName, lastName: updated.lastName, email: updated.email, role: updated.role, phone: updated.phone });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/spaces", async (_req, res) => {
    const result = await storage.getSpaces();
    res.json(result);
  });

  app.get("/api/spaces/:slug", async (req, res) => {
    // Ancien slug (corrigé le 16/12/2026) : même espace, servi sous son nouveau slug (la page canonique utilise space.slug).
    const space = await storage.getSpaceBySlug(req.params.slug)
      ?? (Object.hasOwn(legacySpaceSlugs, req.params.slug) ? await storage.getSpaceBySlug(legacySpaceSlugs[req.params.slug]) : undefined);
    if (!space?.isActive) return res.status(404).json({ message: "Espace non trouvé" });
    res.json(space);
  });

  app.get("/api/trainings", async (_req, res) => {
    const result = await storage.getTrainings();
    res.json(result);
  });

  app.get("/api/trainings/:slug", async (req, res) => {
    const training = await storage.getTrainingBySlug(req.params.slug);
    if (!training?.isActive) return res.status(404).json({ message: "Formation non trouvée" });
    res.json(training);
  });

  app.get("/api/trainings/:slug/sessions", async (req, res) => {
    const training = await storage.getTrainingBySlug(req.params.slug);
    if (!training?.isActive) return res.status(404).json({ message: "Formation non trouvée" });
    const result = ONLINE_PAYMENTS_ENABLED ? await storage.getSessionsByTrainingId(training.id) : [];
    res.json(result);
  });

  app.get("/api/training-sessions", async (_req, res) => {
    const result = ONLINE_PAYMENTS_ENABLED ? await storage.getTrainingSessions() : [];
    res.json(result);
  });

  app.post("/api/bookings", requireOnlinePayments, requireAuth, async (req, res) => {
    try {
      const { bookingType, spaceId, trainingSessionId, date, startTime, endTime, amount, notes } = req.body;

      const FORFAIT_TYPES = ["forfait_10h", "forfait_30h", "forfait_60h", "forfait_90h"];
      const isForfaitType = FORFAIT_TYPES.includes(bookingType);

      if (!bookingType || (!isForfaitType && !date) || !amount) {
        return res.status(400).json({ message: "Données de réservation incomplètes" });
      }

      if (bookingType === "training" && !trainingSessionId) {
        return res.status(400).json({ message: "Session de formation requise" });
      }

      if (bookingType !== "training" && !spaceId) {
        return res.status(400).json({ message: "Espace requis" });
      }

      const booking = await storage.createBooking({
        userId: req.session.userId!,
        spaceId: spaceId || null,
        trainingSessionId: trainingSessionId || null,
        bookingType,
        date: date ? new Date(date) : null,
        startTime: startTime || null,
        endTime: endTime || null,
        amount,
        status: "pending",
        paymentStatus: "pending",
        stripePaymentIntentId: null,
        notes: notes || null,
      });

      if (trainingSessionId) {
        const sessions = await storage.getTrainingSessions();
        const session = sessions.find(s => s.id === trainingSessionId);
        if (session && session.remainingSeats > 0) {
          await storage.updateSessionSeats(session.id, session.remainingSeats - 1);
        }
      }

      res.json(booking);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/bookings/my", requireAuth, async (req, res) => {
    const userBookings = await storage.getBookingsByUserId(req.session.userId!);
    const allSpaces = await storage.getSpaces();
    const allTrainings = await storage.getTrainings();
    const allSessions = await storage.getTrainingSessions();

    const enriched = userBookings.map(b => {
      let training = undefined;
      if (b.trainingSessionId) {
        const session = allSessions.find(s => s.id === b.trainingSessionId);
        if (session) {
          training = allTrainings.find(t => t.id === session.trainingId);
        }
      }
      return {
        ...b,
        space: b.spaceId ? allSpaces.find(s => s.id === b.spaceId) : undefined,
        training,
      };
    });

    res.json(enriched);
  });

  app.patch("/api/bookings/:id/cancel", requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id <= 0 || id > 2147483647 || !await storage.cancelOwnedBooking(id, req.session.userId!)) {
        return res.status(404).json({ message: "Réservation introuvable." });
      }
      res.json({ ok: true });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  const ticket: typeof issueConversion = (req, conversion) => issueConversion(req, conversion, fixtureAudience?.settings);
  registerSupportRoutes(app, ticket);
  registerAgendaRoutes(app, ticket);
  registerCoworkingRoutes(app);
  registerPaymentRoutes(app);
  if (process.env.NODE_ENV !== "test") startPaymentReconciler();
  registerSpacePhotoRoutes(app);
  registerSiteImageRoutes(app);
  registerPublicSite(app);
  registerPublicVisibility(app);
  registerVisibilityAdmin(app);
  registerGoogleReviews(app);
  // Grille publique commune (site et application) : prix TTC, durées des formules, horaires, version servie.
  app.get("/api/tarifs", async (_req, res) => {
    try {
      const { publicTarifs } = await import("./tarif/grid");
      res.set("Cache-Control", "no-cache").json(await publicTarifs());
    } catch {
      res.status(503).set("Cache-Control", "no-store").json({ message: "Tarifs momentanément indisponibles." });
    }
  });
  registerPlanningRoutes(app);
  registerReviewRoutes(app);
  registerMeasurement(app, fixtureAudience?.settings, fixtureAudience?.deliver);
  registerIndicators(app);

  app.get("/api/admin/bookings", requireAdmin, async (_req, res) => {
    const allBookings = await storage.getBookings();
    const allUsers = await storage.getAllUsers();
    const allSpaces = await storage.getSpaces();
    const allTrainings = await storage.getTrainings();
    const allSessions = await storage.getTrainingSessions();

    const enriched = allBookings.map(b => {
      const user = allUsers.find(u => u.id === b.userId);
      const space = b.spaceId ? allSpaces.find(s => s.id === b.spaceId) : undefined;
      let training = undefined;
      if (b.trainingSessionId) {
        const session = allSessions.find(s => s.id === b.trainingSessionId);
        if (session) training = allTrainings.find(t => t.id === session.trainingId);
      }
      return {
        ...b,
        user: user ? { firstName: user.firstName, lastName: user.lastName, email: user.email } : undefined,
        space,
        training,
      };
    });

    res.json(enriched);
  });

  app.get("/api/admin/sessions", requireAdmin, async (_req, res) => {
    const allSessions = await storage.getTrainingSessions();
    const allBookings = await storage.getBookings();
    const allTrainings = await storage.getTrainings();
    const allUsers = await storage.getAllUsers();

    const enriched = allSessions.map(s => {
      const training = allTrainings.find(t => t.id === s.trainingId);
      const sessionBookings = allBookings.filter(b => b.trainingSessionId === s.id);
      const participants = sessionBookings.map(b => {
        const user = allUsers.find(u => u.id === b.userId);
        return {
          bookingId: b.id,
          status: b.status,
          user: user ? { firstName: user.firstName, lastName: user.lastName, email: user.email } : undefined,
        };
      });
      return { ...s, training, participants, bookedCount: participants.filter(p => p.status !== "cancelled").length };
    });

    res.json(enriched.sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime()));
  });

  app.patch("/api/admin/bookings/:id/confirm", requireAdmin, async (req, res) => {
    if (!ONLINE_PAYMENTS_ENABLED) return res.status(409).json({ message: "Ce dossier est historique. Utilisez les nouvelles demandes pour confirmer un créneau." });
    try {
      await storage.updateBookingStatus(parseInt(req.params.id), "confirmed");
      res.json({ ok: true });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.patch("/api/admin/bookings/:id/cancel", requireAdmin, async (req, res) => {
    try {
      // Ancienne réservation : l'annulation est désormais tracée (auteur, date, motif interne facultatif).
      const id = parseInt(req.params.id);
      const before = await storage.getBookingById(id);
      if (!before) return res.status(404).json({ message: "Réservation introuvable." });
      const reason = typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 400) || null : null;
      await storage.updateBookingStatus(id, "cancelled");
      if (before.status !== "cancelled") await traceLegacyCancel(db, { bookingId: id, spaceId: before.spaceId ?? null, from: before.status, actorId: req.session.userId!, reason });
      res.json({ ok: true });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/admin/users", requireAdmin, async (_req, res) => {
    const result = await storage.getAllUsers();
    res.json(result);
  });

  app.get("/api/admin/messages", requireAdmin, async (_req, res) => {
    const result = await storage.getContactMessages();
    res.json(result);
  });

  // — Forfaits & slots —
  app.get("/api/forfaits", requireAuth, async (req: any, res) => {
    try {
      const forfaits = await storage.getUserForfaits(req.session.userId!);
      res.json(forfaits);
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  app.post("/api/forfait-slots", requireAuth, async (req: any, res) => {
    if (!ONLINE_PAYMENTS_ENABLED) return res.status(503).json({ message: "Aucun nouveau créneau avec débit de forfait ne peut être créé en ligne." });
    try {
      const { bookingId, spaceId, date, startTime, endTime, hours, notes } = req.body;
      if (!bookingId || !spaceId || !date || !startTime || !endTime || !hours) {
        return res.status(400).json({ message: "Données manquantes" });
      }
      // Check that booking belongs to user
      const booking = await storage.getBookingById(Number(bookingId));
      if (!booking || booking.userId !== req.session.userId!) {
        return res.status(403).json({ message: "Non autorisé" });
      }
      if (booking.paymentStatus !== "paid") {
        return res.status(400).json({ message: "Forfait non payé" });
      }
      // Check remaining hours
      const forfaits = await storage.getUserForfaits(req.session.userId!);
      const forfait = forfaits.find(f => f.id === Number(bookingId));
      if (!forfait) return res.status(404).json({ message: "Forfait introuvable" });
      // Solde de la source unique (minutes disponibles : forfait actif, non échu).
      if (forfait.validity.status === "expired") return res.status(409).json({ message: "Ce forfait a expiré : ses heures restantes ne sont plus disponibles." });
      if (Number(hours) * 60 > forfait.availableMinutes) {
        return res.status(400).json({ message: `Seulement ${forfait.availableMinutes / 60} h disponibles dans ce forfait` });
      }
      // Check overlap
      const overlap = await storage.checkSlotOverlap(Number(spaceId), String(date), String(startTime), String(endTime));
      if (overlap) {
        return res.status(409).json({ message: "Ce créneau est déjà réservé pour cet espace" });
      }
      const slot = await storage.createForfaitSlot({
        bookingId: Number(bookingId),
        spaceId: Number(spaceId),
        date: String(date),
        startTime: String(startTime),
        endTime: String(endTime),
        hours: Number(hours),
        status: "confirmed",
        notes: notes ? String(notes) : null,
      });
      await recordDebit(slot, req.session.userId!); // D7 : débit tracé à la réservation
      res.json(slot);
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  app.delete("/api/forfait-slots/:id", requireAuth, async (req: any, res) => {
    try {
      // D7 : annulation + restitution du crédit débité, une seule fois, tracée.
      const result = await cancelForfaitSlot(Number(req.params.id), { client: req.session.userId! });
      res.json({ success: true, restored: result.restored, unchanged: result.unchanged });
    } catch (e: any) { res.status(e instanceof SupportError ? e.status : 500).json({ message: e.message }); }
  });

  app.get("/api/admin/planning", requireAdmin, async (req, res) => {
    try {
      const weekStart = (req.query.weekStart as string) || new Date().toISOString().slice(0, 10);
      const weekEnd = (req.query.weekEnd as string) || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
      const data = await storage.getAdminPlanning(weekStart, weekEnd);
      res.json(data);
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  app.get("/api/admin/forfait-slots", requireAdmin, async (_req, res) => {
    try {
      const slots = await storage.getAllForfaitSlotsAdmin();
      res.json(slots);
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  // — Signatures —
  app.get("/api/signatures/my", requireAuth, async (req: any, res) => {
    const sig = await storage.getUserSignature(req.session.userId!);
    if (!sig) return res.json(null);
    const { ipAddress, ...rest } = sig;
    res.json(rest);
  });

  app.post("/api/signatures", requireAuth, async (req: any, res) => {
    try {
      const { denomination, statutJuridique, siret, adressePro, signatoryName } = req.body;
      if (!denomination || !statutJuridique || !siret || !adressePro || !signatoryName) {
        return res.status(400).json({ message: "Tous les champs sont requis" });
      }
      const existing = await storage.getUserSignature(req.session.userId!);
      if (existing) return res.status(409).json({ message: "Documents déjà signés" });
      const now = new Date();
      const ip = (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.socket.remoteAddress || null;
      const sig = await storage.createSignature({
        userId: req.session.userId!,
        denomination: String(denomination).trim(),
        statutJuridique: String(statutJuridique).trim(),
        siret: String(siret).trim(),
        adressePro: String(adressePro).trim(),
        signatoryName: String(signatoryName).trim(),
        contractSignedAt: now,
        rulesSignedAt: now,
        ipAddress: ip,
      });
      const { ipAddress: _ip, ...rest } = sig;
      res.json(rest);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/admin/signatures", requireAdmin, async (_req, res) => {
    const sigs = await storage.getAllSignatures();
    res.json(sigs);
  });

  // — Document upload routes —
  const ALLOWED_MIME_TYPES = ["application/pdf", "image/jpeg", "image/jpg", "image/png", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"];
  const MAX_FILE_SIZE = 5 * 1024 * 1024;

  app.post("/api/documents", requireAuth, async (req: any, res) => {
    try {
      const { originalName, mimeType, fileSize, fileData, label } = req.body;
      if (!originalName || !mimeType || !fileSize || !fileData) {
        return res.status(400).json({ message: "Données manquantes" });
      }
      if (fileSize > MAX_FILE_SIZE) {
        return res.status(400).json({ message: "Fichier trop volumineux (max 5 Mo)" });
      }
      if (!ALLOWED_MIME_TYPES.includes(mimeType)) {
        return res.status(400).json({ message: "Format non supporté (PDF, JPG, PNG, DOCX)" });
      }
      const doc = await storage.createDocument({
        userId: req.session.userId!,
        originalName: String(originalName).slice(0, 255),
        mimeType,
        fileSize: parseInt(fileSize),
        fileData,
        label: label || "Autre",
      });
      res.json({ id: doc.id, originalName: doc.originalName, fileSize: doc.fileSize, mimeType: doc.mimeType, label: doc.label, createdAt: doc.createdAt });
    } catch {
      console.error("Enregistrement d’un document indisponible");
      res.status(500).json({ message: "Impossible d’enregistrer le document." });
    }
  });

  app.get("/api/documents", requireAuth, async (req: any, res) => {
    const docs = await storage.getDocumentsByUserId(req.session.userId!);
    res.json(docs);
  });

  app.get("/api/documents/:id/download", requireAuth, async (req: any, res) => {
    try {
      const doc = await storage.getDocumentById(parseInt(req.params.id));
      if (!doc || doc.userId !== req.session.userId) {
        return res.status(404).json({ message: "Document introuvable" });
      }
      const [header, base64Data] = doc.fileData.split(",");
      const mimeType = header?.split(":")[1]?.split(";")[0] || doc.mimeType;
      const buffer = Buffer.from(base64Data, "base64");
      const encodedName = encodeURIComponent(doc.originalName);
      res.setHeader("Content-Type", mimeType);
      res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodedName}`);
      res.send(buffer);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/documents/:id", requireAuth, async (req: any, res) => {
    const doc = await storage.getDocumentById(parseInt(req.params.id));
    if (!doc || doc.userId !== req.session.userId) {
      return res.status(404).json({ message: "Document introuvable" });
    }
    await storage.deleteDocument(parseInt(req.params.id));
    res.json({ ok: true });
  });

  app.get("/api/admin/documents", requireAdmin, async (_req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
      const docs = await storage.getAllDocumentsWithUsers();
      res.json(docs);
    } catch {
      res.status(500).json({ message: "Impossible de charger les documents" });
    }
  });

  app.get("/api/admin/documents/:id/download", requireAdmin, async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    try {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id <= 0) {
        return res.status(400).json({ message: "Identifiant de document invalide" });
      }
      const doc = await storage.getDocumentById(id);
      if (!doc) {
        return res.status(404).json({ message: "Document introuvable" });
      }
      const separator = doc.fileData.indexOf(",");
      if (separator < 0) {
        return res.status(500).json({ message: "Fichier illisible" });
      }
      const buffer = Buffer.from(doc.fileData.slice(separator + 1), "base64");
      const filename = encodeURIComponent(doc.originalName).replace(/['()*]/g, c =>
        `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
      res.setHeader("Content-Type", ALLOWED_MIME_TYPES.includes(doc.mimeType) ? doc.mimeType : "application/octet-stream");
      res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${filename}`);
      res.send(buffer);
    } catch {
      res.status(500).json({ message: "Impossible de télécharger le document" });
    }
  });

  // — Stripe webhook (uses rawBody stored by express.json verify) —
  app.post("/api/stripe/webhook", async (req: any, res) => {
    const signature = req.headers["stripe-signature"];
    if (!signature) return res.status(400).json({ error: "Missing stripe-signature" });
    const sig = Array.isArray(signature) ? signature[0] : signature;
    const rawBody = req.rawBody as Buffer;
    try {
      const { WebhookHandlers } = await import("./webhookHandlers");
      await WebhookHandlers.processWebhook(rawBody, sig);
    } catch (err: any) {
      console.error("Webhook processing error:", err.message);
    }
    res.json({ received: true });
  });

  // — Payment routes —
  app.get("/api/payments/publishable-key", async (_req, res) => {
    try {
      const { getStripePublishableKey } = await import("./stripeClient");
      const key = await getStripePublishableKey();
      res.json({ key });
    } catch (err: any) {
      res.status(500).json({ message: "Stripe non configuré" });
    }
  });

  app.get("/api/bookings/:id", requireAuth, async (req: any, res) => {
    const booking = await storage.getBookingById(parseInt(req.params.id));
    if (!booking || booking.userId !== req.session.userId) {
      return res.status(404).json({ message: "Réservation introuvable" });
    }
    const allSpaces = await storage.getSpaces();
    const allTrainings = await storage.getTrainings();
    const allSessions = await storage.getTrainingSessions();
    let space = undefined;
    let training = undefined;
    if (booking.spaceId) space = allSpaces.find(s => s.id === booking.spaceId);
    if (booking.trainingSessionId) {
      const sess = allSessions.find(s => s.id === booking.trainingSessionId);
      if (sess) training = allTrainings.find(t => t.id === sess.trainingId);
    }
    res.json({ ...booking, space, training });
  });

  app.post("/api/payments/create-checkout", requireAuth, async (req: any, res) => {
    try {
      const { bookingId, paymentType } = req.body;
      if (!bookingId || !["full", "deposit", "remaining"].includes(paymentType)) {
        return res.status(400).json({ message: "Paramètres invalides" });
      }

      const booking = await storage.getBookingById(parseInt(bookingId));
      if (!booking || booking.userId !== req.session.userId) {
        return res.status(404).json({ message: "Réservation introuvable" });
      }

      const allSpaces = await storage.getSpaces();
      const allTrainings = await storage.getTrainings();
      const allSessions = await storage.getTrainingSessions();

      let description = "Réservation — Maison Beaux Lieux";
      if (booking.spaceId) {
        const space = allSpaces.find(s => s.id === booking.spaceId);
        description = `${space ? shortSpaceName(space.name) : "Espace"} — Maison Beaux Lieux`;
      } else if (booking.trainingSessionId) {
        const sess = allSessions.find(s => s.id === booking.trainingSessionId);
        if (sess) {
          const training = allTrainings.find(t => t.id === sess.trainingId);
          description = `Formation ${training?.title || "formation"} — Maison Beaux Lieux`;
        }
      }

      const totalAmount = parseFloat(booking.amount.toString());
      let unitAmount: number;
      let lineDescription: string;
      let depositAmountStr: string | null = null;

      if (paymentType === "full") {
        unitAmount = Math.round(totalAmount * 100);
        lineDescription = "Paiement intégral";
      } else if (paymentType === "deposit") {
        const deposit = Math.round(totalAmount * 0.20 * 100);
        unitAmount = deposit;
        depositAmountStr = (totalAmount * 0.20).toFixed(2);
        lineDescription = `Acompte 20% — Solde restant : ${(totalAmount * 0.80).toFixed(2).replace('.', ',')} €`;
      } else {
        const alreadyPaid = parseFloat((booking.depositAmount || "0").toString());
        unitAmount = Math.round((totalAmount - alreadyPaid) * 100);
        lineDescription = "Solde restant à régler";
      }

      const { getUncachableStripeClient } = await import("./stripeClient");
      const stripe = await getUncachableStripeClient();
      const baseUrl = `${req.protocol}://${req.get("host")}`;

      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        line_items: [{
          price_data: {
            currency: "eur",
            product_data: { name: description, description: lineDescription },
            unit_amount: unitAmount,
          },
          quantity: 1,
        }],
        success_url: `${baseUrl}/paiement-succes?bookingId=${bookingId}&paymentType=${paymentType}&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${baseUrl}/paiement?bookingId=${bookingId}`,
        metadata: { bookingId: bookingId.toString(), paymentType },
        locale: "fr",
      });

      await storage.updateBookingPayment(parseInt(bookingId), {
        paymentType: paymentType === "remaining" ? booking.paymentType : paymentType,
        depositAmount: depositAmountStr,
        stripeSessionId: session.id,
      });

      res.json({ url: session.url });
    } catch (err: any) {
      console.error("Create checkout error:", err);
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/payments/verify", requireAuth, async (req: any, res) => {
    try {
      const { bookingId, sessionId, paymentType } = req.body;
      const booking = await storage.getBookingById(parseInt(bookingId));
      if (!booking || booking.userId !== req.session.userId) {
        return res.status(404).json({ message: "Réservation introuvable" });
      }

      const { getUncachableStripeClient } = await import("./stripeClient");
      const stripe = await getUncachableStripeClient();
      const session = await stripe.checkout.sessions.retrieve(sessionId);

      if (session.payment_status === "paid") {
        const totalAmount = parseFloat(booking.amount.toString());
        const isDepositCompletion = paymentType === "remaining";
        const isFull = paymentType === "full" || isDepositCompletion;

        await storage.updateBookingPayment(parseInt(bookingId), {
          paymentStatus: "paid",
          status: "confirmed",
          stripeSessionId: session.id,
          stripePaymentIntentId: typeof session.payment_intent === "string" ? session.payment_intent : null,
        });

        res.json({
          success: true,
          paymentType: session.metadata?.paymentType || paymentType,
          totalAmount,
          depositAmount: booking.depositAmount ? parseFloat(booking.depositAmount.toString()) : null,
          remainingAmount: paymentType === "deposit"
            ? parseFloat((totalAmount * 0.80).toFixed(2))
            : 0,
        });
      } else {
        res.json({ success: false });
      }
    } catch (err: any) {
      console.error("Verify payment error:", err);
      res.status(500).json({ message: err.message });
    }
  });

  registerOffer(app, requireAdmin);
  registerParcours(app, requireAdmin);
  registerModeles(app);
  registerCommercial(app);
  registerElearning(app);

  // ── Site content (public) ──────────────────────────────────────────────
  app.get("/api/content", async (_req, res) => {
    try {
      res.json(withoutOffer(await storage.getSiteContent()));
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // ── Update text content (admin) ────────────────────────────────────────
  app.put("/api/admin/content", requireAdmin, async (req, res) => {
    try {
      const { section, key, value, label } = req.body;
      if (!section || !key) return res.status(400).json({ message: "section et key requis" });
      if (ownForm.includes(section)) return res.status(400).json({ message: "Ce contenu se règle dans son propre formulaire." });
      const result = await storage.upsertSiteContent(section, key, value ?? "", label ?? key);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // ── Upload image as base64 (admin, max 5 Mo) ───────────────────────────
  app.post("/api/admin/upload-image", requireAdmin, async (req, res) => {
    try {
      const { key, imageData, label } = req.body;
      if (!key || !imageData) return res.status(400).json({ message: "key et imageData requis" });
      // Photos de l'accueil : route dédiée (fichier vérifié, référence propre à l'emplacement), jamais de base64 en contenu.
      if (isHomeImageKey(String(key))) return res.status(400).json({ message: "Cette image se change dans Images › Page d’accueil." });
      if (imageData.length > 7_500_000) return res.status(413).json({ message: "Image trop volumineuse (max 5 Mo)" });
      const result = await storage.upsertSiteContent("images", key, imageData, label ?? key);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // ── Delete custom image (admin) — reverts to static ───────────────────
  app.delete("/api/admin/upload-image/:key", requireAdmin, async (req, res) => {
    try {
      const { key } = req.params;
      if (isHomeImageKey(key)) return res.status(400).json({ message: "Cette image se restaure dans Images › Page d’accueil." });
      await storage.upsertSiteContent("images", key, "", key);
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // ── Update space (admin) ────────────────────────────────────────────────
  app.put("/api/admin/spaces/:id", requireAdmin, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "ID invalide" });
      const { name, description, surface, capacity, hourlyPrice, halfDayPrice, dayPrice, price10h, price30h, price60h, price90h, equipment, usageTypes } = req.body;
      // Montants exacts (euros, 2 décimales au plus ; tarif horaire HT si la direction l'a confirmé, sinon TTC) : jamais de valeur libre.
      const prices = { hourlyPrice, halfDayPrice, dayPrice, price10h, price30h, price60h, price90h };
      const invalid = Object.entries(prices).filter(([, v]) => v != null && v !== "" && !/^\d{1,8}(?:[.,]\d{1,2})?$/.test(String(v).trim()));
      if (invalid.length) return res.status(400).json({ message: "Montant invalide : indiquez un prix en euros (ex. 39 ou 39,50)." });
      const amount = (v: unknown) => String(v).trim().replace(",", ".");
      const updated = await storage.updateSpace(id, {
        name, description,
        surface: Number(surface),
        capacity,
        hourlyPrice: hourlyPrice != null && hourlyPrice !== "" ? amount(hourlyPrice) : undefined,
        halfDayPrice: halfDayPrice != null && halfDayPrice !== "" ? amount(halfDayPrice) : undefined,
        dayPrice: dayPrice != null && dayPrice !== "" ? amount(dayPrice) : undefined,
        price10h: price10h != null && price10h !== "" ? amount(price10h) : null,
        price30h: price30h != null && price30h !== "" ? amount(price30h) : null,
        price60h: price60h != null && price60h !== "" ? amount(price60h) : null,
        price90h: price90h != null && price90h !== "" ? amount(price90h) : null,
        equipment: Array.isArray(equipment) ? equipment : [],
        usageTypes: Array.isArray(usageTypes) ? usageTypes : [],
      });
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // ── Update training (admin) ─────────────────────────────────────────────
  app.put("/api/admin/trainings/:id", requireAdmin, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "ID invalide" });
      const { title, description, duration, audience, price, cpfPrice, program, priceOptions, kitIncluded } = req.body;
      const pricing = z.object({
        priceOptions: z.array(z.object({
          label: z.string().trim().min(1).max(100),
          price: z.string().regex(/^\d+(\.\d{1,2})?$/),
        })).max(6).optional(),
        kitIncluded: z.boolean().optional(),
      }).safeParse({ priceOptions, kitIncluded });
      if (!pricing.success) return res.status(400).json({ message: "Forfaits ou kit invalides" });
      const updated = await storage.updateTraining(id, {
        title, description, duration, audience,
        price: price != null && price !== "" ? String(price) : undefined,
        cpfPrice: cpfPrice != null && cpfPrice !== "" ? String(cpfPrice) : null,
        program: Array.isArray(program) ? program : [],
        ...pricing.data,
      });
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  return httpServer;
}
