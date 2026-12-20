// Icônes et écran de lancement Android depuis les visuels officiels validés (aucun redessin) :
//  - icônes : l'icône iOS 1024 validée (monogramme MB et cercle du logo officiel, fond blanc, cercle 80 %) ;
//      ic_launcher (carré), ic_launcher_round (masque rond), ic_launcher_foreground (icône adaptative : cercle ≈ 58 % du
//      canevas 108 dp, dans la zone sûre de 66 dp ; fond @color/ic_launcher_background blanc) ;
//  - écran de lancement : logo officiel complet (coworking-assets/logo-officiel-maison-beaux-lieux.jpg) centré sur blanc.
// Remplace les PNG à taille identique.   node script/android-icons.mjs
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "/opt/qa/node_modules/playwright/index.mjs");
const root = "apps/coworking";
const icon = "data:image/png;base64," + readFileSync(`${root}/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png`).toString("base64");
const logo = "data:image/jpeg;base64," + readFileSync(`${root}/public/coworking-assets/logo-officiel-maison-beaux-lieux.jpg`).toString("base64");
const walk = dir => readdirSync(dir).flatMap(f => { const p = path.join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const targets = walk(`${root}/android/app/src/main/res`).filter(f => /^(ic_launcher(_round|_foreground)?|splash)\.png$/.test(path.basename(f)));
const size = f => { const b = readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
const b = await chromium.launch(); const page = await b.newPage();
for (const file of targets) {
  const [w, h] = size(file); const name = path.basename(file);
  const kind = name === "splash.png" ? "splash" : name.replace(/^ic_launcher_?/, "").replace(".png", "") || "icon";
  const data = await page.evaluate(async ({ icon, logo, w, h, kind }) => {
    const img = new Image(); img.src = kind === "splash" ? logo : icon; await img.decode();
    const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); x.imageSmoothingQuality = "high";
    x.fillStyle = "#fff"; x.fillRect(0, 0, w, h);
    if (kind === "splash") { const lw = Math.min(w, h) * 0.42, lh = lw * img.height / img.width; x.drawImage(img, (w - lw) / 2, (h - lh) / 2, lw, lh); }
    else if (kind === "foreground") { const s = w * 0.58 / 0.80; x.drawImage(img, (w - s) / 2, (h - s) / 2, s, s); }
    else { x.drawImage(img, 0, 0, w, h); if (kind === "round") { x.globalCompositeOperation = "destination-in"; x.beginPath(); x.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2); x.fill(); } }
    return c.toDataURL("image/png");
  }, { icon, logo, w, h, kind });
  writeFileSync(file, Buffer.from(data.split(",")[1], "base64"));
  console.log(`${kind.padEnd(10)} ${w}×${h} ${path.relative(root, file)}`);
}
await b.close();
