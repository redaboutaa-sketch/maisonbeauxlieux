// Six espaces · règles validées et texte public de capacité. Simulation par défaut, application explicite, tout ou rien.
//   Simulation : tsx script/apply-space-rules.ts
//   Application : SPACE_RULES_APPLY=1 SPACE_RULES_EDITOR=<id direction> tsx script/apply-space-rules.ts
//   Production : en plus SPACE_RULES_PRODUCTION=confirmé (étape couverte par l'autorisation de déploiement uniquement).
// Correspondance explicite identifiant ↔ slug (SPACE_RULES_MAP, par défaut les six espaces réels de production) : au moindre
// écart (espace absent, slug différent, inactif), rien n'est écrit. Idempotent : un espace déjà conforme n'est pas réécrit.
// Aucune réservation n'est annulée, déplacée ni convertie : voir script/planning-rules-report.ts pour les incompatibilités.
import { eq, sql } from "drizzle-orm";
import { proposedSpaceRules, spaceCapacityText } from "../shared/agenda";

const REAL = "10=espace-equilibre,11=espace-essentiel,12=espace-eclat,13=espace-signature,14=espace-elegance,15=espace-prestige";
const capacityText = spaceCapacityText;
const reason = "Règles validées le 29/11/2026 : capacité 5 au total, préparation 15 min, nettoyage 15 min, délai 2 h, débuts par 15 min, 1 h puis 30 min, demi-journée 4 h, journée 8 h, lun.–sam. 09:00–20:00, dimanche sur rendez-vous";

const apply = process.env.SPACE_RULES_APPLY === "1";
const production = process.env.NODE_ENV === "production" || /\/mbl_prod(\?|$)/.test(process.env.DATABASE_URL ?? "");
if (apply && production && process.env.SPACE_RULES_PRODUCTION !== "confirmé") throw new Error("Application en production refusée sans SPACE_RULES_PRODUCTION=confirmé.");
const map = (process.env.SPACE_RULES_MAP ?? REAL).split(",").map(pair => { const [id, slug] = pair.split("="); return { id: Number(id), slug }; });
if (map.length !== 6 || map.some(m => !Number.isInteger(m.id) || !m.slug)) throw new Error("SPACE_RULES_MAP doit lister six paires id=slug.");

const { db } = await import("../server/db");
const S = await import("../shared/schema");
const target = { ...proposedSpaceRules, reason };
// Comparaison canonique (jsonb réordonne les clés) ; le motif n'entre pas dans la comparaison.
const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical)
  : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).filter(([k, v]) => k !== "reason" && v !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, canonical(v)])) : value;
const same = (a: unknown) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(target));
try {
  const outcome = await db.transaction(async tx => {
    const editor = Number(process.env.SPACE_RULES_EDITOR);
    if (apply) {
      const [user] = Number.isInteger(editor) ? await tx.select({ role: S.users.role }).from(S.users).where(eq(S.users.id, editor)) : [];
      if (user?.role !== "admin") throw new Error("SPACE_RULES_EDITOR doit désigner un compte direction existant.");
    }
    const lines: string[] = [];
    for (const { id, slug } of map) {
      const [room] = await tx.select().from(S.spaces).where(eq(S.spaces.id, id));
      if (!room || room.slug !== slug || !room.isActive) throw new Error(`Correspondance refusée pour #${id} (${slug}) : ${room ? `slug ${room.slug}, actif ${room.isActive}` : "absent"}. Rien n’a été écrit.`);
      const query = tx.select().from(S.agendaPolicies).where(eq(S.agendaPolicies.spaceId, id));
      const [current] = apply ? await query.for("update") : await query;
      const rulesOk = Boolean(current && same(current.data));
      const textOk = room.capacity === capacityText;
      lines.push(`#${id} ${room.name.split(" - ")[0]} : règles ${rulesOk ? "déjà conformes" : current ? "à remplacer" : "à créer"} ; capacité publique « ${room.capacity} »${textOk ? " (déjà alignée)" : ` → « ${capacityText} »`}`);
      if (!apply) continue;
      if (!rulesOk) {
        await tx.execute(sql`select pg_advisory_xact_lock(78319::integer, ${id}::integer)`);
        await tx.insert(S.agendaPolicies).values({ spaceId: id, data: target, editorId: editor })
          .onConflictDoUpdate({ target: S.agendaPolicies.spaceId, set: { data: target, editorId: editor, updatedAt: new Date() } });
        await tx.insert(S.agendaEvents).values({ spaceId: id, actorId: editor, field: "policy", reason, data: { previous: current?.data ?? null, current: target } });
      }
      if (!textOk) {
        await tx.update(S.spaces).set({ capacity: capacityText }).where(eq(S.spaces.id, id));
        await tx.insert(S.agendaEvents).values({ spaceId: id, actorId: editor, field: "space_capacity_text", from: room.capacity, to: capacityText, reason: "Capacité validée : 5 personnes au total" });
      }
    }
    return lines;
  });
  console.log(`${apply ? "APPLICATION" : "SIMULATION (aucune écriture)"} · ${process.env.DATABASE_URL?.split("/").pop()?.split("?")[0]}\n${outcome.join("\n")}`);
} finally {
  await db.$client.end();
}
