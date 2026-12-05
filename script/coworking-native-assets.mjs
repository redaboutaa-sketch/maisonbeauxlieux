// Icônes et écrans de lancement natifs générés depuis le logo officiel (aucun asset fictif). Remplace, à taille identique,
// les PNG d'icône et de lancement des projets Capacitor. Nécessite Playwright (rendu canvas) :
//   node script/coworking-native-assets.mjs
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "/opt/qa/node_modules/playwright/index.mjs");
const root = "apps/coworking";
const logo = "data:image/png;base64," + readFileSync(`${root}/public/coworking-assets/logo-maison-beauxlieux.png`).toString("base64");
const walk = dir => readdirSync(dir).flatMap(f => { const p = path.join(dir, f); return statSync(p).isDirectory() ? (/(node_modules|public|build)$/.test(p) ? [] : walk(p)) : [p]; });
const targets = [...walk(`${root}/android/app/src/main/res`), ...walk(`${root}/ios/App/App/Assets.xcassets`)].filter(f => /(ic_launcher(_round|_foreground)?|splash.*|AppIcon.*)\.png$/.test(path.basename(f)));
const size = f => { const b = readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
const b = await chromium.launch(); const page = await b.newPage();
for (const file of targets) {
  const [w, h] = size(file); const name = path.basename(file);
  const kind = name.startsWith("ic_launcher_foreground") ? "foreground" : name.startsWith("ic_launcher_round") ? "round" : name.startsWith("ic_launcher") || name.startsWith("AppIcon") ? "icon" : "splash";
  const data = await page.evaluate(async ({ logo, w, h, kind }) => {
    const img = new Image(); img.src = logo; await img.decode();
    const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); x.imageSmoothingQuality = "high";
    const mono = { x: 79, y: -9, w: 186, h: 186 };
    if (kind !== "foreground") { x.fillStyle = "#FBF3EE"; x.fillRect(0, 0, w, h); }
    if (kind === "round") { x.globalCompositeOperation = "destination-in"; x.beginPath(); x.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2); x.fill(); x.globalCompositeOperation = "source-over"; }
    if (kind === "splash") { const lw = Math.min(w, h) * 0.34, lh = lw * img.height / img.width; x.drawImage(img, (w - lw) / 2, (h - lh) / 2, lw, lh); }
    else { const s = Math.min(w, h) * (kind === "foreground" ? 0.5 : kind === "round" ? 0.66 : 0.78); x.drawImage(img, mono.x, mono.y, mono.w, mono.h, (w - s) / 2, (h - s) / 2, s, s); }
    return c.toDataURL("image/png");
  }, { logo, w, h, kind });
  writeFileSync(file, Buffer.from(data.split(",")[1], "base64"));
  console.log(`${kind.padEnd(10)} ${w}×${h} ${file}`);
}
await b.close();
