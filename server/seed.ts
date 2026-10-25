import { db } from "./db";
import { sql } from "drizzle-orm";
import { users, spaces, trainings, trainingSessions, bookings, siteContent } from "@shared/schema";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { applyOwnerContentUpdate } from "./owner-content-update";

async function runMigrations() {
  await db.execute(sql`
    ALTER TABLE trainings
      ADD COLUMN IF NOT EXISTS price_options JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS kit_included BOOLEAN NOT NULL DEFAULT false
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS app_content_updates (
      id TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await db.execute(sql`
    ALTER TABLE spaces
      ADD COLUMN IF NOT EXISTS price_10h DECIMAL(10,2),
      ADD COLUMN IF NOT EXISTS price_30h DECIMAL(10,2),
      ADD COLUMN IF NOT EXISTS price_60h DECIMAL(10,2),
      ADD COLUMN IF NOT EXISTS price_90h DECIMAL(10,2)
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS site_content (
      id SERIAL PRIMARY KEY,
      section TEXT NOT NULL,
      key TEXT NOT NULL,
      value TEXT NOT NULL DEFAULT '',
      label TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS site_content_section_key ON site_content(section, key)
  `);
}

async function seedSiteContent() {
  const existing = await db.select().from(siteContent);
  if (existing.length > 0) return;
  await db.insert(siteContent).values([
    { section: "accueil", key: "hero_title",        label: "Titre hero",          value: "Centre de Formation" },
    { section: "accueil", key: "hero_primary_cta", label: "Bouton principal — libellé", value: "Découvrez Nos Espaces" },
    { section: "accueil", key: "hero_subtitle",     label: "Sous-titre hero",     value: "Beauté & Bien-être" },
    { section: "accueil", key: "welcome_heading",   label: "Titre qui sommes-nous", value: "Qui sommes nous ?" },
    { section: "accueil", key: "welcome_para1",     label: "Paragraphe accueil 1", value: "Bienvenue chez Maison Beauxlieux, votre havre de paix dédié à la beauté et au bien-être, situé au 21 Bis Rue de Faches à Vendeville, près de Lille." },
    { section: "accueil", key: "welcome_para2",     label: "Paragraphe accueil 2", value: "Découvrez nos espaces professionnels, conçus pour inspirer tranquillité et créativité. Nos cabines et salles répondent parfaitement aux exigences des professionnelles de la beauté et du bien-être." },
    { section: "accueil", key: "welcome_para3",     label: "Paragraphe accueil 3", value: "Optez pour une location flexible à la demi-journée, à la journée ou en forfait d'heures. Chez Maison Beauxlieux, chaque détail est soigneusement étudié pour enrichir votre expérience professionnelle." },
    { section: "accueil", key: "welcome_para4",     label: "Paragraphe accueil 4", value: "Rejoignez la communauté Maison Beauxlieux et redéfinissez votre pratique professionnelle dans un espace où chaque détail est pensé pour votre succès." },
    { section: "accueil", key: "cabin_title",       label: "Titre section cabine", value: "Un espace qui vous ressemble" },
    { section: "accueil", key: "cabin_desc",        label: "Desc section cabine",  value: "Maison Beauxlieux a été créé par des professionnelles de la beauté et du bien-être qui connaissent vos besoins." },
    { section: "accueil", key: "formation_title",   label: "Titre section formation", value: "Un lieu pensé pour vous" },
    { section: "accueil", key: "f1_title", label: "Point fort 1 — titre", value: "Locations flexibles" },
    { section: "accueil", key: "f1_desc",  label: "Point fort 1 — desc",  value: "À l'heure, la demi-journée ou la journée" },
    { section: "accueil", key: "f2_title", label: "Point fort 2 — titre", value: "Cabines équipées" },
    { section: "accueil", key: "f2_desc",  label: "Point fort 2 — desc",  value: "Tout le matériel professionnel est déjà sur place" },
    { section: "accueil", key: "f3_title", label: "Point fort 3 — titre", value: "Sans engagement" },
    { section: "accueil", key: "f3_desc",  label: "Point fort 3 — desc",  value: "Aucune contrainte de bail, totale liberté" },
    { section: "accueil", key: "f4_title", label: "Point fort 4 — titre", value: "Espaces adaptés" },
    { section: "accueil", key: "f4_desc",  label: "Point fort 4 — desc",  value: "Conçus spécialement pour les métiers de la beauté" },
    { section: "accueil", key: "f5_title", label: "Point fort 5 — titre", value: "Accueil cosy" },
    { section: "accueil", key: "f5_desc",  label: "Point fort 5 — desc",  value: "Des espaces d'accueil chaleureux pour vos clientes" },
    { section: "accueil", key: "f6_title", label: "Point fort 6 — titre", value: "Tarifs abordables" },
    { section: "accueil", key: "f6_desc",  label: "Point fort 6 — desc",  value: "Des prix transparents et compétitifs" },
    { section: "accueil", key: "founder_para1", label: "À propos — paragraphe 1", value: "Maison Beaux Lieux s'adresse à tous.tes les professionnel.les qui souhaitent exercer leur activité sereinement, en bénéficiant d'un cadre de qualité, d'outils adaptés et du soutien d'une communauté bienveillante." },
    { section: "accueil", key: "founder_para2", label: "À propos — paragraphe 2", value: "Que vous soyez esthéticien.ne, formateur.trice ou praticien.ne du bien-être, vous trouverez ici un espace pensé pour vous — alliant formation professionnelle, location de cabines et co-working dédié aux métiers de la beauté." },
    { section: "accueil", key: "founder_para3", label: "À propos — paragraphe 3", value: "Parce qu'exercer seul.e ne devrait pas signifier avancer seul.e, Maison Beaux Lieux a été conçue comme un lieu de vie professionnelle : un endroit où chacun peut développer son activité à son rythme, sans les contraintes d'un bail commercial classique, dans un espace pensé avec soin pour les métiers de la beauté." },
    { section: "accueil", key: "cta_title", label: "CTA — titre",    value: "Contactez-nous" },
    { section: "accueil", key: "cta_desc",  label: "CTA — sous-titre", value: "Vous souhaitez plus d'informations sur nos offres de locations ou programmer une visite des lieux ?" },
    { section: "contact",  key: "address",        label: "Adresse",         value: "21 Bis Rue de Faches, 59175 Vendeville" },
    { section: "contact",  key: "phone",           label: "Téléphone",       value: "03.20.16.09.15" },
    { section: "contact",  key: "email",           label: "E-mail",          value: "maison.beauxlieux@gmail.com" },
    { section: "contact",  key: "certificate_note", label: "Titulaire du certificat", value: "Titulaire du certificat : TECH FORMATION NORD — actions de formation." },
    { section: "contact",  key: "hours_weekday",   label: "Horaires semaine", value: "Lun - Sam : 9h - 20h" },
    { section: "contact",  key: "hours_weekend",   label: "Horaires weekend", value: "Dim : sur RDV" },
    { section: "contact",  key: "location_note",   label: "Note d'accès",    value: "Facilement accessible depuis toute la métropole lilloise." },
    { section: "images",   key: "hero-main",           label: "Hero principal",      value: "" },
    { section: "images",   key: "hero-spaces",          label: "Hero Nos Espaces",    value: "" },
    { section: "images",   key: "hero-formations",      label: "Hero Formations",     value: "" },
    { section: "images",   key: "section-cabin",        label: "Section cabine",      value: "" },
    { section: "images",   key: "section-formation",    label: "Section formation",   value: "" },
    { section: "images",   key: "section-beauty",       label: "Section produits beauté", value: "" },
    { section: "images",   key: "section-accueil",      label: "Section CTA contact", value: "" },
    { section: "images",   key: "section-studio",       label: "Section studio",      value: "" },
    // Tarifs hardcodés
    { section: "tarifs", key: "f0_label", label: "Tarif formation 1 — libellé", value: "½ journée" },
    { section: "tarifs", key: "f0_price", label: "Tarif formation 1 — prix (€)", value: "90" },
    { section: "tarifs", key: "f0_unit",  label: "Tarif formation 1 — unité",   value: "" },
    { section: "tarifs", key: "f1_label", label: "Tarif formation 2 — libellé", value: "Journée" },
    { section: "tarifs", key: "f1_price", label: "Tarif formation 2 — prix (€)", value: "180" },
    { section: "tarifs", key: "f1_unit",  label: "Tarif formation 2 — unité",   value: "/ jour" },
    { section: "tarifs", key: "f2_label", label: "Tarif formation 3 — libellé", value: "2 jours" },
    { section: "tarifs", key: "f2_price", label: "Tarif formation 3 — prix (€)", value: "170" },
    { section: "tarifs", key: "f2_unit",  label: "Tarif formation 3 — unité",   value: "/ jour" },
    { section: "tarifs", key: "f3_label", label: "Tarif formation 4 — libellé", value: "5 jours" },
    { section: "tarifs", key: "f3_price", label: "Tarif formation 4 — prix (€)", value: "130" },
    { section: "tarifs", key: "f3_unit",  label: "Tarif formation 4 — unité",   value: "/ jour" },
    { section: "tarifs", key: "f4_label", label: "Tarif formation 5 — libellé", value: "7 jours" },
    { section: "tarifs", key: "f4_price", label: "Tarif formation 5 — prix (€)", value: "120" },
    { section: "tarifs", key: "f4_unit",  label: "Tarif formation 5 — unité",   value: "/ jour" },
    { section: "tarifs", key: "included_0", label: "Service inclus 1", value: "Connexion WiFi haut débit" },
    { section: "tarifs", key: "included_1", label: "Service inclus 2", value: "Accès à la kitchenette partagée" },
    { section: "tarifs", key: "included_2", label: "Service inclus 3", value: "Environnement propre et entretenu" },
    { section: "tarifs", key: "opt0_label", label: "Option 1 — libellé", value: "Location de serviettes (lot de 3)" },
    { section: "tarifs", key: "opt0_price", label: "Option 1 — prix",    value: "3€ / jour" },
    { section: "tarifs", key: "opt1_label", label: "Option 2 — libellé", value: "Location de casier sécurisé" },
    { section: "tarifs", key: "opt1_price", label: "Option 2 — prix",    value: "2€ / jour" },
  ]);
  console.log("Patch applied: contenu site initialisé");
}

async function seedTarifsSection() {
  const existing = await db.select().from(siteContent);
  if (existing.some(e => e.section === "tarifs")) return;
  await db.insert(siteContent).values([
    { section: "tarifs", key: "f0_label", label: "Tarif formation 1 — libellé", value: "½ journée" },
    { section: "tarifs", key: "f0_price", label: "Tarif formation 1 — prix (€)", value: "90" },
    { section: "tarifs", key: "f0_unit",  label: "Tarif formation 1 — unité",   value: "" },
    { section: "tarifs", key: "f1_label", label: "Tarif formation 2 — libellé", value: "Journée" },
    { section: "tarifs", key: "f1_price", label: "Tarif formation 2 — prix (€)", value: "180" },
    { section: "tarifs", key: "f1_unit",  label: "Tarif formation 2 — unité",   value: "/ jour" },
    { section: "tarifs", key: "f2_label", label: "Tarif formation 3 — libellé", value: "2 jours" },
    { section: "tarifs", key: "f2_price", label: "Tarif formation 3 — prix (€)", value: "170" },
    { section: "tarifs", key: "f2_unit",  label: "Tarif formation 3 — unité",   value: "/ jour" },
    { section: "tarifs", key: "f3_label", label: "Tarif formation 4 — libellé", value: "5 jours" },
    { section: "tarifs", key: "f3_price", label: "Tarif formation 4 — prix (€)", value: "130" },
    { section: "tarifs", key: "f3_unit",  label: "Tarif formation 4 — unité",   value: "/ jour" },
    { section: "tarifs", key: "f4_label", label: "Tarif formation 5 — libellé", value: "7 jours" },
    { section: "tarifs", key: "f4_price", label: "Tarif formation 5 — prix (€)", value: "120" },
    { section: "tarifs", key: "f4_unit",  label: "Tarif formation 5 — unité",   value: "/ jour" },
    { section: "tarifs", key: "included_0", label: "Service inclus 1", value: "Connexion WiFi haut débit" },
    { section: "tarifs", key: "included_1", label: "Service inclus 2", value: "Accès à la kitchenette partagée" },
    { section: "tarifs", key: "included_2", label: "Service inclus 3", value: "Environnement propre et entretenu" },
    { section: "tarifs", key: "opt0_label", label: "Option 1 — libellé", value: "Location de serviettes (lot de 3)" },
    { section: "tarifs", key: "opt0_price", label: "Option 1 — prix",    value: "3€ / jour" },
    { section: "tarifs", key: "opt1_label", label: "Option 2 — libellé", value: "Location de casier sécurisé" },
    { section: "tarifs", key: "opt1_price", label: "Option 2 — prix",    value: "2€ / jour" },
  ]);
  console.log("Patch applied: section tarifs ajoutée");
}

export async function seed() {
  await runMigrations();
  const existingSpaces = await db.select().from(spaces);
  const existingTrainings = await db.select().from(trainings);

  const needsReseed = existingSpaces.length !== 6 || existingTrainings.length !== 11;

  if (!needsReseed) {
    // Patchs ciblés : corrections sans reseed complet

    // 1. Renommer "Cabine X" → "Espace X", corriger slugs et mettre à jour les tarifs par espace
    const spacePatches = [
      { oldSlug: "cabine-equilibre",   newSlug: "espace-equilibre",   name: "Espace Équilibre",  halfDay: "35.00", day: "55.00",  p10: "170.00", p30: "430.00",  p60: "720.00",  p90: "990.00" },
      { oldSlug: "cabine-essentielle", newSlug: "espace-essentiel", name: "Espace Essentiel", halfDay: "35.00", day: "55.00",  p10: "170.00", p30: "430.00",  p60: "720.00",  p90: "990.00" },
      { oldSlug: "cabine-eclat",       newSlug: "espace-eclat",       name: "Espace Éclat",      halfDay: "40.00", day: "65.00",  p10: "190.00", p30: "510.00",  p60: "870.00",  p90: "1200.00" },
      { oldSlug: "cabine-signature",   newSlug: "espace-signature",   name: "Espace Signature",  halfDay: "50.00", day: "85.00",  p10: "240.00", p30: "660.00",  p60: "1140.00", p90: "1590.00" },
      { oldSlug: "cabine-elegance",    newSlug: "espace-elegance",    name: "Espace Élégance",   halfDay: "55.00", day: "95.00",  p10: "260.00", p30: "720.00",  p60: "1260.00", p90: "1740.00" },
      { oldSlug: "cabine-prestige",    newSlug: "espace-prestige",    name: "Espace Prestige",   halfDay: "65.00", day: "110.00", p10: "300.00", p30: "840.00",  p60: "1500.00", p90: "2100.00" },
    ];
    for (const p of spacePatches) {
      await db.update(spaces).set({ name: p.name, slug: p.newSlug, halfDayPrice: p.halfDay, dayPrice: p.day, price10h: p.p10, price30h: p.p30, price60h: p.p60, price90h: p.p90 }).where(eq(spaces.slug, p.oldSlug));
    }

    // 1c. Corriger "espace-essentielle" → "espace-essentiel" si déjà renommé
    await db.update(spaces)
      .set({ name: "Espace Essentiel", slug: "espace-essentiel" })
      .where(eq(spaces.slug, "espace-essentielle"));

    // 1b. Mettre à jour les tarifs pour les espaces déjà renommés (si déjà "espace-*")
    const pricePatches = [
      { slug: "espace-equilibre",   halfDay: "35.00", day: "55.00",  p10: "170.00", p30: "430.00",  p60: "720.00",  p90: "990.00" },
      { slug: "espace-essentiel",  halfDay: "35.00", day: "55.00",  p10: "170.00", p30: "430.00",  p60: "720.00",  p90: "990.00" },
      { slug: "espace-eclat",       halfDay: "40.00", day: "65.00",  p10: "190.00", p30: "510.00",  p60: "870.00",  p90: "1200.00" },
      { slug: "espace-signature",   halfDay: "50.00", day: "85.00",  p10: "240.00", p30: "660.00",  p60: "1140.00", p90: "1590.00" },
      { slug: "espace-elegance",    halfDay: "55.00", day: "95.00",  p10: "260.00", p30: "720.00",  p60: "1260.00", p90: "1740.00" },
      { slug: "espace-prestige",    halfDay: "65.00", day: "110.00", p10: "300.00", p30: "840.00",  p60: "1500.00", p90: "2100.00" },
    ];
    for (const p of pricePatches) {
      await db.update(spaces).set({ halfDayPrice: p.halfDay, dayPrice: p.day, price10h: p.p10, price30h: p.p30, price60h: p.p60, price90h: p.p90 }).where(eq(spaces.slug, p.slug));
    }

    // 2. Corriger la durée de Madérothérapie grand groupe : 7h → 14h
    const maderoBig = existingTrainings.find(t => t.slug === "maderotherapie-grand-groupe");
    if (maderoBig && maderoBig.duration === "7 heures") {
      await db.update(trainings).set({ duration: "14 heures" }).where(eq(trainings.slug, "maderotherapie-grand-groupe"));
      console.log("Patch applied: Madérothérapie grand groupe → 14 heures");
    }

    // 3. HEAD SPA : tarif 690€ fonds propres, durée 7h
    const headSpa = existingTrainings.find(t => t.slug === "head-spa");
    if (headSpa && (headSpa.price !== "690.00" || headSpa.duration !== "7 heures")) {
      await db.update(trainings).set({ price: "690.00", duration: "7 heures" }).where(eq(trainings.slug, "head-spa"));
      console.log("Patch applied: head-spa → 690€ / 7h");
    }

    // 4. Supprimer les formations Épilation classique et Épilation au fil
    for (const slug of ["epilation-classique", "epilation-au-fil"]) {
      if (existingTrainings.find(t => t.slug === slug)) {
        await db.delete(trainings).where(eq(trainings.slug, slug));
        console.log(`Patch applied: deleted ${slug}`);
      }
    }

    // 5. Supprimer Madérothérapie grand groupe
    if (existingTrainings.find(t => t.slug === "maderotherapie-grand-groupe")) {
      await db.delete(trainings).where(eq(trainings.slug, "maderotherapie-grand-groupe"));
      console.log("Patch applied: deleted maderotherapie-grand-groupe");
    }

    // 6. Renommer Madérothérapie petit groupe → Madérothérapie visage et corps
    const madPetit = existingTrainings.find(t => t.slug === "maderotherapie-petit-groupe");
    if (madPetit) {
      await db.update(trainings).set({ title: "Madérothérapie visage et corps", slug: "maderotherapie-visage-corps", duration: "7 heures" }).where(eq(trainings.slug, "maderotherapie-petit-groupe"));
      console.log("Patch applied: Madérothérapie visage et corps");
    }

    // 7. Créer Pack signature corps si inexistant
    const packExists = existingTrainings.find(t => t.slug === "pack-signature-corps");
    if (!packExists) {
      await db.insert(trainings).values({
        title: "Pack signature corps",
        slug: "pack-signature-corps",
        description: "Formation combinant la Madérothérapie visage et corps et le Drainage lymphatique. Un programme intensif pour maîtriser ces deux techniques complémentaires et proposer un parcours bien-être complet à votre clientèle.",
        duration: "14 heures",
        audience: "Professionnels de l'esthétique et du bien-être",
        program: [
          "Madérothérapie : anatomie et techniques",
          "Utilisation des rouleaux et palettes",
          "Protocoles visage et corps",
          "Drainage lymphatique : principes fondamentaux",
          "Mouvements et pression adaptés",
          "Protocoles drainants complets",
          "Mise en pratique sur modèle",
        ],
        price: "1290.00",
        cpfPrice: "2290.00",
        isActive: true,
      });
      console.log("Patch applied: Pack signature corps créé");
    }

    // 8. Insérer le calendrier des sessions si vide
    const existingSessions = await db.select().from(trainingSessions);
    if (existingSessions.length === 0) {
      const freshTrainings = await db.select().from(trainings);
      const getId = (slug: string) => freshTrainings.find(t => t.slug === slug)?.id;
      const calendarPatch = [
        { slug: "pose-gel-capsules",                  start: "2026-04-22", end: "2026-04-24" },
        { slug: "blanchiment-dentaire",               start: "2026-04-27", end: "2026-04-27" },
        { slug: "lissage-bresilien-botox-capillaire", start: "2026-04-29", end: "2026-04-30" },
        { slug: "hydra-face-peeling-nano",            start: "2026-05-04", end: "2026-05-06" },
        { slug: "extensions-de-cils",                 start: "2026-05-11", end: "2026-05-13" },
        { slug: "pose-gel-capsules",                  start: "2026-05-18", end: "2026-05-20" },
        { slug: "head-spa",                           start: "2026-05-22", end: "2026-05-22" },
        { slug: "blanchiment-dentaire",               start: "2026-05-26", end: "2026-05-26" },
        { slug: "lissage-bresilien-botox-capillaire", start: "2026-05-28", end: "2026-05-29" },
        { slug: "hydra-face-peeling-nano",            start: "2026-06-01", end: "2026-06-03" },
        { slug: "blanchiment-dentaire",               start: "2026-06-05", end: "2026-06-05" },
        { slug: "extensions-de-cils",                 start: "2026-06-08", end: "2026-06-10" },
        { slug: "blanchiment-dentaire",               start: "2026-06-11", end: "2026-06-11" },
        { slug: "pose-gel-capsules",                  start: "2026-06-15", end: "2026-06-17" },
        { slug: "head-spa",                           start: "2026-06-19", end: "2026-06-19" },
        { slug: "blanchiment-dentaire",               start: "2026-06-22", end: "2026-06-22" },
        { slug: "lissage-bresilien-botox-capillaire", start: "2026-06-24", end: "2026-06-25" },
        { slug: "pose-gel-capsules",                  start: "2026-06-29", end: "2026-07-01" },
        { slug: "head-spa",                           start: "2026-07-01", end: "2026-07-01" },
      ];
      for (const s of calendarPatch) {
        const tId = getId(s.slug);
        if (tId) {
          await db.insert(trainingSessions).values({ trainingId: tId, startDate: new Date(s.start), endDate: new Date(s.end), capacity: 8, remainingSeats: 8, status: "open" });
        }
      }
      console.log("Patch applied: calendrier des sessions inséré");
    }

    // 9. Prix CPF officiels — patch permanent appliqué à chaque démarrage
    const cpfPrices = [
      { slug: "extensions-de-cils",                 cpfPrice: "3000.00" },
      { slug: "rehaussement-cils-browlift",          cpfPrice: "1290.00" },
      { slug: "hydra-face-peeling-nano",             cpfPrice: "3000.00" },
      { slug: "lissage-bresilien-botox-capillaire",  cpfPrice: "1990.00" },
      { slug: "blanchiment-dentaire",                cpfPrice: "1290.00" },
      { slug: "maderotherapie-visage-corps",         cpfPrice: "1290.00" },
      { slug: "pose-gel-capsules",                   cpfPrice: "3000.00" },
      { slug: "maquillage-permanent",                cpfPrice: "4000.00" },
      { slug: "head-spa",                            cpfPrice: "1290.00" },
      { slug: "drainage-lymphatique",                cpfPrice: "1290.00" },
      { slug: "pack-signature-corps",                cpfPrice: "2290.00" },
    ];
    for (const p of cpfPrices) {
      await db.update(trainings).set({ cpfPrice: p.cpfPrice }).where(eq(trainings.slug, p.slug));
    }
    console.log("Patch applied: prix CPF synchronisés");

    await seedSiteContent();
    await seedTarifsSection();
    await applyOwnerContentUpdate();

    return;
  }

  if (existingSpaces.length > 0 || existingTrainings.length > 0) {
    console.log("Stale data detected — clearing and reseeding...");
    await db.delete(bookings);
    await db.delete(trainingSessions);
    await db.delete(trainings);
    await db.delete(spaces);
    await db.delete(users);
  }

  console.log("Seeding database...");

  const adminHash = await bcrypt.hash("Admin123!", 10);
  const clientHash = await bcrypt.hash("Client123!", 10);

  const [admin] = await db.insert(users).values({
    firstName: "Admin",
    lastName: "Beauxlieux",
    email: "admin@maisonbeauxlieux.fr",
    password: adminHash,
    role: "admin",
    phone: "03.20.16.09.15",
  }).returning();

  const [client1] = await db.insert(users).values({
    firstName: "Sophie",
    lastName: "Martin",
    email: "sophie@example.com",
    password: clientHash,
    role: "client",
    phone: "06 11 22 33 44",
  }).returning();

  const [client2] = await db.insert(users).values({
    firstName: "Léa",
    lastName: "Dubois",
    email: "lea@example.com",
    password: clientHash,
    role: "client",
    phone: "06 55 66 77 88",
  }).returning();

  const [space1] = await db.insert(spaces).values({
    name: "Espace Équilibre",
    slug: "espace-equilibre",
    description: "Conçu comme un véritable cocon de sérénité, l'Espace Équilibre est un lieu intime et apaisant, pensé pour les rituels qui remettent le corps et l'esprit en harmonie. Doté d'un point d'eau et équipé de fauteuils dédiés au head spa, il offre un environnement idéal pour proposer des soins capillaires d'exception à votre clientèle.\n\nDans ce cadre intimiste, vous exercez en toute autonomie, loin des perturbations extérieures. L'Espace Équilibre est la solution parfaite pour les praticiens spécialisés en head spa, soins du cuir chevelu, massages capillaires ou rituels de détente profonde.",
    surface: 7,
    capacity: "1 praticienne + 1 cliente",
    hourlyPrice: "18.00",
    halfDayPrice: "35.00",
    dayPrice: "55.00",
    price10h: "170.00",
    price30h: "430.00",
    price60h: "720.00",
    price90h: "990.00",
    equipment: [
      "Point d'eau",
      "Fauteuils head spa",
      "Connexion WiFi haut débit",
      "Accès kitchenette partagée",
      "Environnement propre et entretenu",
    ],
    usageTypes: [
      "Head spa",
      "Soins capillaires",
      "Massages du cuir chevelu",
      "Rituels de détente",
    ],
    isActive: true,
  }).returning();

  const [space2] = await db.insert(spaces).values({
    name: "Espace Essentiel",
    slug: "espace-essentiel",
    description: "L'Espace Essentiel est la référence pour les professionnels de l'onglerie et des soins des mains. Équipé d'un point d'eau et de postes de manucure soigneusement aménagés, il allie praticité et confort pour vous permettre de travailler dans les meilleures conditions, tout en offrant à vos clients une expérience de qualité.\n\nSa configuration optimisée garantit un poste de travail ergonomique et un espace agréable pour accueillir votre clientèle dans une atmosphère professionnelle et soignée.",
    surface: 8,
    capacity: "1 praticienne + 1 cliente",
    hourlyPrice: "18.00",
    halfDayPrice: "35.00",
    dayPrice: "55.00",
    price10h: "170.00",
    price30h: "430.00",
    price60h: "720.00",
    price90h: "990.00",
    equipment: [
      "Point d'eau",
      "Postes de manucure",
      "Connexion WiFi haut débit",
      "Accès kitchenette partagée",
      "Environnement propre et entretenu",
    ],
    usageTypes: [
      "Onglerie",
      "Nail art",
      "Soins des mains",
      "Formations en onglerie",
    ],
    isActive: true,
  }).returning();

  const [space3] = await db.insert(spaces).values({
    name: "Espace Éclat",
    slug: "espace-eclat",
    description: "Spacieux et lumineux, l'Espace Éclat offre le confort nécessaire pour pratiquer des prestations nécessitant de l'espace et de la liberté de mouvement. Doté d'un point d'eau et de fauteuils ergonomiques, il a été pensé pour accueillir des techniques de modelage et de sculpture corporelle dans des conditions optimales.\n\nSon volume généreux vous permet de vous déplacer aisément autour de votre client(e) et d'installer votre matériel avec facilité.",
    surface: 12,
    capacity: "1 praticienne + 1 cliente",
    hourlyPrice: "18.00",
    halfDayPrice: "40.00",
    dayPrice: "65.00",
    price10h: "190.00",
    price30h: "510.00",
    price60h: "870.00",
    price90h: "1200.00",
    equipment: [
      "Point d'eau",
      "Fauteuils ergonomiques",
      "Connexion WiFi haut débit",
      "Accès kitchenette partagée",
      "Environnement propre et entretenu",
    ],
    usageTypes: [
      "Madérothérapie",
      "Modelages",
      "Soins du corps",
      "Formations modelage",
    ],
    isActive: true,
  }).returning();

  const [space4] = await db.insert(spaces).values({
    name: "Espace Signature",
    slug: "espace-signature",
    description: "L'Espace Signature incarne la polyvalence au service de l'excellence. Avec ses 18 m² bien conçus, son point d'eau et ses fauteuils confortables, il est pensé pour les professionnels aux expertises multiples qui souhaitent exercer dans un cadre à la hauteur de leur savoir-faire.\n\nCet espace généreux convient parfaitement aux techniques de précision qui demandent concentration et confort : extensions de cils, brow lift, hydra face, maquillage permanent...",
    surface: 18,
    capacity: "1 praticienne + 2 clients",
    hourlyPrice: "18.00",
    halfDayPrice: "50.00",
    dayPrice: "85.00",
    price10h: "240.00",
    price30h: "660.00",
    price60h: "1140.00",
    price90h: "1590.00",
    equipment: [
      "Point d'eau",
      "Fauteuils confortables",
      "Connexion WiFi haut débit",
      "Accès kitchenette partagée",
      "Environnement propre et entretenu",
    ],
    usageTypes: [
      "Extensions de cils",
      "Brow lift",
      "Hydra face",
      "Maquillage permanent",
      "Soins visage",
    ],
    isActive: true,
  }).returning();

  const [space5] = await db.insert(spaces).values({
    name: "Espace Élégance",
    slug: "espace-elegance",
    description: "Généreux et modulable, l'Espace Élégance est l'allié des professionnels qui ne veulent pas choisir entre confort, style et performance. Ses 20 m² vous offrent une liberté totale pour organiser votre espace de travail à votre image et accueillir votre clientèle dans des conditions premium.\n\nÉquipé d'un point d'eau et de fauteuils, il est parfaitement adapté à une grande variété de prestations haut de gamme. Sa superficie généreuse en fait un espace de choix pour organiser des formations en petit groupe.",
    surface: 20,
    capacity: "1 praticienne + 3 clients",
    hourlyPrice: "18.00",
    halfDayPrice: "55.00",
    dayPrice: "95.00",
    price10h: "260.00",
    price30h: "720.00",
    price60h: "1260.00",
    price90h: "1740.00",
    equipment: [
      "Point d'eau",
      "Fauteuils",
      "Connexion WiFi haut débit",
      "Accès kitchenette partagée",
      "Environnement propre et entretenu",
    ],
    usageTypes: [
      "Madérothérapie",
      "Extensions de cils",
      "Brow lift",
      "Hydra face",
      "Maquillage permanent",
    ],
    isActive: true,
  }).returning();

  const [space6] = await db.insert(spaces).values({
    name: "Espace Prestige",
    slug: "espace-prestige",
    description: "L'Espace Prestige est notre espace phare. 23 m² entièrement dédiés à votre activité, pour que vous puissiez exercer avec la sérénité et le confort d'un véritable studio privé. Point d'eau, fauteuils, luminosité... chaque détail a été pensé pour sublimer votre pratique et offrir à votre clientèle un moment d'exception.\n\nVéritable studio de formation, l'Espace Prestige est l'espace idéal pour animer des formations professionnelles en esthétique dans des conditions dignes des plus grands instituts.",
    surface: 23,
    capacity: "1 praticienne + 4 clients",
    hourlyPrice: "18.00",
    halfDayPrice: "65.00",
    dayPrice: "110.00",
    price10h: "300.00",
    price30h: "840.00",
    price60h: "1500.00",
    price90h: "2100.00",
    equipment: [
      "Point d'eau",
      "Fauteuils premium",
      "Connexion WiFi haut débit",
      "Accès kitchenette partagée",
      "Environnement propre et entretenu",
    ],
    usageTypes: [
      "Madérothérapie",
      "Extensions de cils",
      "Brow lift",
      "Hydra face",
      "Maquillage permanent",
      "Toutes prestations premium",
    ],
    isActive: true,
  }).returning();

  const [t1] = await db.insert(trainings).values({
    title: "Extensions de cils",
    slug: "extensions-de-cils",
    description: "Maîtrisez l'art des extensions de cils, technique incontournable de la beauté du regard. Formation complète alliant théorie et pratique intensive pour vous permettre d'exercer en toute autonomie et proposer une prestation de qualité professionnelle.",
    duration: "21 heures",
    audience: "Professionnels de l'esthétique débutants ou en perfectionnement",
    program: [
      "Anatomie et physiologie du cil",
      "Hygiène, désinfection et sécurité",
      "Matériaux et outils professionnels",
      "Techniques d'application (volume classique, russe)",
      "Retouches et entretien",
      "Pratique sur modèle réel",
    ],
    price: "935.00",
    cpfPrice: "3000.00",
    isActive: true,
  }).returning();

  const [t2] = await db.insert(trainings).values({
    title: "Réhaussement de cils, Browlift, Restructuration et teinture",
    slug: "rehaussement-cils-browlift",
    description: "Formation complète autour des techniques de mise en valeur du regard sans ajout de matière. Apprenez le réhaussement de cils, le brow lift, la restructuration et la teinture des sourcils pour diversifier votre offre de soins.",
    duration: "7 heures",
    audience: "Esthéticiennes et praticiens de la beauté",
    program: [
      "Analyse du regard et du sourcil",
      "Techniques de réhaussement de cils",
      "Brow lift : protocole complet",
      "Restructuration des sourcils",
      "Teinture : choix des teintes et application",
      "Pratique sur modèle",
    ],
    price: "550.00",
    cpfPrice: "1290.00",
    isActive: true,
  }).returning();

  const [t3] = await db.insert(trainings).values({
    title: "Hydra Face — Peeling Doux — Nano Needling",
    slug: "hydra-face-peeling-nano",
    description: "Découvrez les trois techniques de soin visage les plus demandées : l'hydradermie, le peeling doux et le nano needling. Une formation complète pour proposer des soins haute technologie à votre clientèle.",
    duration: "21 heures",
    audience: "Esthéticiennes diplômées souhaitant évoluer vers les soins visage avancés",
    program: [
      "Physiologie cutanée et types de peau",
      "Hydra face : protocole et matériel",
      "Peeling doux : choix des actifs et application",
      "Nano needling : technique et contre-indications",
      "Personnalisation du soin",
      "Pratique intensive sur modèle",
    ],
    price: "935.00",
    cpfPrice: "3000.00",
    isActive: true,
  }).returning();

  const [t4] = await db.insert(trainings).values({
    title: "Lissage brésilien & Soin Botox Capillaire",
    slug: "lissage-bresilien-botox-capillaire",
    description: "Formation aux techniques de lissage capillaire professionnel : lissage brésilien et soin botox capillaire. Maîtrisez ces deux prestations très demandées pour offrir à vos clients une chevelure lissée, brillante et revitalisée.",
    duration: "14 heures",
    audience: "Coiffeurs et praticiens capillaires",
    program: [
      "Composition des produits et sécurité",
      "Diagnostic capillaire",
      "Protocole lissage brésilien",
      "Protocole soin botox capillaire",
      "Entretien et conseils client",
      "Mise en pratique sur modèle",
    ],
    price: "680.00",
    cpfPrice: "1990.00",
    isActive: true,
  }).returning();

  const [t5] = await db.insert(trainings).values({
    title: "Blanchiment dentaire cosmétique",
    slug: "blanchiment-dentaire",
    description: "Apprenez les bases théoriques et pratiques d'une prestation de blanchiment dentaire esthétique dans un cadre structuré, professionnel et encadré. Une prestation très demandée pour diversifier votre activité.",
    duration: "7 heures",
    audience: "Professionnels de l'esthétique souhaitant diversifier leur offre",
    program: [
      "Réglementation et cadre légal",
      "Matériel et produits utilisés",
      "Hygiène et sécurité bucco-dentaire",
      "Protocole complet d'une séance",
      "Contre-indications et précautions",
      "Démonstration pratique",
    ],
    price: "715.00",
    cpfPrice: "1290.00",
    isActive: true,
  }).returning();

  const [t6] = await db.insert(trainings).values({
    title: "Madérothérapie visage et corps",
    slug: "maderotherapie-visage-corps",
    description: "Formation complète à la madérothérapie visage et corps. Maîtrisez cette technique de sculpture corporelle naturelle utilisant des outils en bois pour proposer des soins de qualité professionnelle.",
    duration: "7 heures",
    audience: "Esthéticiennes et praticiens du bien-être",
    program: [
      "Histoire et origines de la madérothérapie",
      "Anatomie et physiologie du tissu adipeux",
      "Présentation des outils en bois",
      "Techniques de drainage et modelage",
      "Protocoles anti-cellulite et remodelage",
      "Pratique intensive sur modèle",
    ],
    price: "800.00",
    cpfPrice: "1290.00",
    isActive: true,
  }).returning();

  const [t8] = await db.insert(trainings).values({
    title: "Pose gel + capsules",
    slug: "pose-gel-capsules",
    description: "Formation technique complète à la pose de gel et de capsules pour une onglérie professionnelle. Apprenez à maîtriser ces deux techniques fondamentales pour proposer des prestations ongulaires durables et esthétiques.",
    duration: "21 heures",
    audience: "Prothésistes ongulaires débutants ou en perfectionnement",
    program: [
      "Anatomie de l'ongle et préparation",
      "Matériel et produits professionnels",
      "Pose de gel : technique step-by-step",
      "Pose de capsules : technique step-by-step",
      "Décoration et nail art",
      "Retouches, dépose et entretien",
    ],
    price: "800.00",
    cpfPrice: "3000.00",
    isActive: true,
  }).returning();

  const [t9] = await db.insert(trainings).values({
    title: "Maquillage permanent",
    slug: "maquillage-permanent",
    description: "Formez-vous aux techniques de maquillage permanent (dermopigmentation) pour les sourcils, les lèvres et les yeux. Une formation complète et certifiante pour exercer cette prestation de semi-permanente en toute légalité et professionnalisme.",
    duration: "35 heures",
    audience: "Professionnels de l'esthétique souhaitant se spécialiser en dermopigmentation",
    program: [
      "Réglementation et cadre légal",
      "Anatomie de la peau et pigments",
      "Matériel : machines et aiguilles",
      "Sourcils : techniques nano, microblading, ombre",
      "Lèvres : aquarelle et contour",
      "Eyeliner : technique et précision",
      "Pratique intensive sur peau synthétique puis modèle",
    ],
    price: "925.00",
    cpfPrice: "4000.00",
    isActive: true,
  }).returning();

  const [t10] = await db.insert(trainings).values({
    title: "Head spa",
    slug: "head-spa",
    description: "Découvrez l'art du head spa, rituel japonais de soin du cuir chevelu et de relaxation profonde. Formation complète pour proposer cette expérience sensorielle unique, très tendance et très demandée dans les instituts haut de gamme.",
    duration: "7 heures",
    audience: "Coiffeurs, esthéticiennes et praticiens du bien-être",
    program: [
      "Histoire et philosophie du head spa",
      "Anatomie du cuir chevelu",
      "Diagnostic capillaire et cuir chevelu",
      "Protocole de soin complet",
      "Techniques de massage du crâne",
      "Soins et produits adaptés",
    ],
    price: "690.00",
    cpfPrice: "1290.00",
    isActive: true,
  }).returning();

  const [t11] = await db.insert(trainings).values({
    title: "Drainage lymphatique",
    slug: "drainage-lymphatique",
    description: "Maîtrisez les techniques de drainage lymphatique manuel pour proposer une prestation de bien-être et de santé très recherchée. Formation alliant théorie anatomique et pratique gestuelle pour une maîtrise complète de la technique.",
    duration: "7 heures",
    audience: "Esthéticiennes, praticiens du bien-être et masseurs",
    program: [
      "Anatomie du système lymphatique",
      "Physiologie et pathologies",
      "Indications et contre-indications",
      "Techniques de base du DLM",
      "Protocoles complets membres et visage",
      "Pratique sur modèle",
    ],
    price: "750.00",
    cpfPrice: "1290.00",
    isActive: true,
  }).returning();

  const [t12] = await db.insert(trainings).values({
    title: "Pack signature corps",
    slug: "pack-signature-corps",
    description: "Formation combinant la Madérothérapie visage et corps et le Drainage lymphatique. Un programme intensif pour maîtriser ces deux techniques complémentaires et proposer un parcours bien-être complet à votre clientèle.",
    duration: "14 heures",
    audience: "Professionnels de l'esthétique et du bien-être",
    program: [
      "Madérothérapie : anatomie et techniques",
      "Utilisation des rouleaux et palettes",
      "Protocoles visage et corps",
      "Drainage lymphatique : principes fondamentaux",
      "Mouvements et pression adaptés",
      "Protocoles drainants complets",
      "Mise en pratique sur modèle",
    ],
    price: "1290.00",
    cpfPrice: "2290.00",
    isActive: true,
  }).returning();

  // Calendrier de sessions officiel
  // t8=Pose gel+capsules, t5=Blanchiment dentaire, t4=Lissage brésilien, t3=Hydra Face, t1=Extensions cils, t10=Head spa
  const calendarSessions = [
    { trainingId: t8.id,  start: "2026-04-22", end: "2026-04-24" },
    { trainingId: t5.id,  start: "2026-04-27", end: "2026-04-27" },
    { trainingId: t4.id,  start: "2026-04-29", end: "2026-04-30" },
    { trainingId: t3.id,  start: "2026-05-04", end: "2026-05-06" },
    { trainingId: t1.id,  start: "2026-05-11", end: "2026-05-13" },
    { trainingId: t8.id,  start: "2026-05-18", end: "2026-05-20" },
    { trainingId: t10.id, start: "2026-05-22", end: "2026-05-22" },
    { trainingId: t5.id,  start: "2026-05-26", end: "2026-05-26" },
    { trainingId: t4.id,  start: "2026-05-28", end: "2026-05-29" },
    { trainingId: t3.id,  start: "2026-06-01", end: "2026-06-03" },
    { trainingId: t5.id,  start: "2026-06-05", end: "2026-06-05" },
    { trainingId: t1.id,  start: "2026-06-08", end: "2026-06-10" },
    { trainingId: t5.id,  start: "2026-06-11", end: "2026-06-11" },
    { trainingId: t8.id,  start: "2026-06-15", end: "2026-06-17" },
    { trainingId: t10.id, start: "2026-06-19", end: "2026-06-19" },
    { trainingId: t5.id,  start: "2026-06-22", end: "2026-06-22" },
    { trainingId: t4.id,  start: "2026-06-24", end: "2026-06-25" },
    { trainingId: t8.id,  start: "2026-06-29", end: "2026-07-01" },
    { trainingId: t10.id, start: "2026-07-01", end: "2026-07-01" },
  ];
  await db.insert(trainingSessions).values(
    calendarSessions.map(s => ({
      trainingId: s.trainingId,
      startDate: new Date(s.start),
      endDate: new Date(s.end),
      capacity: 8,
      remainingSeats: 8,
      status: "open" as const,
    }))
  );

  const bookingDate1 = new Date();
  bookingDate1.setDate(bookingDate1.getDate() + 3);
  const bookingDate2 = new Date();
  bookingDate2.setDate(bookingDate2.getDate() + 7);

  await db.insert(bookings).values([
    {
      userId: client1.id,
      spaceId: space1.id,
      bookingType: "half_day",
      date: bookingDate1,
      startTime: "09:00",
      endTime: "13:00",
      amount: "35.00",
      status: "confirmed",
      paymentStatus: "paid",
    },
    {
      userId: client2.id,
      spaceId: space4.id,
      bookingType: "full_day",
      date: bookingDate2,
      startTime: "09:00",
      endTime: "19:00",
      amount: "60.00",
      status: "pending",
      paymentStatus: "pending",
    },
  ]);

  await seedSiteContent();
  await seedTarifsSection();
  await applyOwnerContentUpdate();
  console.log("Database seeded successfully!");
}
