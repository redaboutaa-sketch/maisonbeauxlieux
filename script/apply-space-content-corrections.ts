// Correction des espaces (refonte du 16/12/2026) : slugs croisés, nom « Equilibre », descriptions d'Équilibre et de Prestige
// qui nommaient un autre espace. Simulation par défaut, application explicite, tout ou rien, idempotent, retour arrière tracé.
//   Simulation   : tsx script/apply-space-content-corrections.ts
//   Application  : SPACE_FIX2_APPLY=1 SPACE_FIX2_EDITOR=<id direction> tsx script/apply-space-content-corrections.ts
//   Retour       : SPACE_FIX2_ROLLBACK=1 SPACE_FIX2_EDITOR=<id direction> tsx script/apply-space-content-corrections.ts
//   Production   : en plus SPACE_FIX2_PRODUCTION=confirmé (après autorisation de la direction).
// Identifiants, tarifs, photos, surfaces, réservations et paiements ne sont jamais modifiés. Les anciens slugs redirigent (301)
// vers le même espace (shared/space-slugs.ts). Aucun texte n'est inventé : seul le nom de l'espace est corrigé dans les descriptions.
import { and, eq } from "drizzle-orm";
import { legacySpaceSlugs } from "../shared/space-slugs";

const apply = process.env.SPACE_FIX2_APPLY === "1";
const rollback = process.env.SPACE_FIX2_ROLLBACK === "1";
const production = /\/mbl_prod(\?|$)/.test(process.env.DATABASE_URL ?? "");
if (apply && rollback) throw new Error("Choisir l’application ou le retour arrière, pas les deux.");
if ((apply || rollback) && production && process.env.SPACE_FIX2_PRODUCTION !== "confirmé") throw new Error("Écriture en production refusée sans SPACE_FIX2_PRODUCTION=confirmé.");

const FIELD = "space_content_correction_20261216";
const reason = "Refonte du 16/12/2026 : slugs égaux aux noms des espaces (anciens slugs croisés, redirigés en 301 vers le même espace), accent d’Équilibre, descriptions d’Équilibre et de Prestige qui nommaient un autre espace";
const swapName = (from: string, to: string) => (d: string) => d.replace(new RegExp(`([Ll][’'])Espace ${from}`, "g"), `$1Espace ${to}`);
/** Cible par ancien slug : nom court attendu et surface (garde-fous), corrections. */
const targets: { slug: string; short: RegExp; surface: number; name?: (n: string) => string; description?: (d: string) => string }[] = [
  { slug: "espace-equilibre", short: /^Essentiel$/, surface: 13 },
  { slug: "espace-essentiel", short: /^[EÉ]quilibre$/, surface: 15, name: n => n.replace(/^Espace Equilibre\b/, "Espace Équilibre"), description: swapName("Essentiel", "Équilibre") },
  { slug: "espace-eclat", short: /^Éclat$/, surface: 11 },
  { slug: "espace-signature", short: /^Prestige$/, surface: 16, description: swapName("Signature", "Prestige") },
  { slug: "espace-elegance", short: /^Élégance$/, surface: 18 },
  { slug: "espace-prestige", short: /^Signature$/, surface: 23 },
];

const { db } = await import("../server/db");
const S = await import("../shared/schema");
try {
  const lines = await db.transaction(async tx => {
    const editor = Number(process.env.SPACE_FIX2_EDITOR);
    if (apply || rollback) {
      const [user] = Number.isInteger(editor) ? await tx.select({ role: S.users.role }).from(S.users).where(eq(S.users.id, editor)) : [];
      if (user?.role !== "admin") throw new Error("SPACE_FIX2_EDITOR doit désigner un compte direction existant.");
    }
    const out: string[] = [];
    for (const t of targets) {
      const next = legacySpaceSlugs[t.slug];
      const lock = <T extends { for: (m: "update") => unknown }>(q: T) => (apply || rollback ? q.for("update") : q) as unknown as T;
      const [old] = await lock(tx.select().from(S.spaces).where(eq(S.spaces.slug, t.slug)));
      const [now] = await lock(tx.select().from(S.spaces).where(eq(S.spaces.slug, next)));
      if (rollback) {
        if (!now) { out.push(`${next} : rien à annuler`); continue; }
        const [last] = (await tx.select().from(S.agendaEvents).where(and(eq(S.agendaEvents.spaceId, now.id), eq(S.agendaEvents.field, FIELD))).orderBy(S.agendaEvents.id)).slice(-1);
        if (last?.to !== "applied") { out.push(`${next} : aucune correction tracée, rien n’est modifié`); continue; }
        const prev = (last.data as { previous: { slug: string; name: string; description: string } }).previous;
        await tx.update(S.spaces).set(prev).where(eq(S.spaces.id, now.id));
        await tx.insert(S.agendaEvents).values({ spaceId: now.id, actorId: editor, field: FIELD, from: "applied", to: "rolled_back", reason: "Retour arrière", data: { restored: prev } });
        out.push(`#${now.id} ${next} → ${prev.slug} : retour arrière effectué`);
        continue;
      }
      if (now && !old) { out.push(`#${now.id} ${next} : déjà conforme`); continue; }
      if (!old || now) throw new Error(`État inattendu pour ${t.slug} / ${next}. Rien n’a été écrit.`);
      const short = old.name.split(" - ")[0].replace(/^Espace\s+/i, "");
      if (!t.short.test(short) || old.surface !== t.surface) throw new Error(`Valeurs inattendues pour ${t.slug} (« ${short} », ${old.surface} m²). Rien n’a été écrit.`);
      const desired = { slug: next, name: t.name ? t.name(old.name) : old.name, description: t.description ? t.description(old.description) : old.description };
      out.push(`#${old.id} « ${short} » : slug ${t.slug} → ${next} (301)` +
        (desired.name !== old.name ? ` ; nom « ${old.name.split(" - ")[0]} » → « ${desired.name.split(" - ")[0]} »` : "") +
        (desired.description !== old.description ? " ; description : nom de l’espace corrigé" : ""));
      if (!apply) continue;
      await tx.update(S.spaces).set(desired).where(eq(S.spaces.id, old.id));
      await tx.insert(S.agendaEvents).values({ spaceId: old.id, actorId: editor, field: FIELD, from: null, to: "applied", reason,
        data: { previous: { slug: old.slug, name: old.name, description: old.description }, current: desired } });
    }
    return out;
  });
  console.log(`${apply ? "APPLICATION" : rollback ? "RETOUR ARRIÈRE" : "SIMULATION (aucune écriture)"} · ${process.env.DATABASE_URL?.split("/").pop()?.split("?")[0]}\n${lines.join("\n")}`);
} finally {
  await db.$client.end();
}
