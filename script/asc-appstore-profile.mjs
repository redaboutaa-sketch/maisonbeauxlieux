// Profil App Store du Bundle ID pour le certificat de distribution du trousseau temporaire (numéro de série CERT_SERIAL).
// Réutilise un profil actif existant ; sinon en crée un (« MBL App Store CI »). Ne supprime ni ne révoque rien.
// Installe le profil dans ~/Library/MobileDevice/Provisioning Profiles et écrit PROFILE_NAME dans $GITHUB_ENV.
//   ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH, BUNDLE_ID, CERT_SERIAL
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { env, get, request } from "./asc-api.mjs";

const norm = (s) => s.toUpperCase().replace(/[^0-9A-F]/g, "").replace(/^0+/, "");
const serial = norm(env("CERT_SERIAL")), bundleId = env("BUNDLE_ID");
const { data: certs } = await get("/v1/certificates?filter[certificateType]=DISTRIBUTION&limit=200&fields[certificates]=serialNumber,displayName,expirationDate");
const cert = certs.find(c => norm(c.attributes.serialNumber) === serial);
if (!cert) throw new Error("Le certificat du secret IOS_DIST_P12_BASE64 n'existe pas (ou plus) chez Apple : voir docs/ios/github-actions.md § Certificat.");
const { data: bundles } = await get(`/v1/bundleIds?filter[identifier]=${encodeURIComponent(bundleId)}`);
const bundle = bundles.find(b => b.attributes.identifier === bundleId);
if (!bundle) throw new Error(`Identifiant ${bundleId} absent du portail développeur.`);
const { data: profiles } = await get(`/v1/bundleIds/${bundle.id}/profiles?limit=200&fields[profiles]=name,profileType,profileState,profileContent,uuid,certificates&include=certificates`);
let profile = profiles.find(p => p.attributes.profileType === "IOS_APP_STORE" && p.attributes.profileState === "ACTIVE"
  && (p.relationships?.certificates?.data ?? []).some(c => c.id === cert.id));
if (!profile) {
  ({ data: profile } = await request("POST", "/v1/profiles", { data: { type: "profiles",
    attributes: { name: `MBL App Store CI ${cert.attributes.expirationDate?.slice(0, 10) ?? ""}`.trim(), profileType: "IOS_APP_STORE" },
    relationships: { bundleId: { data: { type: "bundleIds", id: bundle.id } }, certificates: { data: [{ type: "certificates", id: cert.id }] } } } }));
  console.log(`Profil App Store créé : « ${profile.attributes.name} »`);
} else console.log(`Profil App Store existant : « ${profile.attributes.name} »`);
const dir = `${homedir()}/Library/MobileDevice/Provisioning Profiles`;
mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}/${profile.attributes.uuid}.mobileprovision`, Buffer.from(profile.attributes.profileContent, "base64"));
appendFileSync(env("GITHUB_ENV"), `PROFILE_NAME=${profile.attributes.name}\n`);
