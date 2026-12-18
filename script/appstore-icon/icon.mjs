// Icône iOS 1024 × 1024 depuis le logo officiel : cercle + monogramme recadrés tels quels (texte exclu), fond blanc, cercle ≈ 80 % de la largeur.
//   node script/appstore-icon/icon.mjs <logo officiel .jpg> <sortie 1024.png> [rapport du cercle, défaut 0.80]
import { readFileSync } from "node:fs";
const { chromium } = await import("/opt/qa/node_modules/playwright/index.mjs");
const [src, out, ratio = "0.80"] = process.argv.slice(2);
const data = `data:image/jpeg;base64,${readFileSync(src).toString("base64")}`;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
await p.setContent(`<body style="margin:0;background:#fff"><canvas id="c" width="1024" height="1024" style="display:block"></canvas></body>`);
const info = await p.evaluate(async ({ data, ratio }) => {
  const img = new Image(); img.src = data; await img.decode();
  const w = img.naturalWidth, h = img.naturalHeight;
  const t = document.createElement("canvas"); t.width = w; t.height = h; const x = t.getContext("2d"); x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, w, h).data;
  const ink = (i, j) => { const k = (j * w + i) * 4; return d[k] + d[k + 1] + d[k + 2] < 3 * 225; };            // tout pixel non blanc (or + ombre)
  const gold = (i, j) => { const k = (j * w + i) * 4; return d[k] - d[k + 2] > 45 && d[k] > 120; };          // or uniquement (ombre grise exclue)
  // Zone du monogramme : lignes d'encre continues depuis le haut, arrêtées à la première bande blanche (avant « MAISON »).
  const rows = []; for (let j = 0; j < h; j++) { let n = 0; for (let i = 0; i < w; i++) if (ink(i, j)) n++; rows.push(n); }
  let top = rows.findIndex(n => n > 0), bottom = top; while (rows[bottom + 1] > 0) bottom++;
  const textTop = rows.slice(bottom + 1).findIndex(n => n > 0) + bottom + 1;                                  // début de « MAISON »
  let left = w, right = 0, gTop = h, gBottom = 0;
  for (let j = top; j <= bottom; j++) for (let i = 0; i < w; i++) if (gold(i, j)) { left = Math.min(left, i); right = Math.max(right, i); gTop = Math.min(gTop, j); gBottom = Math.max(gBottom, j); }
  const cx = (left + right) / 2, cy = (gTop + gBottom) / 2, dia = Math.max(right - left, gBottom - gTop) + 1;
  const cut = (bottom + textTop) / 2;                                                                            // coupure entre le cercle (et son ombre) et le texte
  const scale = 1024 * ratio / dia, side = 1024 / scale;
  const c = document.getElementById("c").getContext("2d");
  c.fillStyle = "#fff"; c.fillRect(0, 0, 1024, 1024);
  c.imageSmoothingQuality = "high";
  // Recadrage carré centré sur le cercle ; on masque tout ce qui est sous le cercle (texte) en ne copiant que [top, bottom].
  const sx = cx - side / 2, sy = cy - side / 2;
  c.save(); c.beginPath(); c.rect(0, 0, 1024, (cut - sy) * scale); c.clip();
  c.drawImage(img, sx, sy, side, side, 0, 0, 1024, 1024); c.restore();
  return { w, h, gold: { left, right, top: gTop, bottom: gBottom }, ink: { top, bottom }, textTop, cut, dia, circlePct: +(100 * dia * scale / 1024).toFixed(1), center: [+((cx - sx) * scale).toFixed(1), +((cy - sy) * scale).toFixed(1)] };
}, { data, ratio: Number(ratio) });
console.log(JSON.stringify(info));
await p.screenshot({ path: out, clip: { x: 0, y: 0, width: 1024, height: 1024 } });
await b.close();
