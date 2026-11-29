// Règles proposées (29/11/2026) pour les six espaces : simulation par défaut, application explicite seulement.
//   Simulation : tsx script/apply-space-rules.ts
//   Application : SPACE_RULES_APPLY=1 SPACE_RULES_EDITOR=<id direction> tsx script/apply-space-rules.ts
// Cible : les espaces dont le nom commence par l'un des six noms (Équilibre, Essentiel, Éclat, Signature, Élégance, Prestige),
// ou leurs équivalents de démonstration « (fictif) ». Refus en production sauf SPACE_RULES_PRODUCTION=confirmé (jamais utilisé ici).
// Rien n'est annulé ni déplacé : le rapport d'incompatibilités (script/planning-rules-report.ts) liste les cas à traiter.
import { eq } from "drizzle-orm";
import { proposedSpaceRules } from "../shared/agenda";

const apply = process.env.SPACE_RULES_APPLY === "1";
if (apply && process.env.NODE_ENV === "production" && process.env.SPACE_RULES_PRODUCTION !== "confirmé") {
  throw new Error("Application en production refusée sans accord explicite (SPACE_RULES_PRODUCTION).");
}
const { db } = await import("../server/db");
const S = await import("../shared/schema");
const { savePolicy } = await import("../server/agenda/rooms");
const names = ["Équilibre", "Essentiel", "Éclat", "Signature", "Élégance", "Prestige"];
const normalize = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
try {
  const rooms = await db.select({ id: S.spaces.id, name: S.spaces.name, active: S.spaces.isActive }).from(S.spaces);
  const targets = names.map(name => ({ name, rooms: rooms.filter(r => new RegExp(`^(espace )?${normalize(name)}\\b`).test(normalize(r.name))) }));
  const editor = Number(process.env.SPACE_RULES_EDITOR);
  if (apply && !Number.isInteger(editor)) throw new Error("Indiquez SPACE_RULES_EDITOR (identifiant du compte direction qui valide).");
  for (const { name, rooms: found } of targets) {
    if (found.length !== 1) { console.log(`${name} : ${found.length} espace(s) correspondant(s) — ignoré, à vérifier.`); continue; }
    const [room] = found;
    const [current] = await db.select().from(S.agendaPolicies).where(eq(S.agendaPolicies.spaceId, room.id));
    const same = current && JSON.stringify({ ...current.data, reason: undefined }) === JSON.stringify({ ...proposedSpaceRules, reason: undefined });
    console.log(`${room.name} (#${room.id}) : ${current ? (same ? "règles déjà identiques" : "règles existantes remplacées") : "aucune règle"} → capacité ${proposedSpaceRules.capacity}, 15/15 min, délai 2 h, lun.–sam. 09:00–20:00, dimanche sur rendez-vous${apply && !same ? " — APPLIQUÉ" : apply ? "" : " (simulation)"}`);
    if (apply && !same) await savePolicy(room.id, { ...proposedSpaceRules, reason: "Proposition du 29/11/2026 : capacité 5 (utilisateur), marges 15/15, délai 2 h, durées 1 h + 30 min / 4 h / 8 h" }, editor);
  }
} finally {
  await db.$client.end();
}
