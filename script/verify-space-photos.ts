// Recette des photos individuelles des espaces : PostgreSQL jetable, comptes fictifs, aucun SMTP.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import express from "express";
import { createServer } from "node:http";
import { eq } from "drizzle-orm";

if (!/^postgresql:\/\/maison_fixture@127\.0\.0\.1:\d+\/maison_support_fixture$/.test(process.env.DATABASE_URL ?? "") || process.env.NODE_ENV !== "test") {
  throw new Error("Utiliser uniquement la base de test locale isolée.");
}
const { registerRoutes } = await import("../server/routes");
const { db } = await import("../server/db");
const S = await import("../shared/schema");
const { spaceImage } = await import("../shared/seo");
async function start() {
  const app = express(); app.use(express.json({ limit: "10mb" }));
  const server = createServer(app); await registerRoutes(server, app);
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  return { server, origin: `http://127.0.0.1:${(server.address() as { port: number }).port}` };
}
let { server, origin } = await start();
const results: string[] = [];
const ok = (l: string) => { results.push(l); console.log(`OK  ${l}`); };
const password = "FixturePhotos-P1-NotReal";
function browser(name: string) {
  let cookie = "";
  return async (path: string, method = "GET", body?: unknown, status = 200) => {
    const r = await fetch(origin + path, { method, headers: { cookie, "Content-Type": "application/json", "X-Site-Request": "1" }, body: method === "GET" ? undefined : JSON.stringify(body ?? {}) });
    if (r.headers.has("set-cookie")) cookie = r.headers.get("set-cookie")!.split(";")[0];
    const text = await r.text(); let data: any = text; try { data = JSON.parse(text); } catch { /* */ }
    assert.equal(r.status, status, `[${name}] ${method} ${path}: ${data?.message ?? ""}`);
    return data;
  };
}
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const WEBP = Buffer.from("UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==", "base64");
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("JFIF fictif"), Buffer.from([0xff, 0xd9])]);
const url = (buf: Buffer, type: string) => `data:${type};base64,${buf.toString("base64")}`;
const sha = (buf: Buffer) => createHash("sha256").update(buf).digest("hex");
const media = async (path: string) => { const r = await fetch(origin + path); return { status: r.status, type: r.headers.get("content-type"), cache: r.headers.get("cache-control"), sha: sha(Buffer.from(await r.arrayBuffer())) }; };

const direction = browser("direction"), visitor = browser("visiteur"), client = browser("client"), planner = browser("planning");
try {
  const dir = await direction("/api/auth/register", "POST", { firstName: "Dora", lastName: "Direction", email: "direction@example.invalid", password });
  await db.update(S.users).set({ role: "admin" }).where(eq(S.users.id, dir.id));
  await client("/api/auth/register", "POST", { firstName: "Cléo", lastName: "Cliente", email: "client@example.invalid", password });
  await planner("/api/auth/register", "POST", { firstName: "Paul", lastName: "Planning", email: "planning@example.invalid", password });
  await direction("/api/team/planning/team/roles", "POST", { email: "planning@example.invalid", role: "planning", verified: true });
  const room = (name: string, slug: string) => ({ name, slug, description: "Fixture", surface: 13, capacity: "fixture", hourlyPrice: "18.00", halfDayPrice: "35.00", dayPrice: "55.00", equipment: [], usageTypes: [] });
  const [equilibre, essentiel, eclat] = await db.insert(S.spaces).values([room("Espace Équilibre - Pour les professionnels(les)", "espace-equilibre"), room("Espace Essentiel", "espace-essentiel"), room("Espace Éclat", "espace-eclat")]).returning();
  const spacesNow = async () => Object.fromEntries(((await visitor("/api/spaces")) as any[]).map(s => [s.slug, s]));
  const before = await spacesNow();
  assert.ok(Object.values(before).every((s: any) => s.imageUrl === null));
  assert.deepEqual(["equilibre", "essentiel", "eclat"].map(k => spaceImage(before[`espace-${k}`])), ["equilibre", "essentiel", "eclat"].map(k => `/images/lieu-${k}.webp`), "Situation de départ : photo réelle de chaque espace fournie avec le site");

  // Permissions
  await visitor(`/api/admin/spaces/${equilibre.id}/photo`, "POST", { imageData: url(PNG, "image/png") }, 401);
  await client(`/api/admin/spaces/${equilibre.id}/photo`, "POST", { imageData: url(PNG, "image/png") }, 403);
  await planner(`/api/admin/spaces/${equilibre.id}/photo`, "POST", { imageData: url(PNG, "image/png") }, 403);
  await client(`/api/admin/spaces/${equilibre.id}/photo`, "DELETE", {}, 403);
  await client(`/api/admin/spaces/${equilibre.id}/photo-alt`, "PUT", { alt: "forgé" }, 403);
  assert.equal((await db.select().from(S.mediaSpacePhotos)).length, 0);
  ok("Compte sans permission (visiteur, client, responsable planning) : envoi, retrait et texte refusés côté serveur, aucun fichier enregistré");

  // 1. Équilibre
  const e1 = await direction(`/api/admin/spaces/${equilibre.id}/photo`, "POST", { imageData: url(PNG, "image/png"), alt: "Cabine Équilibre, table de soin et lumière douce" });
  let now = await spacesNow();
  assert.match(now["espace-equilibre"].imageUrl, /^\/media\/espaces\/[0-9a-f-]{36}\.png$/);
  assert.equal(now["espace-essentiel"].imageUrl, null); assert.equal(now["espace-eclat"].imageUrl, null);
  assert.equal(now["espace-equilibre"].imageAlt, "Cabine Équilibre, table de soin et lumière douce");
  ok("Photo d’Équilibre : seul Équilibre reçoit la nouvelle référence (Essentiel et Éclat inchangés)");

  // 2. Essentiel
  await direction(`/api/admin/spaces/${essentiel.id}/photo`, "POST", { imageData: url(WEBP, "image/webp") });
  now = await spacesNow();
  assert.match(now["espace-essentiel"].imageUrl, /\.webp$/);
  assert.equal(now["espace-equilibre"].imageUrl, e1.imageUrl, "Équilibre conserve sa photo");
  assert.notEqual(now["espace-essentiel"].imageUrl, now["espace-equilibre"].imageUrl);
  ok("Photo d’Essentiel : autre référence ; Équilibre conserve la sienne");

  // 5–6. Affichage : liste, fiche, fichier servi, application
  const one = await visitor("/api/spaces/espace-equilibre");
  assert.equal(one.imageUrl, e1.imageUrl);
  const served = await media(e1.imageUrl);
  assert.equal(served.status, 200); assert.equal(served.type, "image/png"); assert.equal(served.sha, sha(PNG));
  assert.match(served.cache ?? "", /immutable/);
  assert.equal((await media(now["espace-essentiel"].imageUrl)).type, "image/webp");
  assert.equal((await media(`${e1.imageUrl}?w=420`)).type, "image/webp", "Version allégée"); assert.equal((await media(`${e1.imageUrl}?w=421`)).type, "image/png", "Largeur non prévue : original");
  const app = Object.fromEntries(((await visitor("/api/coworking/catalog")) as any[]).map(s => [s.slug, s]));
  assert.equal(app["espace-equilibre"].image, e1.imageUrl); assert.equal(app["espace-essentiel"].image, now["espace-essentiel"].imageUrl);
  assert.equal(app["espace-equilibre"].imageAlt, "Cabine Équilibre, table de soin et lumière douce");
  assert.equal(app["espace-eclat"].image, "/images/lieu-eclat.webp", "Sans photo : visuel de repli");
  assert.equal((await media("/media/espaces/00000000-0000-4000-8000-000000000000.png")).status, 404);
  assert.equal((await media(e1.imageUrl.replace(".png", ".webp"))).status, 404, "Extension incohérente refusée");
  ok("Liste, fiche, fichier diffusé (type réel, cache immuable par version) et application : chaque espace lit sa propre photo ; repli pour les autres");

  // 9. Fichiers refusés, ancienne photo conservée
  const keep = (await spacesNow())["espace-equilibre"].imageUrl;
  const gif = Buffer.from("GIF89a" + "x".repeat(20));
  const refused = [
    [{ imageData: url(Buffer.from("ceci n’est pas une image"), "image/png") }, 415],
    [{ imageData: url(gif, "image/gif") }, 415],
    [{ imageData: url(Buffer.concat([Buffer.from("<svg"), PNG]), "image/png") }, 415],
    [{ imageData: url(Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]), "image/png") }, 413],
    [{ imageData: "data:image/png;base64,@@@" }, 400],
  ] as const;
  for (const [body, status] of refused) await direction(`/api/admin/spaces/${equilibre.id}/photo`, "POST", body, status);
  assert.equal((await spacesNow())["espace-equilibre"].imageUrl, keep);
  assert.equal((await db.select().from(S.mediaSpacePhotos)).length, 2, "Aucun fichier enregistré pour un envoi refusé");
  ok("Fichier invalide (texte, GIF, faux PNG) ou trop volumineux (> 5 Mo) : refus explicite, ancienne photo conservée, aucun fichier orphelin");

  // Remplacement : nouvelle référence unique, l'ancien fichier n'est pas écrasé
  const e2 = await direction(`/api/admin/spaces/${equilibre.id}/photo`, "POST", { imageData: url(JPEG, "image/jpeg") });
  assert.notEqual(e2.imageUrl, e1.imageUrl); assert.match(e2.imageUrl, /\.jpg$/);
  assert.equal((await media(e1.imageUrl)).status, 200, "Ancienne version conservée (historique)");
  assert.equal(e2.imageAlt, "Cabine Équilibre, table de soin et lumière douce", "Texte alternatif conservé si non fourni");
  ok("Remplacement : nouvelle adresse unique (aucun fichier partagé écrasé, nouvelle photo visible sans vider le cache)");

  // 8. Image générale modifiée
  await direction("/api/admin/upload-image", "POST", { key: "section-cabin", imageData: url(PNG, "image/png"), label: "Section cabine" });
  await direction("/api/admin/upload-image", "POST", { key: "hero-spaces", imageData: url(PNG, "image/png"), label: "Hero Nos Espaces" });
  now = await spacesNow();
  assert.equal(now["espace-equilibre"].imageUrl, e2.imageUrl); assert.match(now["espace-essentiel"].imageUrl, /\.webp$/); assert.equal(now["espace-eclat"].imageUrl, null);
  // Modifier un espace (nom, prix) ne touche pas sa photo
  await direction(`/api/admin/spaces/${essentiel.id}`, "PUT", { name: "Espace Essentiel", description: "Fixture", surface: 15, capacity: "fixture", halfDayPrice: "35", dayPrice: "55", equipment: [], usageTypes: [] });
  assert.match((await spacesNow())["espace-essentiel"].imageUrl, /\.webp$/);
  ok("Images générales (« Section cabine », « Hero — Nos Espaces ») et fiche texte d’un espace modifiées : photos personnalisées inchangées");

  // 7. Retrait ciblé
  await direction(`/api/admin/spaces/${equilibre.id}/photo`, "DELETE", {});
  now = await spacesNow();
  assert.equal(now["espace-equilibre"].imageUrl, null); assert.equal(now["espace-equilibre"].imageAlt, null);
  assert.match(now["espace-essentiel"].imageUrl, /\.webp$/);
  assert.equal(spaceImage(now["espace-equilibre"]), "/images/lieu-equilibre.webp");
  assert.equal((await media(e2.imageUrl)).status, 200, "Fichier conservé (aucune suppression physique)");
  ok("Retrait de la photo d’Équilibre : seul Équilibre revient au visuel de repli ; Essentiel garde la sienne ; fichier conservé");

  // 3–4. Reconnexion et redémarrage (redéploiement) : même base, nouvelles sessions, nouveau serveur
  const ess = now["espace-essentiel"].imageUrl;
  await direction(`/api/admin/spaces/${equilibre.id}/photo`, "POST", { imageData: url(PNG, "image/png") });
  const eqUrl = (await spacesNow())["espace-equilibre"].imageUrl;
  server.close(); ({ server, origin } = await start());
  const again = browser("direction reconnectée");
  await again("/api/auth/login", "POST", { email: "direction@example.invalid", password });
  now = await spacesNow();
  assert.equal(now["espace-equilibre"].imageUrl, eqUrl); assert.equal(now["espace-essentiel"].imageUrl, ess);
  assert.equal((await media(eqUrl)).sha, sha(PNG)); assert.equal((await media(ess)).sha, sha(WEBP));
  ok("Rechargement, reconnexion et redémarrage du serveur : références et fichiers toujours disponibles (stockage en base, hors dossier de build)");
  console.log(`\n${results.length} groupes de contrôles réussis.`);
} finally { server.close(); }
process.exit(0);
