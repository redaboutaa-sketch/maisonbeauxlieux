// Prépare une version App Store (App Store Connect › Distribution) sans jamais la soumettre :
//   1. crée la version VERSION (iOS) si elle n'existe pas, en publication MANUELLE (aucune mise en ligne automatique) ;
//   2. y associe la build BUILD_NUMBER (traitement VALID, audience APP_STORE_ELIGIBLE) ;
//   3. renseigne « Nouveautés » (fr-FR) avec le texte de docs/appstore/fiche-fr.md, section « Notes de version VERSION » ;
//   4. contrôle la fiche (localisations, captures, copyright) et l'écrit dans le résumé.
// Aucune soumission App Review, aucun envoi de captures ni de métadonnées autres que « Nouveautés ».
//   ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH, BUNDLE_ID, VERSION, BUILD_NUMBER  [GITHUB_STEP_SUMMARY]
import { appendFileSync, readFileSync } from "node:fs";
import { env, get, request } from "./asc-api.mjs";

const summary = (line) => { console.log(line); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`); };
const bundleId = env("BUNDLE_ID"), version = env("VERSION"), build = env("BUILD_NUMBER");
if (!/^\d+\.\d+(\.\d+)?$/.test(version)) throw new Error(`Version invalide : ${version}`);
const esc = version.replace(/\./g, "\\.");
const block = new RegExp(`## Notes de version ${esc}\\n((?:>.*\\n?)+)`).exec(readFileSync("docs/appstore/fiche-fr.md", "utf8"));
if (!block) throw new Error(`Section « Notes de version ${version} » absente de docs/appstore/fiche-fr.md`);
const whatsNew = block[1].split("\n").map(l => l.replace(/^>\s?/, "")).join("\n").trim();

const { data: [app] } = await get(`/v1/apps?filter[bundleId]=${encodeURIComponent(bundleId)}&fields[apps]=name`);
if (!app) throw new Error(`Aucune app pour ${bundleId}`);
summary(`### Version App Store ${version} — « ${app.attributes.name} »`);

const editable = new Set(["PREPARE_FOR_SUBMISSION", "DEVELOPER_REJECTED", "REJECTED", "METADATA_REJECTED", "INVALID_BINARY"]);
const { data: versions } = await get(`/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS&fields[appStoreVersions]=versionString,appStoreState,appVersionState,releaseType,copyright&limit=20`);
const stateOf = v => v.attributes.appVersionState ?? v.attributes.appStoreState;
summary(`- Versions existantes : ${versions.map(v => `${v.attributes.versionString} (${stateOf(v)})`).join(", ") || "aucune"}`);
let v = versions.find(x => x.attributes.versionString === version);
const other = versions.find(x => x !== v && editable.has(x.attributes.appStoreState));
if (!v && other) throw new Error(`La version ${other.attributes.versionString} est encore en préparation (${other.attributes.appStoreState}) : Apple n'en autorise qu'une à la fois. Rien n'a été créé.`);
if (v && !editable.has(v.attributes.appStoreState)) throw new Error(`La version ${version} existe déjà à l'état ${v.attributes.appStoreState} : non modifiable, rien n'a été changé.`);
if (!v) {
  ({ data: v } = await request("POST", "/v1/appStoreVersions", { data: { type: "appStoreVersions",
    attributes: { platform: "IOS", versionString: version, releaseType: "MANUAL" },
    relationships: { app: { data: { type: "apps", id: app.id } } } } }));
  summary(`- Version ${version} **créée** (publication manuelle)`);
} else summary(`- Version ${version} déjà présente (${stateOf(v)}) : mise à jour`);
if (v.attributes.releaseType !== "MANUAL") {
  await request("PATCH", `/v1/appStoreVersions/${v.id}`, { data: { type: "appStoreVersions", id: v.id, attributes: { releaseType: "MANUAL" } } });
}
summary("- Publication : **manuelle** (après validation d'Apple, la mise en ligne reste un clic dans App Store Connect)");

const { data: [b] } = await get(`/v1/builds?filter[app]=${app.id}&filter[version]=${encodeURIComponent(build)}&filter[preReleaseVersion.version]=${encodeURIComponent(version)}&fields[builds]=version,processingState,buildAudienceType,expired&limit=1`);
if (!b) throw new Error(`Build ${version} (${build}) introuvable`);
const ba = b.attributes;
if (ba.processingState !== "VALID" || ba.expired || ba.buildAudienceType !== "APP_STORE_ELIGIBLE") throw new Error(`Build ${build} non sélectionnable : ${ba.processingState}, ${ba.buildAudienceType}${ba.expired ? ", expirée" : ""}`);
await request("PATCH", `/v1/appStoreVersions/${v.id}/relationships/build`, { data: { type: "builds", id: b.id } });
summary(`- Build associée : **${version} (${build})** — ${ba.processingState}, ${ba.buildAudienceType}`);

const { data: locs } = await get(`/v1/appStoreVersions/${v.id}/appStoreVersionLocalizations?fields[appStoreVersionLocalizations]=locale,description,keywords,whatsNew,supportUrl,marketingUrl,promotionalText&limit=50`);
const fr = locs.find(l => l.attributes.locale === "fr-FR");
if (!fr) throw new Error("Localisation fr-FR absente de la version : rien d'autre n'a été modifié");
await request("PATCH", `/v1/appStoreVersionLocalizations/${fr.id}`, { data: { type: "appStoreVersionLocalizations", id: fr.id, attributes: { whatsNew } } });
summary(`- Nouveautés (fr-FR) : « ${whatsNew} »`);
for (const l of locs) {
  const a = l.attributes;
  const { data: sets } = await get(`/v1/appStoreVersionLocalizations/${l.id}/appScreenshotSets?include=appScreenshots&limit=50`);
  const shots = sets.map(s => `${s.attributes.screenshotDisplayType} : ${s.relationships?.appScreenshots?.data?.length ?? "?"}`).join(", ") || "aucune";
  summary(`- Fiche ${a.locale} : description ${a.description ? `${a.description.length} car.` : "**manquante**"}, mots-clés ${a.keywords ? "oui" : "**manquants**"}, assistance ${a.supportUrl ? "oui" : "**manquante**"}, nouveautés ${l.id === fr.id || a.whatsNew ? "oui" : "**manquantes**"} ; captures ${shots}`);
}
const { data: vv } = await get(`/v1/appStoreVersions/${v.id}?fields[appStoreVersions]=copyright,releaseType,appStoreState`);
summary(`- Copyright : ${vv.attributes.copyright || "**à renseigner**"} · état : ${vv.attributes.appStoreState}`);
if (process.env.SUBMIT_REVIEW !== "true") summary(`- **Aucune soumission à App Review** : soumission manuelle (App Store Connect › Distribution › ${version} › Ajouter pour vérification) ou entrée submit_review.`);
