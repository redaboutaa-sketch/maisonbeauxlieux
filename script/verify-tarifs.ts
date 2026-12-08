// Recette de la grille tarifaire du 7 décembre 2026 : PostgreSQL jetable, catalogue et règles reproduisant la production
// (valeurs publiques), identités synthétiques, aucun SMTP, aucun paiement. Modèle commun → calcul serveur → API site et app.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";
import { createServer } from "node:http";
import { and, eq } from "drizzle-orm";

if (!/^postgresql:\/\/maison_fixture@127\.0\.0\.1:\d+\/maison_support_fixture$/.test(process.env.DATABASE_URL ?? "")
    || process.env.NODE_ENV !== "test" || process.env.SUPPORT_MAIL_MODE !== "disabled" || process.env.SMTP_HOST) {
  throw new Error("Utiliser uniquement la base de test locale isolée.");
}
const { registerRoutes } = await import("../server/routes");
const { db } = await import("../server/db");
const S = await import("../shared/schema");
const { parisLocal, parseParis } = await import("../shared/agenda");
const { searchAvailability } = await import("../server/coworking/availability");
const { checkConflict, roomConfiguration } = await import("../server/agenda/rooms");
const { forfaitBalance, validityEnd } = await import("../server/planning/balance");
const G = await import("../server/tarif/grid");
const { GRID_2026_12 } = await import("../shared/tarif");
const app = express();
app.use(express.json());
const server = createServer(app);
await registerRoutes(server, app);
await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
assert.ok(address && typeof address === "object");
const origin = `http://127.0.0.1:${address.port}`;
const results: string[] = [];
const ok = (label: string) => { results.push(`OK  ${label}`); console.log(`OK  ${label}`); };
function browser(name: string) {
  let cookie = "";
  return async (p: string, method = "GET", body?: unknown, status = 200) => {
    const r = await fetch(origin + p, { method, headers: { cookie, "Content-Type": "application/json", "X-Site-Request": "1" }, body: method === "GET" ? undefined : JSON.stringify(body ?? {}) });
    if (r.headers.has("set-cookie")) cookie = r.headers.get("set-cookie")!.split(";")[0];
    const text = await r.text();
    let data: any = text;
    try { data = text ? JSON.parse(text) : null; } catch { /* texte */ }
    assert.equal(r.status, status, `[${name}] ${method} ${p}: ${data?.message || ""}`);
    return data;
  };
}
const visitor = browser("visiteur"), direction = browser("direction");
const resetLimits = () => db.delete(S.supportLimits);
const dayIn = (days: number) => parisLocal(new Date(Date.now() + days * 86_400_000)).slice(0, 10);
const weekday = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
const next = (dow: number, from = 7) => { let i = from; while (weekday(dayIn(i)) !== dow) i++; return dayIn(i); };
const monday = next(1), saturday = next(6), sunday = next(0);

// Transcription du cadrage (§4 et §5), indépendante de shared/tarif.ts : les 42 montants attendus.
const EXPECTED: Record<string, [number, number, number, number, number, number, number]> = {
  "espace-equilibre": [12, 39, 69, 120, 360, 720, 1080], "espace-essentiel": [12, 39, 69, 120, 360, 720, 1080],
  "espace-eclat": [14, 45, 79, 140, 420, 840, 1260], "espace-signature": [16, 49, 89, 160, 480, 960, 1440],
  "espace-elegance": [18, 59, 99, 180, 540, 1080, 1620], "espace-prestige": [20, 69, 119, 200, 600, 1200, 1800],
};
const FIELDS = ["hourlyPrice", "halfDayPrice", "dayPrice", "price10h", "price30h", "price60h", "price90h"] as const;
// Catalogue et règles actuels de la production (valeurs publiques du site, lues sans écriture le 07/12/2026).
const OLD: Record<string, [string, string, string, string, string, string, string]> = {
  "espace-equilibre": ["18", "35", "55", "170", "430", "720", "990"], "espace-essentiel": ["18", "35", "55", "170", "430", "720", "990"],
  "espace-eclat": ["18", "40", "65", "190", "510", "870", "1200"], "espace-signature": ["18", "45", "85", "240", "660", "1140", "1590"],
  "espace-elegance": ["18", "55", "95", "260", "720", "1260", "1740"], "espace-prestige": ["18", "65", "110", "300", "840", "1500", "2100"],
};
const OLD_POLICY = {
  lead: 120, after: 15, before: 15, capacity: 5, startStep: 15, hourlyOffer: false, appointmentDays: [0],
  rates: [{ max: 630, min: 60, step: 30, formula: "hour" as const }, { max: 240, min: 240, formula: "half_day" as const }, { max: 480, min: 480, formula: "full_day" as const }],
  openings: [1, 2, 3, 4, 5, 6].map(day => ({ day, start: "09:00", end: "20:00" })),
  reason: "Règles validées le 29/11/2026 (copie de recette)",
};
const amount = (n: number) => n.toFixed(2);
const quote = async (slug: string, formula: string, date: string, start: string, end: string, status = 200, extra: Record<string, unknown> = {}) => {
  await resetLimits();
  return visitor("/api/agenda/rental/quote", "POST", { spaceId: ids[slug], slot: { start: `${date}T${start}`, end: `${date}T${end}` }, formula, guests: 1, ...extra }, status);
};
const ids: Record<string, number> = {};

try {
  // ——— Catalogue de recette : copie des six espaces et de leurs règles, compte direction, contenus du site ———
  const dir = await direction("/api/auth/register", "POST", { firstName: "Dora", lastName: "Direction", email: "direction@example.invalid", password: "FixtureUser-T42-NotReal", phone: "0600000000" });
  await db.update(S.users).set({ role: "admin" }).where(eq(S.users.id, dir.id));
  for (const [i, slug] of Object.keys(OLD).entries()) {
    const [h, half, day, p10, p30, p60, p90] = OLD[slug];
    const [room] = await db.insert(S.spaces).values({ name: `Espace ${GRID_2026_12.data.spaces[i].label} - recette`, slug, description: "Fixture", surface: 12 + i,
      capacity: "5", hourlyPrice: h, halfDayPrice: half, dayPrice: day, price10h: p10, price30h: p30, price60h: p60, price90h: p90, equipment: [], usageTypes: ["Soins"] }).returning();
    ids[slug] = room.id;
    await db.insert(S.agendaPolicies).values({ spaceId: room.id, data: OLD_POLICY, editorId: dir.id });
  }
  for (const [key, value] of [["hours_weekday", "Lun - Sam : 9h - 20h"], ["hours_weekend", "Dim : sur RDV"]]) {
    await db.insert(S.siteContent).values({ section: "contact", key, value, label: key });
  }
  // Pack historique acheté sous l'ancienne grille : 30 h à 720 €, validité 12 mois enregistrée.
  const [buyer] = await db.insert(S.users).values({ firstName: "Ancien", lastName: "Pack", email: "pack@example.invalid", password: "x" }).returning();
  const [oldPack] = await db.insert(S.bookings).values({ userId: buyer.id, spaceId: ids["espace-signature"], bookingType: "forfait_30h", amount: "720.00", status: "confirmed", paymentStatus: "paid" }).returning();
  await db.insert(S.creditValidity).values({ bookingId: oldPack.id, purchasedOn: "2026-11-30", expiresOn: validityEnd("2026-11-30"), source: "direction", reason: "Recette : achat historique" });
  const oldBalance = await forfaitBalance(db, oldPack.id);

  // ——— Avant bascule : rien ne change tant que la grille n'est pas activée ———
  const before = await quote("espace-equilibre", "half_day", monday, "09:15", "13:15");
  assert.equal(before.price, "35.00");
  const staleFingerprint = (await quote("espace-essentiel", "half_day", monday, "14:00", "18:00")).fingerprint;
  const versionBefore = (await visitor("/api/tarifs")).fingerprint;
  ok("Avant bascule · prix et règles actuels inchangés (demi-journée Équilibre 35 €) ; le code seul ne modifie aucun tarif");

  // ——— Brouillon et simulation ———
  const staged = await G.stageGrid(GRID_2026_12.version);
  const restaged = await G.stageGrid(GRID_2026_12.version);
  assert.equal(staged.status, "draft"); assert.equal(restaged.updated, false);
  assert.equal((await db.select().from(S.tarifGrids)).length, 1);
  const plan = await G.planGrid(db, GRID_2026_12.data);
  assert.equal(plan.missing.length, 0); assert.equal(plan.prices.length, 42);
  for (const p of plan.prices) {
    const exp = EXPECTED[p.slug][FIELDS.indexOf(p.field)];
    assert.equal(p.to, amount(exp), `${p.slug} ${p.field}`);
    assert.equal(p.from, amount(Number(OLD[p.slug][FIELDS.indexOf(p.field)])));
  }
  for (const [slug, v] of Object.entries(EXPECTED)) for (const [i, hours] of [10, 30, 60, 90].entries()) assert.equal(v[3 + i], v[0] * hours, `${slug} pack ${hours} h = taux × volume`);
  // Inchangés : Équilibre et Essentiel pack 60 h (720 €), Élégance 1 h (18 €).
  assert.deepEqual(plan.prices.filter(p => !p.changed).map(p => `${p.slug}:${p.field}`).sort(), ["espace-elegance:hourlyPrice", "espace-equilibre:price60h", "espace-essentiel:price60h"]);
  assert.ok(plan.rules.every(r => r.halfDay[1] === 240 && r.day[0] === 480 && r.day[1] === 420 && r.hourlyOffer[1] && !r.edgeMargins[1] && r.kept?.before === 15 && r.kept.after === 15 && r.kept.lead === 120));
  assert.ok(plan.packs.every(p => p.validityStatus === "proposed"));
  assert.equal((await quote("espace-equilibre", "half_day", monday, "09:15", "13:15")).price, "35.00");
  ok("Brouillon et simulation · 42 prix contrôlés contre la transcription (39 modifiés ; inchangés : Équilibre et Essentiel 60 h à 720 €, Élégance 1 h à 18 €), packs = taux × volume, sans écriture ; brouillon rejoué sans doublon");

  // ——— Activation : date d'effet obligatoire, jamais future ———
  await assert.rejects(G.activateGrid(GRID_2026_12.version, dayIn(3)), /future/);
  await assert.rejects(G.activateGrid(GRID_2026_12.version, "07/12/2026"), /invalide/);
  const effect = dayIn(0);
  const [first, second] = await Promise.all([G.activateGrid(GRID_2026_12.version, effect), G.activateGrid(GRID_2026_12.version, effect)]);
  assert.equal([first, second].filter(r => !r.replayed).length, 1, "une seule activation effective");
  const replay = await G.activateGrid(GRID_2026_12.version, effect);
  assert.equal(replay.replayed, true); assert.equal((replay as { pending: number }).pending, 0);
  const grids = await db.select().from(S.tarifGrids);
  assert.equal(grids.length, 1); assert.equal(grids[0].status, "active"); assert.equal(grids[0].effectiveFrom, effect);
  for (const [slug, id] of Object.entries(ids)) {
    const [room] = await db.select().from(S.spaces).where(eq(S.spaces.id, id));
    FIELDS.forEach((f, i) => assert.equal(Number(room[f]), EXPECTED[slug][i], `${slug} ${f}`));
  }
  assert.equal((await db.select().from(S.creditValidity)).length, 1, "aucune validité créée par la grille");
  ok("Activation · date d’effet explicite (future ou invalide refusée), 42 prix en base, activations simultanées : une seule appliquée, relance sans doublon ni écriture");

  // ——— Calcul serveur : formules, durées, week-end, horaires ———
  assert.equal((await quote("espace-equilibre", "hour", monday, "08:00", "09:00")).price, "12.00");
  const half = await quote("espace-essentiel", "half_day", monday, "08:00", "12:00");
  assert.equal(half.price, "39.00"); assert.equal(half.duration, "4 h");
  const day = await quote("espace-eclat", "full_day", monday, "09:00", "16:00");
  assert.equal(day.price, "79.00"); assert.equal(day.duration, "7 h");
  assert.match((await quote("espace-eclat", "full_day", monday, "09:00", "17:00", 400)).message, /7 h consécutives/);
  ok("Formules · Équilibre 1 h 12 € (lundi 08 h), Essentiel demi-journée 4 h 39 €, Éclat journée 7 h 79 € ; journée de 8 h refusée");
  for (const [slug, formula, start, end, price] of [["espace-signature", "half_day", "10:00", "14:00", "49.00"], ["espace-prestige", "full_day", "11:00", "18:00", "119.00"], ["espace-elegance", "hour", "15:00", "16:00", "18.00"]] as const) {
    const prices = await Promise.all([monday, saturday].map(async d => (await quote(slug, formula, d, start, end)).price));
    assert.deepEqual(prices, [price, price]);
  }
  assert.equal((await quote("espace-prestige", "full_day", sunday, "11:00", "18:00")).price, "119.00");
  assert.equal((await quote("espace-equilibre", "hour", sunday, "09:00", "10:00")).price, "12.00");
  ok("Week-end · même tarif lundi, samedi et dimanche (Signature 49 €, Prestige 119 €, Élégance 18 €), aucune majoration");
  assert.match((await quote("espace-prestige", "full_day", sunday, "12:00", "19:00", 409)).message, /09:00–18:00/);
  await quote("espace-equilibre", "hour", sunday, "08:30", "09:30", 409);
  await quote("espace-equilibre", "hour", monday, "07:45", "08:45", 409);
  await quote("espace-equilibre", "hour", monday, "19:30", "20:30", 409);
  assert.equal((await quote("espace-equilibre", "hour", monday, "19:00", "20:00")).price, "12.00");
  const startsOf = async (date: string, slug: string) => ((await searchAvailability(db, { date, formula: "hour", minutes: 60, space: ids[slug] }))[0] as { starts?: string[] }).starts ?? [];
  const starts = await startsOf(sunday, "espace-equilibre");
  assert.equal(starts[0], "09:00"); assert.equal(starts[starts.length - 1], "17:00");
  ok("Horaires · dimanche 11 h–18 h accepté, 12 h–19 h refusé, rien avant 09 h ni après 18 h (débuts 09:00 → 17:00) ; lundi 08 h–20 h, 07:45 et 20:30 refusés");
  assert.equal((await quote("espace-equilibre", "hour", monday, "09:00", "10:30")).price, "18.00");
  assert.equal((await quote("espace-equilibre", "hour", monday, "09:00", "14:00")).price, "60.00");
  assert.equal((await quote("espace-equilibre", "hour", monday, "09:00", "15:00")).price, "72.00");
  await quote("espace-equilibre", "hour", monday, "09:00", "10:15", 400);
  ok("Granularité existante · 1 h puis pas de 30 min (1 h 30 = 18 €) ; 5 h à l’heure = 60 € (jamais « 4 h + 1 h »), 6 h = 72 € (jamais une journée sans choix explicite), 1 h 15 refusée");

  // ——— Marges entre clients conservées ———
  const occ = { spaceId: ids["espace-equilibre"], type: "block" as const, startsAt: parseParis(`${monday}T08:00`), endsAt: parseParis(`${monday}T09:00`), before: 15, after: 15, note: "Recette" };
  await db.insert(S.agendaOccupations).values({ id: randomUUID(), ...occ });
  const { policy } = await roomConfiguration(db, ids["espace-equilibre"]);
  await assert.rejects(checkConflict(db, ids["espace-equilibre"], { start: parseParis(`${monday}T09:00`).toISOString(), end: parseParis(`${monday}T10:00`).toISOString() }, policy));
  await checkConflict(db, ids["espace-equilibre"], { start: parseParis(`${monday}T09:30`).toISOString(), end: parseParis(`${monday}T10:30`).toISOString() }, policy);
  const mondayStarts = await startsOf(monday, "espace-equilibre");
  assert.equal(mondayStarts[0], "09:30");
  const free = await startsOf(monday, "espace-essentiel");
  assert.equal(free[0], "08:00"); assert.equal(free[free.length - 1], "19:00");
  ok("Marges · 15 + 15 min toujours exigées entre deux occupations (09:00 refusé après 08:00–09:00, 09:30 accepté), jamais à l’ouverture ni à la fermeture (08:00 → 19:00)");

  // ——— Site et application : mêmes montants, même version ———
  const site = await visitor("/api/tarifs");
  const catalog = await visitor("/api/coworking/catalog");
  const meta = await visitor("/api/coworking/meta");
  assert.equal(site.version, GRID_2026_12.version); assert.equal(meta.tarif.version, site.version); assert.equal(meta.tarif.fingerprint, site.fingerprint);
  assert.notEqual(site.fingerprint, versionBefore);
  assert.equal(site.taxes, "TTC"); assert.equal(site.hours, "Lundi au samedi : 8 h – 20 h · Dimanche : 9 h – 18 h");
  for (const space of catalog) {
    const s = site.spaces.find((x: { id: number }) => x.id === space.id);
    assert.deepEqual(s.formats, space.formats); assert.deepEqual(s.packs, space.forfaits);
  }
  const slugOf = (id: number) => Object.entries(ids).find(([, v]) => v === id)![0];
  let checked = 0;
  for (const s of site.spaces) {
    const e = EXPECTED[slugOf(s.id)];
    for (const [formula, i, minutes] of [["hour", 0, 60], ["half_day", 1, 240], ["full_day", 2, 420]] as const) {
      const f = s.formats.find((x: { formula: string }) => x.formula === formula);
      assert.equal(f.price, amount(e[i])); assert.equal(f.min, minutes); checked++;
    }
    for (const [i, hours] of [10, 30, 60, 90].entries()) { assert.equal(s.packs.find((p: { hours: number }) => p.hours === hours).price, amount(e[3 + i])); checked++; }
  }
  assert.equal(checked, 42);
  const pack = (slug: string, hours: number) => site.spaces.find((s: { id: number }) => s.id === ids[slug]).packs.find((p: { hours: number }) => p.hours === hours).price;
  assert.equal(pack("espace-signature", 30), "480.00"); assert.equal(pack("espace-elegance", 60), "1080.00"); assert.equal(pack("espace-prestige", 90), "1800.00");
  ok("Site et application · 42 montants identiques dans /api/tarifs et le catalogue de l’app, durées 1 h / 4 h / 7 h, même version et empreinte (meta app) ; Signature 30 h 480 €, Élégance 60 h 1 080 €, Prestige 90 h 1 800 €");

  // ——— Prix côté client ignorés, devis périmé refusé ———
  const tampered = await quote("espace-essentiel", "half_day", monday, "14:00", "18:00", 400, { price: "1.00" });
  assert.match(tampered.message ?? "", /./);
  const sent = { key: randomUUID(), firstName: "Ambre", lastName: "Fixture", email: "client@example.invalid", phone: "0600000000", spaceId: ids["espace-essentiel"],
    slot: { start: `${monday}T14:00`, end: `${monday}T18:00` }, formula: "half_day", use: "Soins visage", guests: 1 };
  await resetLimits();
  assert.match((await visitor("/api/agenda/rental", "POST", { ...sent, quote: staleFingerprint }, 409)).message, /tarif ont changé/);
  const fresh = await quote("espace-essentiel", "half_day", monday, "14:00", "18:00");
  await resetLimits();
  await visitor("/api/agenda/rental", "POST", { ...sent, key: randomUUID(), quote: fresh.fingerprint, price: "1.00" }, 400);
  await resetLimits();
  const receipt = await visitor("/api/agenda/rental", "POST", { ...sent, key: randomUUID(), quote: fresh.fingerprint });
  const [dossier] = await db.select().from(S.agendaDossiers).innerJoin(S.supportThreads, eq(S.supportThreads.id, S.agendaDossiers.threadId)).where(eq(S.supportThreads.reference, receipt.reference));
  assert.equal(dossier.agenda_dossiers.snapshot.price, "39.00");
  await visitor("/api/bookings", "POST", { bookingType: "half_day", spaceId: ids["espace-essentiel"], amount: "1" }, 503);
  ok("Prix client · champ « price » refusé (schéma strict), devis d’avant la bascule refusé (« actualisez »), demande enregistrée au prix serveur 39 € ; ancien parcours avec montant client fermé (503)");

  // ——— Packs historiques et validités proposées ———
  const [stillOld] = await db.select().from(S.bookings).where(eq(S.bookings.id, oldPack.id));
  const [validity] = await db.select().from(S.creditValidity).where(eq(S.creditValidity.bookingId, oldPack.id));
  const newBalance = await forfaitBalance(db, oldPack.id);
  assert.equal(stillOld.amount, "720.00"); assert.equal(stillOld.spaceId, ids["espace-signature"]);
  assert.equal(validity.expiresOn, validityEnd("2026-11-30")); assert.equal(validity.expiresOn, "2027-11-30");
  assert.equal(newBalance?.totalMinutes, oldBalance?.totalMinutes); assert.equal(newBalance?.remainingMinutes, 30 * 60);
  assert.equal(validityEnd("2027-01-15"), "2028-01-15", "règle de validité en vigueur inchangée (12 mois)");
  assert.deepEqual(grids[0].data.packs.map(p => [p.name, p.hours, p.validityDays, p.validityStatus]),
    [["Découverte", 10, 30, "proposed"], ["Business", 30, 60, "proposed"], ["Expert", 60, 90, "proposed"], ["Premium", 90, 120, "proposed"]]);
  ok("Packs · pack historique conservé (720 €, 30 h, espace, échéance 30/11/2027) ; validités 30/60/90/120 jours enregistrées « proposées » et non appliquées (règle de 12 mois inchangée)");

  // ——— Offre de lancement retirée, contenus alignés ———
  const content = async (section: string, key: string) => (await db.select().from(S.siteContent).where(and(eq(S.siteContent.section, section), eq(S.siteContent.key, key))))[0]?.value;
  assert.equal(await content("navigation", "offre_lancement"), "masquee");
  assert.equal(await content("contact", "hours_weekday"), "Lun - Sam : 8h - 20h"); assert.equal(await content("contact", "hours_weekend"), "Dim : 9h - 18h");
  assert.match((await quote("espace-essentiel", "half_day", monday, "14:00", "18:00", 409, { offer: "lancement" })).message, /plus proposée/);
  ok("Contenus · horaires du site alignés, offre de lancement masquée et refusée pour un nouveau devis");

  // ——— Administration : prix modifiables, montants contrôlés, version recalculée ———
  const etat = await visitor("/api/tarifs");
  const eclat = ids["espace-eclat"];
  const editBody = { name: "Espace Éclat - recette", description: "Fixture", surface: 14, capacity: "5", hourlyPrice: "14", halfDayPrice: "45", dayPrice: "79", price10h: "140", price30h: "420", price60h: "840", price90h: "1260", equipment: [], usageTypes: ["Soins"] };
  await direction(`/api/admin/spaces/${eclat}`, "PUT", { ...editBody, hourlyPrice: "abc" }, 400);
  await direction(`/api/admin/spaces/${eclat}`, "PUT", { ...editBody, price90h: "1265,50" });
  assert.equal((await db.select().from(S.spaces).where(eq(S.spaces.id, eclat)))[0].price90h, "1265.50");
  assert.notEqual((await visitor("/api/tarifs")).fingerprint, etat.fingerprint);
  ok("Administration · prix modifiables (1 heure incluse), montant invalide refusé (400), « 1265,50 » enregistré 1265.50 ; empreinte servie recalculée");

  // ——— Retour arrière ciblé : valeurs d'origine, modifications ultérieures et demandes conservées ———
  const rolled = await G.rollbackGrid(GRID_2026_12.version, "Recette du retour arrière");
  assert.ok(rolled.kept.some(k => k.includes("espace-eclat") && k.includes("Pack 90 h")));
  for (const [slug, id] of Object.entries(ids)) {
    const [room] = await db.select().from(S.spaces).where(eq(S.spaces.id, id));
    FIELDS.forEach((f, i) => assert.equal(Number(room[f]), slug === "espace-eclat" && f === "price90h" ? 1265.5 : Number(OLD[slug][i]), `${slug} ${f}`));
  }
  const back = (await roomConfiguration(db, ids["espace-prestige"])).policy!;
  assert.deepEqual({ ...back, reason: "" }, { ...OLD_POLICY, reason: "" });
  assert.equal(await content("contact", "hours_weekend"), "Dim : sur RDV"); assert.equal(await content("navigation", "offre_lancement"), undefined);
  const [kept] = await db.select().from(S.agendaDossiers).where(eq(S.agendaDossiers.threadId, dossier.agenda_dossiers.threadId));
  assert.equal(kept.snapshot.price, "39.00");
  assert.equal((await db.select().from(S.bookings).where(eq(S.bookings.id, oldPack.id)))[0].amount, "720.00");
  assert.equal((await db.select().from(S.tarifGrids))[0].status, "archived");
  assert.equal((await visitor("/api/tarifs")).version, null);
  assert.equal((await quote("espace-equilibre", "half_day", saturday, "09:15", "13:15")).price, "35.00");
  ok("Retour arrière · prix, règles et contenus d’origine rétablis ; prix modifié depuis dans l’administration conservé et signalé ; demande reçue après la bascule (39 €) et pack historique intacts");

  console.log(`\nGrille tarifaire vérifiée : ${results.length} groupes de contrôles conformes.`);
} catch (error) {
  console.error("ÉCHEC", error);
  process.exitCode = 1;
} finally {
  server.close();
  process.exit(process.exitCode ?? 0);
}
