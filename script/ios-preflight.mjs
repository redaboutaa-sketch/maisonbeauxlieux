// Contrôles avant compilation iOS (serveur Linux et Codemagic) : identifiants, versions, droits, confidentialité, icône,
// et absence de tout secret dans le bundle embarqué. Aucun accès réseau, aucun secret lu.
//   node script/ios-preflight.mjs            (après « npm run coworking:build » avec VITE_API_ORIGIN)
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const ios = path.join(root, "apps/coworking/ios/App");
const BUNDLE_ID = "com.maisonbeauxlieux.coworking";
const problems = []; const notes = [];
const fail = (m) => problems.push(m); const ok = (m) => notes.push(`OK  ${m}`);
const read = (p) => readFileSync(path.join(root, p), "utf8");
const plistValue = (xml, key) => (new RegExp(`<key>${key}</key>\\s*<(string|true|false)\\s*/?>([^<]*)`).exec(xml) ?? [])[1] === "string"
  ? new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`).exec(xml)[1] : (new RegExp(`<key>${key}</key>\\s*<(true|false)`).exec(xml) ?? [])[1];

// Projet Xcode
const pbx = read("apps/coworking/ios/App/App.xcodeproj/project.pbxproj");
const ids = [...pbx.matchAll(/PRODUCT_BUNDLE_IDENTIFIER = ([^;]+);/g)].map(m => m[1]);
ids.length && ids.every(i => i === BUNDLE_ID) ? ok(`Bundle ID ${BUNDLE_ID}`) : fail(`Bundle ID inattendu : ${ids.join(", ")}`);
const marketing = [...pbx.matchAll(/MARKETING_VERSION = ([^;]+);/g)].map(m => m[1]);
marketing.every(v => /^\d+\.\d+(\.\d+)?$/.test(v)) ? ok(`Version marketing ${marketing[0]}`) : fail(`Version marketing invalide : ${marketing}`);
const teams = [...pbx.matchAll(/DEVELOPMENT_TEAM = ([^;]+);/g)].map(m => m[1]);
teams.length === 2 && teams.every(t => t === "M3XYQ25XL6") ? ok("Team ID M3XYQ25XL6 (Debug et Release)") : fail(`Team ID inattendu : ${teams.join(", ") || "absent"}`);
const targets = [...pbx.matchAll(/IPHONEOS_DEPLOYMENT_TARGET = ([^;]+);/g)].map(m => Number(m[1]));
targets.every(t => t >= 16) ? ok(`iOS minimal ${Math.min(...targets)} (Capacitor 9 : 16+)`) : fail(`Cible iOS trop basse : ${targets}`);
/CODE_SIGN_ENTITLEMENTS = App\/App\.entitlements;/.test(pbx) ? ok("Droits rattachés à la cible") : fail("App.entitlements non rattaché (CODE_SIGN_ENTITLEMENTS)");
/PrivacyInfo\.xcprivacy in Resources/.test(pbx) ? ok("Privacy Manifest dans les ressources") : fail("PrivacyInfo.xcprivacy absent des ressources");
/TARGETED_DEVICE_FAMILY = 1;/.test(pbx) ? ok("iPhone uniquement") : notes.push("NOTE iPad inclus : captures iPad 13 pouces exigées");
existsSync(path.join(ios, "App.xcodeproj/xcshareddata/xcschemes/App.xcscheme")) ? ok("Schéma partagé App") : fail("Schéma partagé App absent");

// Info.plist
const info = read("apps/coworking/ios/App/App/Info.plist");
plistValue(info, "CFBundleDisplayName") === "Maison Beaux Lieux" ? ok("Nom affiché Maison Beaux Lieux") : fail("Nom affiché inattendu");
plistValue(info, "ITSAppUsesNonExemptEncryption") === "false" ? ok("Chiffrement exempté déclaré") : fail("ITSAppUsesNonExemptEncryption manquant");
/<string>armv7<\/string>/.test(info) ? fail("armv7 obsolète dans UIRequiredDeviceCapabilities") : ok("Architecture arm64");
const usage = [...info.matchAll(/<key>(NS\w+UsageDescription)<\/key>/g)].map(m => m[1]);
usage.length ? fail(`Permissions déclarées sans usage prévu : ${usage.join(", ")}`) : ok("Aucune permission sensible demandée (caméra, localisation, contacts, photos…)");
/<string>maisonbeauxlieux<\/string>/.test(info) ? ok("Schéma de retour maisonbeauxlieux://") : fail("Schéma maisonbeauxlieux:// absent");
/NSAllowsArbitraryLoads/.test(info) ? fail("ATS assoupli (NSAllowsArbitraryLoads)") : ok("App Transport Security par défaut (HTTPS seul)");

// Droits, confidentialité, icône
const ent = read("apps/coworking/ios/App/App/App.entitlements");
/applinks:app\.maisonbeauxlieux\.com/.test(ent) ? ok("Associated Domains applinks:app.maisonbeauxlieux.com") : fail("Associated Domains manquant");
const privacy = read("apps/coworking/ios/App/App/PrivacyInfo.xcprivacy");
/<key>NSPrivacyTracking<\/key>\s*<false\/>/.test(privacy) ? ok("Aucun suivi déclaré (NSPrivacyTracking=false)") : fail("NSPrivacyTracking doit être false");
const icon = readFileSync(path.join(ios, "App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png"));
const [w, h, colorType] = [icon.readUInt32BE(16), icon.readUInt32BE(20), icon[25]];
w === 1024 && h === 1024 && colorType === 2 ? ok("Icône 1024×1024 opaque (sans canal alpha)") : fail(`Icône invalide : ${w}×${h}, type ${colorType} (alpha interdit)`);
const cap = read("apps/coworking/capacitor.config.ts");
/appId: "com\.maisonbeauxlieux\.coworking"/.test(cap) ? ok("appId Capacitor identique") : fail("appId Capacitor différent");
/server:\s*{[^}]*url:/.test(cap) ? fail("server.url présent : l'app ne doit pas être une simple vue du site") : ok("Bundle embarqué (pas de server.url)");

// Bundle web embarqué : jamais de secret
const dist = path.join(root, "dist/coworking");
if (!existsSync(dist)) fail("dist/coworking absent : lancer VITE_API_ORIGIN=https://app.maisonbeauxlieux.com npm run coworking:build");
else {
  const secretPatterns = [/sk_(live|test)_[0-9a-zA-Z]{10,}/, /rk_(live|test)_[0-9a-zA-Z]{10,}/, /whsec_[0-9a-zA-Z]{10,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
    /STRIPE_SECRET_KEY|STRIPE_WEBHOOK_SECRET|DATABASE_URL|SESSION_SECRET|SMTP_PASS/];
  let files = 0, origin = false;
  const walk = (dir) => { for (const f of readdirSync(dir)) { const p = path.join(dir, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(js|html|json|css|webmanifest|map)$/.test(f)) {
    files++; const t = readFileSync(p, "utf8");
    for (const re of secretPatterns) if (re.test(t)) fail(`Secret possible dans ${path.relative(root, p)} (${re.source.slice(0, 24)}…)`);
    if (t.includes("https://app.maisonbeauxlieux.com")) origin = true; } } };
  walk(dist);
  ok(`${files} fichiers du bundle examinés : aucun secret`);
  origin ? ok("API HTTPS https://app.maisonbeauxlieux.com intégrée au bundle") : fail("Origine API absente : construire avec VITE_API_ORIGIN=https://app.maisonbeauxlieux.com");
}

console.log(notes.join("\n"));
if (problems.length) { console.error(`\n${problems.length} problème(s) :\n- ${problems.join("\n- ")}`); process.exit(1); }
console.log("\nContrôles iOS conformes.");
