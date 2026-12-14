// Service de l'application coworking par le même serveur que le site (même API, même base, même administration).
//  · COWORKING_APP_HOSTS=app.maisonbeauxlieux.com : l'hôte sert l'application à la racine (le site vitrine n'y est jamais servi).
//  · COWORKING_APP_PATH=enabled : prévisualisation sous /app sur l'hôte courant (préproduction protégée uniquement).
// Absents : aucun changement pour le site. Le cookie de session reste propre à chaque hôte (pas de cookie de domaine partagé).
import express, { type Express, type Request } from "express";
import fs from "node:fs";
import path from "node:path";

const hosts = () => (process.env.COWORKING_APP_HOSTS ?? "").split(",").map(h => h.trim().toLowerCase()).filter(Boolean);
/** Origines des applications natives (Capacitor : iOS capacitor://localhost, Android https://localhost). */
export const nativeOrigins = () => (process.env.COWORKING_NATIVE_ORIGINS ?? "capacitor://localhost,https://localhost").split(",").map(o => o.trim()).filter(Boolean);
export const isAppHost = (req: Request) => hosts().includes((req.hostname ?? "").toLowerCase());
const pathMode = () => process.env.COWORKING_APP_PATH === "enabled";
// Ressources du site vitrine également servies sur l'hôte de l'application (photos des espaces, icônes).
const shared = /^\/(?:api\/|images\/|media\/espaces\/|favicon\.png$|apple-touch-icon\.png$)/;

/** Doit être appelé avant les routes SEO et le rendu du site : sur l'hôte de l'application, seules l'API et les ressources partagées passent. */
export function registerCoworkingHost(app: Express, distDir: string | null) {
  const dir = distDir && fs.existsSync(path.join(distDir, "index.html")) ? distDir : null;
  // Coque relue si le build change (même conteneur reconstruit sur place) : jamais de références vers des fichiers disparus.
  let cached: { mtime: number; html: string } | null = null;
  const shell = () => {
    if (!dir) return null;
    try {
      const file = path.join(dir, "index.html");
      const mtime = fs.statSync(file).mtimeMs;
      if (!cached || cached.mtime !== mtime) cached = { mtime, html: fs.readFileSync(file, "utf8") };
      return cached.html;
    } catch { return null; }
  };
  const assets = dir ? express.static(path.join(dir, "coworking-assets"), { immutable: true, maxAge: "365d", index: false, fallthrough: false }) : null;
  const send = (res: express.Response, base: string) => {
    const template = shell();
    if (!template) return res.status(503).type("text/plain").send("Application en cours de déploiement.");
    res.set({ "Cache-Control": "no-cache", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "strict-origin-when-cross-origin", "X-Content-Type-Options": "nosniff" })
      .type("html").send(template.replace("<head>", `<head><meta name="coworking-base" content="${base}">`)
        .replace('href="manifest.webmanifest"', `href="${base}/manifest.webmanifest"`));
  };
  const worker = (res: express.Response, scope: string) => {
    if (!dir) return res.status(404).end();
    res.set({ "Cache-Control": "no-cache", "Service-Worker-Allowed": scope, "Content-Type": "text/javascript; charset=utf-8" }).sendFile(path.join(dir, "sw.js"));
  };
  app.use((req, res, next) => {
    const appHost = isAppHost(req);
    const prefixed = pathMode() && !appHost && (req.path === "/app" || req.path.startsWith("/app/"));
    if (!appHost && !prefixed && !(pathMode() && req.path.startsWith("/coworking-assets/"))) return next();
    if (appHost && shared.test(req.path)) return next();
    // Liens d'application (ouverture de l'app native depuis un lien https) : publiés seulement quand les identifiants de signature
    // sont fournis (empreinte du certificat Android, identifiant d'équipe Apple). Sinon 404 : aucun lien revendiqué par défaut.
    if (appHost && req.path === "/.well-known/assetlinks.json") {
      const pkg = process.env.COWORKING_ANDROID_PACKAGE, prints = (process.env.COWORKING_ANDROID_CERT_SHA256 ?? "").split(",").map(v => v.trim()).filter(Boolean);
      if (!pkg || !prints.length) return res.status(404).type("text/plain").send("Introuvable.");
      return res.set("Cache-Control", "public, max-age=3600").json([{ relation: ["delegate_permission/common.handle_all_urls"],
        target: { namespace: "android_app", package_name: pkg, sha256_cert_fingerprints: prints } }]);
    }
    if (appHost && req.path === "/.well-known/apple-app-site-association") {
      // Identifiant d'application Apple = « TEAMID.bundle » (Team ID à 10 caractères fourni par Apple, jamais deviné) ; un format
      // invalide n'est jamais publié (un fichier faux bloquerait les liens universels jusqu'à la prochaine relecture par iOS).
      const appId = (process.env.COWORKING_IOS_APP_ID ?? "").trim();
      if (!/^[A-Z0-9]{10}\.[A-Za-z0-9.-]+$/.test(appId)) return res.status(404).type("text/plain").send("Introuvable.");
      return res.set("Cache-Control", "public, max-age=3600").type("application/json")
        .send(JSON.stringify({ applinks: { details: [{ appIDs: [appId], components: [
          { "/": "/paiement/*", comment: "Retour après paiement Stripe" }, { "/": "/reservations/*" }, { "/": "/reservations" },
          { "/": "/espaces/*" }, { "/": "/forfaits" }, { "/": "/forfaits/*" }, { "/": "/compte/*" },
        ] }] } }));
    }
    if (req.path.startsWith("/coworking-assets/")) {
      if (!assets) return res.status(404).end();
      req.url = req.url.slice("/coworking-assets".length);
      return assets(req, res, next);
    }
    if (req.method !== "GET" && req.method !== "HEAD") return res.status(405).end();
    const base = prefixed ? "/app" : "";
    const rest = prefixed ? req.path.slice(4) || "/" : req.path;
    if (rest === "/robots.txt") return res.type("text/plain").set("Cache-Control", "no-cache").send("User-agent: *\nDisallow: /\n");
    if (rest === "/sw.js") return worker(res, `${base}/`);
    if (rest === "/manifest.webmanifest" && dir) return res.type("application/manifest+json").set("Cache-Control", "no-cache").sendFile(path.join(dir, "manifest.webmanifest"));
    if (/\.[a-z0-9]{2,5}$/i.test(rest)) return res.status(404).set("X-Robots-Tag", "noindex").type("text/plain").send("Introuvable.");
    return send(res, base);
  });
}
