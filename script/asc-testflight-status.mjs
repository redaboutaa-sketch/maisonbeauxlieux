// Suivi d'une build envoyée à App Store Connect (lecture seule) : traitement Apple, conformité, état TestFlight interne.
// Utilisé par .github/workflows/ios-testflight.yml après l'envoi. Aucune écriture, aucune soumission App Review.
//   ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH (fichier .p8 temporaire du runner), BUNDLE_ID, BUILD_NUMBER, MARKETING_VERSION
//   [ASC_WAIT_MINUTES=30]  [GITHUB_STEP_SUMMARY]
// La clé n'est jamais affichée : seul le jeton signé (valide 15 min) part vers api.appstoreconnect.apple.com.
import { createPrivateKey, sign } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";

const env = (k) => { const v = process.env[k]; if (!v) throw new Error(`Variable manquante : ${k}`); return v; };
const key = createPrivateKey(readFileSync(env("ASC_KEY_PATH")));
const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
function token() {
  const now = Math.floor(Date.now() / 1000);
  const head = `${b64({ alg: "ES256", kid: env("ASC_KEY_ID"), typ: "JWT" })}.${b64({ iss: env("ASC_ISSUER_ID"), iat: now, exp: now + 900, aud: "appstoreconnect-v1" })}`;
  return `${head}.${sign("sha256", Buffer.from(head), { key, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
}
async function get(path) {
  const r = await fetch(`https://api.appstoreconnect.apple.com${path}`, { headers: { Authorization: `Bearer ${token()}` } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`App Store Connect ${r.status} sur ${path.split("?")[0]} : ${(body.errors ?? []).map(e => e.detail ?? e.title).join(" ; ")}`);
  return body;
}
const summary = (line) => { console.log(line); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`); };

const bundleId = env("BUNDLE_ID"), build = env("BUILD_NUMBER"), version = env("MARKETING_VERSION");
const { data: apps } = await get(`/v1/apps?filter[bundleId]=${encodeURIComponent(bundleId)}&fields[apps]=name,bundleId`);
if (!apps.length) throw new Error(`Aucune app App Store Connect pour ${bundleId}`);
const app = apps[0];
summary(`- App Store Connect : « ${app.attributes.name} » (Apple ID ${app.id})`);

const deadline = Date.now() + Number(process.env.ASC_WAIT_MINUTES ?? 30) * 60_000;
let b;
for (;;) {
  const res = await get(`/v1/builds?filter[app]=${app.id}&filter[version]=${encodeURIComponent(build)}&filter[preReleaseVersion.version]=${encodeURIComponent(version)}&include=buildBetaDetail&limit=1`);
  b = res.data[0];
  const state = b?.attributes.processingState ?? "pas encore visible";
  console.log(`${new Date().toISOString()} build ${version} (${build}) : ${state}`);
  if (b && state !== "PROCESSING") { b.detail = (res.included ?? []).find(i => i.type === "buildBetaDetails"); break; }
  if (Date.now() > deadline) { summary(`- Traitement Apple : **toujours en cours** après ${process.env.ASC_WAIT_MINUTES ?? 30} min (${state}) ; voir App Store Connect › TestFlight`); process.exit(0); }
  await new Promise(r => setTimeout(r, 60_000));
}
const a = b.attributes;
summary(`- Traitement Apple : **${a.processingState}**${a.expired ? " (expirée)" : ""}`);
summary(`- Chiffrement : usesNonExemptEncryption = ${a.usesNonExemptEncryption ?? "non renseigné (déclaré dans Info.plist)"}`);
if (b.detail) summary(`- TestFlight interne : ${b.detail.attributes.internalBuildState} · externe : ${b.detail.attributes.externalBuildState} (aucune soumission externe)`);
const { data: groups } = await get(`/v1/apps/${app.id}/betaGroups?fields[betaGroups]=name,isInternalGroup,hasAccessToAllBuilds`);
const internal = groups.filter(g => g.attributes.isInternalGroup);
summary(internal.length
  ? `- Groupes internes : ${internal.map(g => `« ${g.attributes.name} »${g.attributes.hasAccessToAllBuilds ? " (toutes les builds automatiquement)" : " (ajout manuel de la build)"}`).join(", ")}`
  : "- Groupes internes : aucun ; en créer un dans App Store Connect › TestFlight › Testeurs internes");
if (a.processingState !== "VALID") { console.error(`Build non valide : ${a.processingState} (voir l'e-mail d'Apple ou App Store Connect › Activité)`); process.exit(1); }
