// Build de l'application coworking (distinct du site) : dist/coworking, puis version du service worker.
//   npm run coworking:build            (web, PWA)
//   VITE_API_ORIGIN=https://app.maisonbeauxlieux.com npm run coworking:build   (bundle natif Capacitor)
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { build } from "vite";

await build({ configFile: "apps/coworking/vite.config.ts" });
let version = process.env.COWORKING_BUILD_VERSION;
try { version ||= execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { /* hors dépôt (image) */ }
version = `${version || "local"}-${Date.now().toString(36)}`;
const sw = "dist/coworking/sw.js";
writeFileSync(sw, readFileSync(sw, "utf8").replace("__BUILD_VERSION__", version));
writeFileSync("dist/coworking/version.json", JSON.stringify({ version, builtAt: new Date().toISOString() }) + "\n");
console.log(`coworking : dist/coworking (${version})`);
