// Soumission d'une version App Store déjà préparée à App Review (accord explicite de la direction, entrée « submit_review »).
// Garde-fous : version VERSION à l'état PREPARE_FOR_SUBMISSION, build BUILD_NUMBER associée, publication MANUELLE,
// informations de revue présentes (contact, compte de démonstration : présence contrôlée, valeurs jamais affichées).
// Après validation d'Apple, la mise en ligne reste manuelle.
//   ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH, BUNDLE_ID, VERSION, BUILD_NUMBER  [GITHUB_STEP_SUMMARY]
import { appendFileSync } from "node:fs";
import { env, get, request } from "./asc-api.mjs";

const summary = (line) => { console.log(line); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`); };
const bundleId = env("BUNDLE_ID"), version = env("VERSION"), build = env("BUILD_NUMBER");
const { data: [app] } = await get(`/v1/apps?filter[bundleId]=${encodeURIComponent(bundleId)}&fields[apps]=name`);
const { data: [v] } = await get(`/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS&filter[versionString]=${encodeURIComponent(version)}&fields[appStoreVersions]=versionString,appStoreState,releaseType&limit=1`);
summary(`### Soumission App Review — ${app.attributes.name} ${version}`);
if (!v) throw new Error(`Version ${version} introuvable`);
if (v.attributes.appStoreState !== "PREPARE_FOR_SUBMISSION") throw new Error(`Version ${version} à l'état ${v.attributes.appStoreState} : rien n'est soumis`);
if (v.attributes.releaseType !== "MANUAL") throw new Error(`Publication ${v.attributes.releaseType} : attendue MANUAL, rien n'est soumis`);
const { data: b } = await get(`/v1/appStoreVersions/${v.id}/build?fields[builds]=version,processingState,buildAudienceType`);
if (!b || b.attributes.version !== build || b.attributes.processingState !== "VALID") throw new Error(`Build associée ${b?.attributes.version ?? "aucune"} : attendue ${build} VALID, rien n'est soumis`);
summary(`- Version ${version}, build ${build} (${b.attributes.processingState}, ${b.attributes.buildAudienceType}), publication manuelle`);

const rd = await get(`/v1/appStoreVersions/${v.id}/appStoreReviewDetail`).then(r => r.data).catch(() => null);
const a = rd?.attributes ?? {};
const contact = Boolean(a.contactFirstName && a.contactLastName && a.contactPhone && a.contactEmail);
const demo = a.demoAccountRequired === false || Boolean(a.demoAccountName && a.demoAccountPassword);
summary(`- Informations de revue : contact ${contact ? "renseigné" : "**manquant**"} · compte de démonstration ${a.demoAccountRequired === false ? "non requis" : demo ? "renseigné" : "**manquant**"} · notes ${a.notes ? "présentes" : "absentes"}`);
if (!rd || !contact || !demo) throw new Error("Informations de revue incomplètes (App Store Connect › 1.0.1 › Informations pour la vérification de l'app) : rien n'est soumis");

const { data: open } = await get(`/v1/reviewSubmissions?filter[app]=${app.id}&filter[platform]=IOS&filter[state]=READY_FOR_REVIEW&limit=5`);
let sub = open[0];
if (!sub) ({ data: sub } = await request("POST", "/v1/reviewSubmissions", { data: { type: "reviewSubmissions", attributes: { platform: "IOS" }, relationships: { app: { data: { type: "apps", id: app.id } } } } }));
const { data: items } = await get(`/v1/reviewSubmissions/${sub.id}/items?limit=20`);
if (!items.some(i => i.relationships?.appStoreVersion?.data?.id === v.id)) {
  await request("POST", "/v1/reviewSubmissionItems", { data: { type: "reviewSubmissionItems", relationships: {
    reviewSubmission: { data: { type: "reviewSubmissions", id: sub.id } }, appStoreVersion: { data: { type: "appStoreVersions", id: v.id } } } } });
}
const { data: done } = await request("PATCH", `/v1/reviewSubmissions/${sub.id}`, { data: { type: "reviewSubmissions", id: sub.id, attributes: { submitted: true } } });
summary(`- Soumission **${done.attributes.state}** (${done.attributes.submittedDate ?? "date en attente"})`);
const { data: after } = await get(`/v1/appStoreVersions/${v.id}?fields[appStoreVersions]=appStoreState`);
summary(`- État de la version : **${after.attributes.appStoreState}** ; mise en ligne manuelle après validation d'Apple`);
