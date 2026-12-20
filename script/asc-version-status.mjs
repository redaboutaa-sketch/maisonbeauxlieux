// État d'une version App Store (lecture seule) : examen Apple, publication. Aucune écriture.
//   ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH, BUNDLE_ID, VERSION  [GITHUB_STEP_SUMMARY]
import { appendFileSync } from "node:fs";
import { env, get } from "./asc-api.mjs";
const summary = (line) => { console.log(line); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`); };
const bundleId = env("BUNDLE_ID"), version = env("VERSION");
const { data: [app] } = await get(`/v1/apps?filter[bundleId]=${encodeURIComponent(bundleId)}&fields[apps]=name`);
const { data: [v] } = await get(`/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS&filter[versionString]=${encodeURIComponent(version)}&fields[appStoreVersions]=appStoreState,appVersionState,releaseType,earliestReleaseDate&limit=1`);
if (!v) throw new Error(`Version ${version} introuvable`);
summary(`ETAT_VERSION=${v.attributes.appStoreState} (${v.attributes.appVersionState ?? "-"}) · publication ${v.attributes.releaseType}`);
