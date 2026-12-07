// Grille tarifaire : simulation, brouillon, activation coordonnée et retour arrière ciblé.
//   tsx script/tarif-grid.ts simuler   [--version V] [--json]
//   tsx script/tarif-grid.ts brouillon [--version V]
//   tsx script/tarif-grid.ts activer   --version V --effet AAAA-MM-JJ --confirmer V [--note "…"]
//   tsx script/tarif-grid.ts annuler   --version V --motif "…" --confirmer V
//   tsx script/tarif-grid.ts etat
// La base visée est celle de DATABASE_URL. « simuler » et « etat » n'écrivent rien.
import { GRID_2026_12 } from "../shared/tarif";

const [command = "simuler", ...rest] = process.argv.slice(2);
const flag = (name: string) => { const i = rest.indexOf(`--${name}`); return i >= 0 ? rest[i + 1] : undefined; };
const version = flag("version") ?? GRID_2026_12.version;
const { db } = await import("../server/db");
const { GRIDS, TarifError, activateGrid, currentTarif, planGrid, rollbackGrid, stageGrid } = await import("../server/tarif/grid");
const { tarifGrids } = await import("../shared/schema");

const euro = (v: string | null) => v == null ? "—" : `${Number(v).toLocaleString("fr-FR", { minimumFractionDigits: Number(v) % 1 ? 2 : 0 })} €`;
const confirm = () => { if (flag("confirmer") !== version) throw new TarifError(`Ajoutez --confirmer ${version} pour écrire dans la base visée.`); };

try {
  if (command === "simuler") {
    const grid = GRIDS[version];
    if (!grid) throw new TarifError(`Grille inconnue : ${version}.`);
    const plan = await planGrid(db, grid.data);
    if (rest.includes("--json")) { console.log(JSON.stringify(plan, null, 2)); process.exit(0); }
    console.log(`Simulation de la grille ${version} (aucune écriture)\n`);
    if (plan.missing.length) console.log(`ESPACES ABSENTS : ${plan.missing.join(", ")} — activation refusée.\n`);
    console.log("| Espace | Offre | Actuel | Nouveau | |\n|---|---|---|---|---|");
    for (const p of plan.prices) console.log(`| ${p.space} | ${p.offer} | ${euro(p.from)} | ${euro(p.to)} | ${p.changed ? "modifié" : "inchangé"} |`);
    console.log(`\n${plan.prices.length} prix de catalogue, ${plan.prices.filter(p => p.changed).length} modifiés.\n`);
    console.log("Règles par espace (capacité, délai, pas, marges et durée à l’heure conservés) :");
    for (const r of plan.rules) {
      console.log(`- ${r.slug}${r.missingRules ? " : RÈGLES ABSENTES — activation refusée" : ""}`);
      if (r.missingRules) continue;
      console.log(`  horaires : ${r.openings[0]}  →  ${r.openings[1]}`);
      console.log(`  marges aux bornes d’ouverture : ${r.edgeMargins[0] ? "oui" : "non"} → ${r.edgeMargins[1] ? "oui" : "non"} (marges entre clients conservées : ${r.kept?.before}/${r.kept?.after} min)`);
      console.log(`  offre horaire publiée : ${r.hourlyOffer[0] ? "oui" : "non"} → ${r.hourlyOffer[1] ? "oui" : "non"} · demi-journée ${Number(r.halfDay[0]) / 60} h → ${Number(r.halfDay[1]) / 60} h · journée ${Number(r.day[0]) / 60} h → ${Number(r.day[1]) / 60} h`);
    }
    console.log("\nContenus du site :");
    for (const c of plan.content) console.log(`- ${c.section}.${c.key} : « ${c.from ?? "(absent)"} » → « ${c.value} »${c.changed ? "" : " (inchangé)"}`);
    console.log("\nValidités des packs (proposées, NON appliquées) :");
    for (const p of plan.packs) console.log(`- ${p.name} ${p.hours} h : ${p.validityDays} jours (${p.validityStatus === "proposed" ? "proposée, à confirmer" : "confirmée"})`);
  } else if (command === "brouillon") {
    console.log(JSON.stringify(await stageGrid(version)));
  } else if (command === "activer") {
    confirm();
    const effet = flag("effet");
    if (!effet) throw new TarifError("Indiquez la date d’effet validée : --effet AAAA-MM-JJ (jamais déduite automatiquement).");
    console.log(JSON.stringify(await activateGrid(version, effet, flag("note"))));
    console.log(JSON.stringify(await currentTarif()));
  } else if (command === "annuler") {
    confirm();
    console.log(JSON.stringify(await rollbackGrid(version, flag("motif") ?? ""), null, 2));
    console.log(JSON.stringify(await currentTarif()));
  } else if (command === "etat") {
    const rows = await db.select({ version: tarifGrids.version, status: tarifGrids.status, effectiveFrom: tarifGrids.effectiveFrom, activatedAt: tarifGrids.activatedAt, archivedAt: tarifGrids.archivedAt, note: tarifGrids.note }).from(tarifGrids);
    console.log(JSON.stringify({ grilles: rows, servie: await currentTarif() }, null, 2));
  } else throw new TarifError(`Commande inconnue : ${command}.`);
  process.exit(0);
} catch (error) {
  console.error(error instanceof TarifError ? `Refusé : ${error.message}` : error);
  process.exit(1);
}
