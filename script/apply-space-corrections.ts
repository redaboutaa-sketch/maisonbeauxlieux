// Corrections du 15/12/2026 : activités de l'espace Signature, tarif « par poste » de l'espace Élégance.
// Simulation par défaut, application explicite, tout ou rien, idempotent, retour arrière tracé.
//   Simulation   : tsx script/apply-space-corrections.ts
//   Application  : SPACE_FIX_APPLY=1 SPACE_FIX_EDITOR=<id direction> tsx script/apply-space-corrections.ts
//   Retour       : SPACE_FIX_ROLLBACK=1 SPACE_FIX_EDITOR=<id direction> tsx script/apply-space-corrections.ts
//   Production   : en plus SPACE_FIX_PRODUCTION=confirmé (étape couverte par l'autorisation de déploiement uniquement).
// Garde-fous : chaque espace est reconnu par son slug ET ses valeurs actuelles (nom, surface, tarif horaire) ; au moindre écart,
// rien n'est écrit. Prix, photos, réservations, demandes et paiements ne sont jamais modifiés. Les activités Madérothérapie et
// Extensions de cils restent associées aux autres espaces et aux formations.
import { and, eq } from "drizzle-orm";

const apply = process.env.SPACE_FIX_APPLY === "1";
const rollback = process.env.SPACE_FIX_ROLLBACK === "1";
const production = process.env.NODE_ENV === "production" || /\/mbl_prod(\?|$)/.test(process.env.DATABASE_URL ?? "");
if ((apply || rollback) && production && process.env.SPACE_FIX_PRODUCTION !== "confirmé") throw new Error("Écriture en production refusée sans SPACE_FIX_PRODUCTION=confirmé.");
if (apply && rollback) throw new Error("Choisir l’application ou le retour arrière, pas les deux.");

const FIELD = "space_correction_20261215";
const reason = "Corrections du 15/12/2026 : Signature (23 m²) dédiée à la coiffure et aux soins capillaires ; Élégance (18 m²) tarif horaire par poste individuel d’onglerie, nombre de postes à confirmer";
/** Cibles : identifiées par slug (les slugs historiques sont croisés avec les noms : Signature = espace-prestige). */
const targets = [
  {
    slug: "espace-prestige", expect: { short: "Signature", surface: 23, hourly: "20.00" },
    set: {
      name: "Espace Signature - Pour les professionnel(les) de la coiffure et des soins capillaires",
      usageTypes: ["Coiffure", "Soins capillaires"],
      // Le texte public nommait encore l'espace « Prestige » : seul le nom est corrigé, le reste du texte est conservé.
      description: (d: string) => d.replaceAll("L'Espace Prestige", "L'Espace Signature").replaceAll("l'Espace Prestige", "l'Espace Signature"),
    },
    seats: undefined,
  },
  {
    slug: "espace-elegance", expect: { short: "Elégance|Élégance", surface: 18, hourly: "18.00" },
    set: { name: "Espace Élégance - Pour les professionnel(les) de l'onglerie", usageTypes: ["Onglerie"], description: (d: string) => d },
    // Tarif par poste ; nombre réel de postes inconnu (jamais déduit d'une photographie) ; réservation par poste fermée.
    seats: { unit: "poste" as const, count: null, open: false },
  },
];

const { db } = await import("../server/db");
const S = await import("../shared/schema");
try {
  const lines = await db.transaction(async tx => {
    const editor = Number(process.env.SPACE_FIX_EDITOR);
    if (apply || rollback) {
      const [user] = Number.isInteger(editor) ? await tx.select({ role: S.users.role }).from(S.users).where(eq(S.users.id, editor)) : [];
      if (user?.role !== "admin") throw new Error("SPACE_FIX_EDITOR doit désigner un compte direction existant.");
    }
    const out: string[] = [];
    for (const t of targets) {
      // Simulation : lecture seule (compatible avec une transaction en lecture seule) ; écriture : lignes verrouillées.
      const roomQuery = tx.select().from(S.spaces).where(eq(S.spaces.slug, t.slug));
      const [room] = apply || rollback ? await roomQuery.for("update") : await roomQuery;
      if (!room) throw new Error(`Espace ${t.slug} absent. Rien n’a été écrit.`);
      const policyQuery = tx.select().from(S.agendaPolicies).where(eq(S.agendaPolicies.spaceId, room.id));
      const [policy] = apply || rollback ? await policyQuery.for("update") : await policyQuery;
      const [last] = await tx.select().from(S.agendaEvents).where(and(eq(S.agendaEvents.spaceId, room.id), eq(S.agendaEvents.field, FIELD)))
        .orderBy(S.agendaEvents.id).limit(1000).then(rows => rows.slice(-1));
      const applied = last?.to === "applied";

      if (rollback) {
        if (!applied) { out.push(`#${room.id} ${t.slug} : aucune correction à annuler`); continue; }
        const prev = (last.data as { previous: { name: string; usageTypes: string[]; description: string; seats: unknown } }).previous;
        await tx.update(S.spaces).set({ name: prev.name, usageTypes: prev.usageTypes, description: prev.description }).where(eq(S.spaces.id, room.id));
        if (policy && t.seats) {
          const { seats: _s, ...rest } = policy.data as Record<string, unknown>;
          const data = { ...rest, ...(prev.seats ? { seats: prev.seats } : {}), reason: "Retour arrière des corrections du 15/12/2026" } as typeof policy.data;
          await tx.update(S.agendaPolicies).set({ data, editorId: editor, updatedAt: new Date() }).where(eq(S.agendaPolicies.spaceId, room.id));
          await tx.insert(S.agendaEvents).values({ spaceId: room.id, actorId: editor, field: "policy", reason: data.reason, data: { previous: policy.data, current: data } });
        }
        await tx.insert(S.agendaEvents).values({ spaceId: room.id, actorId: editor, field: FIELD, from: "applied", to: "rolled_back", reason: "Retour arrière", data: { restored: prev } });
        out.push(`#${room.id} ${t.slug} : retour arrière effectué`);
        continue;
      }

      const short = room.name.split(" - ")[0].replace(/^Espace\s+/i, "");
      const desired = { name: t.set.name, usageTypes: t.set.usageTypes, description: t.set.description(room.description) };
      // Postes déjà renseignés par l'équipe (nombre réel, ouverture) : jamais écrasés par ce script.
      const seatsOk = !t.seats || (policy?.data as { seats?: unknown } | undefined)?.seats != null;
      const done = room.name === desired.name && JSON.stringify(room.usageTypes) === JSON.stringify(desired.usageTypes) && room.description === desired.description && seatsOk;
      if (done) { out.push(`#${room.id} ${t.slug} : déjà conforme`); continue; }
      if (!new RegExp(`^(${t.expect.short})$`).test(short) || room.surface !== t.expect.surface || room.hourlyPrice !== t.expect.hourly || !room.isActive) {
        throw new Error(`Valeurs inattendues pour ${t.slug} (« ${short} », ${room.surface} m², ${room.hourlyPrice} €/h, actif ${room.isActive}). Rien n’a été écrit.`);
      }
      if (t.seats && !policy) throw new Error(`Règles absentes pour ${t.slug}. Rien n’a été écrit.`);
      out.push(`#${room.id} ${t.slug} (« ${short} ») :`,
        `  nom : « ${room.name} » → « ${desired.name} »`,
        `  activités : ${room.usageTypes.join(", ")} → ${desired.usageTypes.join(", ")}`,
        `  description : ${room.description === desired.description ? "inchangée" : "nom de l’espace corrigé (« Prestige » → « Signature »)"}`,
        ...(t.seats ? [`  règles : tarif par poste, nombre de postes à confirmer, réservation par poste fermée${seatsOk ? " (déjà)" : ""}`] : []),
        `  inchangés : surface ${room.surface} m², tarifs, photos, réservations, paiements`);
      if (!apply) continue;
      await tx.update(S.spaces).set(desired).where(eq(S.spaces.id, room.id));
      if (t.seats && policy && !seatsOk) {
        const data = { ...policy.data, seats: t.seats, reason };
        await tx.update(S.agendaPolicies).set({ data, editorId: editor, updatedAt: new Date() }).where(eq(S.agendaPolicies.spaceId, room.id));
        await tx.insert(S.agendaEvents).values({ spaceId: room.id, actorId: editor, field: "policy", reason, data: { previous: policy.data, current: data } });
      }
      await tx.insert(S.agendaEvents).values({ spaceId: room.id, actorId: editor, field: FIELD, from: null, to: "applied", reason,
        data: { previous: { name: room.name, usageTypes: room.usageTypes, description: room.description, seats: (policy?.data as { seats?: unknown } | undefined)?.seats ?? null }, current: desired } });
    }
    return out;
  });
  console.log(`${apply ? "APPLICATION" : rollback ? "RETOUR ARRIÈRE" : "SIMULATION (aucune écriture)"} · ${process.env.DATABASE_URL?.split("/").pop()?.split("?")[0]}\n${lines.join("\n")}`);
} finally {
  await db.$client.end();
}
