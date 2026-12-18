// Diagnostic de signature (lecture seule) : droits de la clé API sur « Certificates, Identifiers & Profiles », certificats de
// distribution existants (nombre, échéance ; jamais de contenu), profils App Store et capacités de l'identifiant d'application.
// Aucune création, aucune révocation. Résultat dans le résumé de l'exécution GitHub Actions.
import { appendFileSync } from "node:fs";
import { env, get } from "./asc-api.mjs";

const out = (l) => { console.log(l); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${l}\n`); };
const bundleId = env("BUNDLE_ID");
out("### Diagnostic de signature (lecture seule)");
const step = async (label, fn) => { try { await fn(); } catch (e) { out(`- ${label} : **inaccessible** (${e.message})`); } };
await step("Certificats", async () => {
  const { data } = await get("/v1/certificates?limit=200&fields[certificates]=certificateType,displayName,expirationDate,platform");
  const dist = data.filter(c => /DISTRIBUTION/.test(c.attributes.certificateType));
  out(`- Certificats visibles par la clé : ${data.length}, dont distribution : ${dist.length}`);
  for (const c of dist) out(`  - ${c.attributes.certificateType} « ${c.attributes.displayName} », échéance ${c.attributes.expirationDate?.slice(0, 10)}`);
});
await step("Identifiant d'application", async () => {
  const { data } = await get(`/v1/bundleIds?filter[identifier]=${encodeURIComponent(bundleId)}&include=bundleIdCapabilities`);
  const b = data.find(d => d.attributes.identifier === bundleId);
  if (!b) return out(`- Identifiant ${bundleId} : **absent** du portail développeur`);
  const caps = await get(`/v1/bundleIds/${b.id}/bundleIdCapabilities`);
  out(`- Identifiant ${bundleId} : présent ; capacités : ${caps.data.map(c => c.attributes.capabilityType).join(", ") || "aucune"}`);
  const profiles = await get(`/v1/bundleIds/${b.id}/profiles?fields[profiles]=name,profileType,profileState,expirationDate`);
  out(`- Profils : ${profiles.data.map(p => `${p.attributes.profileType} « ${p.attributes.name} » ${p.attributes.profileState}`).join(" ; ") || "aucun"}`);
});
await step("Appareils", async () => {
  const { data } = await get("/v1/devices?limit=200&fields[devices]=platform,status");
  out(`- Appareils enregistrés : ${data.filter(d => d.attributes.status === "ENABLED").length}`);
});
