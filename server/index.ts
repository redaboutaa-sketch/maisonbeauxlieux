import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes";
import { serveStatic } from "./static";
import { createServer } from "http";
import { ONLINE_PAYMENTS_ENABLED } from "../shared/payment-policy";
import { registerSeoRoutes } from "./seo";
import { startSupportMail } from "./support/mail";
import { startProposalDeadlines } from "./planning/deadlines";
import { startModeles } from "./modeles/mail";
import { startReviewRequests } from "./google-reviews/requests";
import { startForfaitNotices } from "./planning/notices";
import { registerCoworkingHost } from "./coworking/host";
import path from "node:path";

const app = express();
const httpServer = createServer(app);

app.set("trust proxy", 1);

declare module "http" {
  interface IncomingMessage {
    rawBody: unknown;
  }
}

app.use(["/api/contact", "/api/support", "/api/team/support", "/api/agenda", "/api/admin/agenda", "/api/team/agenda", "/api/avis", "/api/admin/avis", "/api/mesure", "/api/coworking"], express.json({ limit: "32kb" }));
app.use(
  express.json({
    limit: "10mb",
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

app.use(express.urlencoded({ extended: false }));

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}

app.use((req, res, next) => {
  const start = Date.now();
  const isApi = req.path.startsWith("/api/");
  res.on("finish", () => {
    if (isApi) log(`${req.method} ${req.route?.path ?? "/api/*"} ${res.statusCode} in ${Date.now() - start}ms`);
  });

  next();
});

async function initStripe() {
  if (!ONLINE_PAYMENTS_ENABLED) {
    log("Catalogue mode: online payments disabled; Stripe initialization skipped");
    return;
  }
  try {
    const { getStripeSync } = await import("./stripeClient");
    const { runMigrations } = await import('stripe-replit-sync');
    await runMigrations({ databaseUrl: process.env.DATABASE_URL! });
    const sync = await getStripeSync();
    const domains = (process.env.REPLIT_DOMAINS || '').split(',').filter(Boolean);
    if (domains.length > 0) {
      const webhookUrl = `https://${domains[0]}/api/stripe/webhook`;
      await sync.findOrCreateManagedWebhook(webhookUrl);
    }
    sync.syncBackfill().catch((err: any) => console.error('Stripe backfill error:', err));
    log('Stripe initialized', 'stripe');
  } catch (err: any) {
    console.error('Stripe init error (non-fatal):', err.message);
  }
}

(async () => {
  // Application coworking : hôte dédié ou /app (prévisualisation), avant les routes SEO et le rendu du site. Inactif sans configuration.
  const production = process.env.NODE_ENV === "production" || process.env.REPLIT_DEPLOYMENT === "1";
  registerCoworkingHost(app, production ? path.resolve(__dirname, "coworking") : process.env.COWORKING_DIST ? path.resolve(process.env.COWORKING_DIST) : null);
  await registerRoutes(httpServer, app);
  startSupportMail();
  startProposalDeadlines(); // inactif sauf PLANNING_PROPOSAL_DEADLINES=enabled (préproduction)
  startForfaitNotices(); // inactif sauf FORFAIT_EXPIRY_NOTICES=enabled (préproduction, Mailpit)
  startModeles(); // rappels, liste d’attente et e-mails des modèles
  startReviewRequests(); // demandes d’avis Google : inactif sauf GOOGLE_REVIEW_REQUESTS_MODE=enabled et activation dans l’administration
  registerSeoRoutes(app);
  app.use("/api", (_req, res) => {
    res.status(404).set("X-Robots-Tag", "noindex").json({ message: "Route API non trouvée" });
  });
  initStripe().catch(e => console.error("Stripe init error:", e));

  app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = status === 413 ? "Données trop volumineuses" : status < 500 ? "Requête invalide" : "Erreur interne";
    if (status >= 500) console.error("Erreur serveur sur une requête");

    if (res.headersSent) {
      return next(err);
    }

    return res.status(status).json({ message });
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (process.env.NODE_ENV === "production" || process.env.REPLIT_DEPLOYMENT === "1") {
    serveStatic(app);
  } else {
    const { setupVite } = await import("./vite");
    await setupVite(httpServer, app);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || "5000", 10);
  httpServer.listen(
    {
      port,
      host: "0.0.0.0",
      reusePort: true,
    },
    () => {
      log(`serving on port ${port}`);
    },
  );
})();
