// Activation des tarifs horaires HT (décision de la direction du 16/12/2026), par les mêmes fonctions que
// Administration › Équipe et accès › Décisions de la direction : taux de TVA (setVatRate) puis « Tarifs horaires HT » (updateSetting).
// Chaque changement est historisé (auteur = compte direction désigné, motif, valeurs avant / après). Aucun montant existant n'est modifié.
//   Simulation (défaut) : tsx script/activate-hourly-ht.ts
//   Activation          : HT_APPLY=1 HT_EDITOR=<id direction> tsx script/activate-hourly-ht.ts
//   Retour arrière      : HT_ROLLBACK=1 HT_EDITOR=<id direction> tsx script/activate-hourly-ht.ts   (désactive « Tarifs horaires HT » ; le taux reste enregistré, sans effet)
//   Production          : en plus HT_PRODUCTION=confirmé.
import { eq } from "drizzle-orm";

const apply = process.env.HT_APPLY === "1";
const rollback = process.env.HT_ROLLBACK === "1";
const production = process.env.NODE_ENV === "production" || /\/mbl_prod(\?|$)/.test(process.env.DATABASE_URL ?? "");
if (apply && rollback) throw new Error("Choisir l’activation ou le retour arrière, pas les deux.");
if ((apply || rollback) && production && process.env.HT_PRODUCTION !== "confirmé") throw new Error("Écriture en production refusée sans HT_PRODUCTION=confirmé.");

const REASON = "Décision de la direction : les tarifs horaires du catalogue sont exprimés hors taxes. Application d'une TVA de 20 % aux nouvelles locations horaires et encaissement du montant TTC.";
const ROLLBACK_REASON = "Retour arrière : les tarifs horaires du catalogue sont de nouveau des montants TTC (décision de la direction).";
const RATE_BP = 2000;

const { db } = await import("../server/db");
const S = await import("../shared/schema");
const { taxConfig, setVatRate } = await import("../server/tarif/tax");
const { updateSetting } = await import("../server/planning/actions");
const { settingKeys } = await import("../server/planning/permissions");
try {
  const before = await taxConfig();
  const lines = [`Avant : ${JSON.stringify(before)}`];
  if (apply || rollback) {
    const editor = Number(process.env.HT_EDITOR);
    const [user] = Number.isInteger(editor) ? await db.select({ id: S.users.id, role: S.users.role }).from(S.users).where(eq(S.users.id, editor)) : [];
    if (user?.role !== "admin") throw new Error("HT_EDITOR doit désigner un compte direction existant.");
    const actor = { id: user.id, mode: "admin" as const };
    if (apply) {
      const rate = await setVatRate(actor, RATE_BP, REASON);
      lines.push(`Taux de TVA 20 % : ${rate.changed ? "enregistré" : "déjà enregistré"}`);
      if (!before.hourlyHt) {
        await updateSetting(actor, settingKeys.hourlyPricesHt, true, REASON);
        lines.push("« Tarifs horaires HT » : activé");
      } else lines.push("« Tarifs horaires HT » : déjà actif");
    } else {
      if (before.hourlyBasis === "ht") { await updateSetting(actor, settingKeys.hourlyPricesHt, false, ROLLBACK_REASON); lines.push("« Tarifs horaires HT » : désactivé"); }
      else lines.push("« Tarifs horaires HT » : déjà désactivé");
    }
  } else lines.push(`Simulation : taux ${RATE_BP / 100} %, « Tarifs horaires HT » activé, motif « ${REASON} »`);
  const after = await taxConfig();
  lines.push(`Après : ${JSON.stringify(after)}`);
  console.log(`${apply ? "ACTIVATION" : rollback ? "RETOUR ARRIÈRE" : "SIMULATION (aucune écriture)"} · ${process.env.DATABASE_URL?.split("/").pop()?.split("?")[0]}\n${lines.join("\n")}`);
} finally {
  await db.$client.end();
}
