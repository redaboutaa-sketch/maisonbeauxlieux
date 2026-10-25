import { eq, sql } from "drizzle-orm";
import { db } from "./db";
import { siteContent, trainings } from "@shared/schema";

const updateId = "owner-training-prices-and-home-2026-10";
const prices = [
  { slug: "extensions-de-cils", price: "690.00", kitIncluded: false },
  { slug: "lissage-bresilien-botox-capillaire", price: "450.00", kitIncluded: false },
  { slug: "blanchiment-dentaire", price: "690.00", kitIncluded: true },
  { slug: "maderotherapie-visage-corps", price: "690.00", kitIncluded: true },
  { slug: "rehaussement-cils-browlift", price: "690.00", kitIncluded: true },
  { slug: "pack-signature-corps", price: "590.00", kitIncluded: true },
  { slug: "pose-gel-capsules", price: "750.00", kitIncluded: true },
  { slug: "maquillage-permanent", price: "690.00", kitIncluded: true },
  { slug: "drainage-lymphatique", price: "650.00", kitIncluded: true },
];

// Apply once to each database at startup, including production after publishing.
// Later CMS/administrator edits must not be reset on every restart.
export async function applyOwnerContentUpdate() {
  await db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${updateId}))`);
    const applied = await tx.execute(sql`SELECT id FROM app_content_updates WHERE id = ${updateId}`);
    if (applied.rows.length) return;
    for (const item of prices) {
      const updated = await tx.update(trainings).set({
        price: item.price,
        kitIncluded: item.kitIncluded,
        priceOptions: item.slug === "extensions-de-cils"
          ? [{ label: "Forfait 1", price: "690.00" }, { label: "Forfait 2", price: "850.00" }]
          : [],
      }).where(eq(trainings.slug, item.slug)).returning({ id: trainings.id });
      if (updated.length !== 1) throw new Error(`Formation absente : ${item.slug}. Mise à jour annulée.`);
    }
    for (const item of [
      { key: "hero_title", label: "Titre hero", value: "Centre de Formation" },
      { key: "hero_primary_cta", label: "Bouton principal — libellé", value: "Découvrez Nos Espaces" },
    ]) {
      await tx.insert(siteContent).values({ section: "accueil", ...item })
        .onConflictDoUpdate({
          target: [siteContent.section, siteContent.key],
          set: { value: item.value, updatedAt: new Date() },
        });
    }
    await tx.execute(sql`INSERT INTO app_content_updates (id) VALUES (${updateId})`);
    console.log("Owner update applied: training prices, complimentary kits and homepage");
  });
}
