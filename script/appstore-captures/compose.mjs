// Mise en page App Store (CAPTURE_SIZE=1206x2622 par défaut, ou 1320x2868) : légende de la marque + capture brute affichée ENTIÈRE, réduite proportionnellement (aucun recadrage, aucune retouche).
//   node script/appstore-captures/compose.mjs <dossier brutes> <dossier sortie> <dossier coworking-assets>
import { writeFileSync, mkdirSync } from "node:fs";
const { chromium } = await import("/opt/qa/node_modules/playwright/index.mjs");
const [raw, out, assets] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const slides = [
  ["1-accueil", "Votre espace beauté,<br>en quelques instants", "Cabines et salles à Vendeville, près de Lille"],
  ["2-nos-espaces", "Des espaces pensés<br>pour les professionnels", "Photos, surfaces, équipements et tarifs"],
  ["3-calendrier", "Les disponibilités<br>au quart d’heure", "Demi-journée, journée ou à l’heure"],
  ["4-reservation", "Demandez votre créneau,<br>l’équipe le confirme", "Récapitulatif clair avant l’envoi"],
  ["5-paiement", "Réglez en ligne,<br>en toute sécurité", "Paiement par carte via Stripe, après confirmation"],
  ["6-espace-personnel", "Votre espace<br>personnel", "Réservations, packs d’heures et profil"],
];
const [PW, PH] = (process.env.CAPTURE_SIZE ?? "1206x2622").split("x").map(Number);
// Mise en page dessinée sur une base de 402 points de large, agrandie uniformément (zoom) pour les grands formats.
const VW = PW / 3, VH = PH / 3, k = VW / 402, W = 402, H = VH / k;
const phoneW = 300, phoneH = phoneW * PH / PW; // même rapport que la capture brute : aucune déformation
const html = (name, title, sub) => `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: "Playfair Display"; font-weight: 600; src: url("file://${assets}/fonts/playfair-display-latin-600-normal.woff2"); }
@font-face { font-family: "Plus Jakarta Sans"; font-weight: 500; src: url("file://${assets}/fonts/plus-jakarta-sans-latin-500-normal.woff2"); }
html { margin: 0; width: ${VW}px; height: ${VH}px; overflow: hidden; }
body { margin: 0; width: ${W}px; height: ${H}px; overflow: hidden; zoom: ${k}; }
body { background: radial-gradient(120% 70% at 50% 0%, #FFFCF8 0%, #FBF3EE 55%, #F2E3D9 100%); font-family: "Plus Jakarta Sans", sans-serif; color: #613D2D; text-align: center; position: relative; }
.logo { position: absolute; top: 34px; left: 50%; transform: translateX(-50%); height: 50px; }
h1 { position: absolute; top: 96px; left: 0; right: 0; margin: 0; font: 600 27px/1.18 "Playfair Display", serif; letter-spacing: -.2px; color: #4A2E22; }
p { position: absolute; top: 166px; left: 0; right: 0; margin: 0; font: 500 13.5px/1.3 "Plus Jakarta Sans", sans-serif; color: #885A43; letter-spacing: .1px; }
.rule { position: absolute; top: 156px; left: 50%; width: 36px; height: 1.5px; margin-left: -18px; background: #C9A27A; display: none; }
.phone { position: absolute; left: ${(W - phoneW) / 2 - 7}px; top: ${H - phoneH - 14 - 7}px; width: ${phoneW}px; height: ${phoneH}px; padding: 7px; border-radius: 44px;
  background: #2A1C16; box-shadow: 0 24px 50px rgba(74, 46, 34, .28), 0 0 0 1px #8C6A55 inset; }
.phone img { display: block; width: ${phoneW}px; height: ${phoneH}px; border-radius: 37px; }
.island { position: absolute; top: ${7 + 9}px; left: 50%; width: 92px; height: 26px; margin-left: -46px; border-radius: 14px; background: #000; }
</style></head><body>
<img class="logo" src="file://${assets}/logo-maison-beauxlieux.png" alt="">
<h1>${title}</h1><p>${sub}</p>
<div class="phone"><img src="file://${raw}/${name}.png" alt=""><div class="island"></div></div>
</body></html>`;
const b = await chromium.launch();
const pg = await b.newPage({ viewport: { width: VW, height: VH }, deviceScaleFactor: 3 });
for (const [name, title, sub] of slides) {
  const file = `${out}/${name}.html`;
  writeFileSync(file, html(name, title, sub));
  await pg.goto(`file://${file}`);
  await pg.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map(i => i.decode())); });
  await pg.screenshot({ path: `${out}/${name}.png` });
  console.log(name);
}
await b.close();
