// Configuration du paiement en ligne. Les secrets restent dans le fichier d'environnement du service (jamais dans Git,
// jamais dans les journaux) : ce module n'expose que leur présence et l'environnement attendu.
import Stripe from "stripe";

export type StripeEnv = "test" | "live";
const truthy = (value?: string) => ["1", "true", "oui", "yes"].includes((value ?? "").trim().toLowerCase());

/** Préfixes acceptés par environnement : une clé live n'est jamais utilisée en recette, ni l'inverse. */
const keyPrefixes: Record<StripeEnv, string[]> = { test: ["sk_test_", "rk_test_"], live: ["sk_live_", "rk_live_"] };

export const CHECKOUT_MINUTES_MIN = 30; // limite basse documentée de expires_at (Checkout)
export const CHECKOUT_MINUTES_MAX = 24 * 60; // limite haute documentée

function urlOf(name: string, fallback: string) {
  const raw = (process.env[name] ?? "").trim() || fallback;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && !(process.env.NODE_ENV === "test" || process.env.NODE_ENV === "development")) return null;
    return url.origin;
  } catch { return null; }
}

export function paymentConfig() {
  const env: StripeEnv = (process.env.STRIPE_ENV ?? "test").trim() === "live" ? "live" : "test";
  const secret = (process.env.STRIPE_SECRET_KEY ?? "").trim();
  const webhook = (process.env.STRIPE_WEBHOOK_SECRET ?? "").trim();
  const requested = truthy(process.env.PAYMENTS_ENABLED);
  const minutes = Math.min(Math.max(Number(process.env.PAYMENT_CHECKOUT_MINUTES) || CHECKOUT_MINUTES_MIN, CHECKOUT_MINUTES_MIN), CHECKOUT_MINUTES_MAX);
  const holdHours = Math.min(Math.max(Number(process.env.PAYMENT_HOLD_HOURS) || 24, 1), 72);
  const app = urlOf("APP_PUBLIC_URL", "https://app.maisonbeauxlieux.com");
  const site = urlOf("SITE_PUBLIC_URL", "https://maisonbeauxlieux.com");
  const problems: string[] = [];
  if (!secret) problems.push("STRIPE_SECRET_KEY absente");
  else if (!keyPrefixes[env].some(prefix => secret.startsWith(prefix))) problems.push(`STRIPE_SECRET_KEY ne correspond pas à l’environnement ${env}`);
  if (!webhook) problems.push("STRIPE_WEBHOOK_SECRET absent");
  else if (!webhook.startsWith("whsec_")) problems.push("STRIPE_WEBHOOK_SECRET au format inattendu");
  if (!app) problems.push("APP_PUBLIC_URL invalide");
  if (!site) problems.push("SITE_PUBLIC_URL invalide");
  if (env === "live" && !truthy(process.env.PAYMENTS_LIVE_APPROVED)) problems.push("bascule live non approuvée (PAYMENTS_LIVE_APPROVED)");
  return {
    env, livemode: env === "live", requested,
    /** Nouveaux paiements autorisés : demandé ET configuration complète et cohérente. */
    enabled: requested && problems.length === 0,
    /** Le webhook et la réconciliation restent actifs même si les nouveaux paiements sont arrêtés (retour arrière). */
    receiving: Boolean(secret && webhook) && problems.filter(p => !p.startsWith("bascule")).length === 0,
    problems, secret, webhook, minutes, holdHours,
    origins: { app: app ?? "", site: site ?? "" },
    paymentMethodConfiguration: (process.env.STRIPE_PAYMENT_METHOD_CONFIGURATION ?? "").trim() || null,
  };
}

/** Diagnostic sans divulgation : présence, environnement, raisons d'indisponibilité. */
export function paymentDiagnostic() {
  const c = paymentConfig();
  return {
    env: c.env, requested: c.requested, enabled: c.enabled, receiving: c.receiving,
    secretKey: c.secret ? "présente" : "absente", webhookSecret: c.webhook ? "présent" : "absent",
    paymentMethodConfiguration: c.paymentMethodConfiguration ? "présente" : "absente (méthodes du compte par défaut)",
    checkoutMinutes: c.minutes, holdHours: c.holdHours, origins: c.origins, apiVersion: Stripe.API_VERSION, problems: c.problems,
  };
}

let cached: { key: string; client: Stripe } | null = null;
/** Client Stripe (instance unique par clé). En recette automatisée seulement, l'API peut être simulée localement. */
export function stripeClient() {
  const c = paymentConfig();
  if (!c.secret) throw new Error("Stripe non configuré");
  const base = process.env.NODE_ENV === "test" && c.env === "test" ? process.env.STRIPE_API_BASE : undefined;
  const cacheKey = `${c.secret}|${base ?? ""}`;
  if (cached?.key === cacheKey) return cached.client;
  const target = base ? new URL(base) : null;
  const client = new Stripe(c.secret, {
    maxNetworkRetries: 2, timeout: 20_000, telemetry: false,
    appInfo: { name: "maison-beauxlieux" },
    ...(target ? { host: target.hostname, port: Number(target.port), protocol: target.protocol.replace(":", "") as "http" | "https" } : {}),
  });
  cached = { key: cacheKey, client };
  return client;
}

/** Lien de consultation dans le Dashboard (environnement de la commande). */
export function dashboardLink(livemode: boolean, paymentIntentId?: string | null, sessionId?: string | null) {
  const prefix = `https://dashboard.stripe.com/${livemode ? "" : "test/"}`;
  if (paymentIntentId) return `${prefix}payments/${paymentIntentId}`;
  if (sessionId) return `${prefix}checkout/sessions/${sessionId}`;
  return null;
}
