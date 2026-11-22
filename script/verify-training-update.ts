import assert from "node:assert/strict";
import { db } from "../server/db";
import { applyOwnerContentUpdate } from "../server/owner-content-update";
import { siteContent, trainings } from "../shared/schema";
import type { Training } from "../shared/schema";

const origin = `https://${process.env.REPLIT_DEV_DOMAIN}`;
const expected: Record<string, [string, boolean]> = {
  "extensions-de-cils": ["690.00", false],
  "lissage-bresilien-botox-capillaire": ["450.00", false],
  "blanchiment-dentaire": ["690.00", true],
  "maderotherapie-visage-corps": ["690.00", true],
  "rehaussement-cils-browlift": ["690.00", true],
  "pack-signature-corps": ["590.00", true],
  "pose-gel-capsules": ["750.00", true],
  "maquillage-permanent": ["690.00", true],
  "drainage-lymphatique": ["650.00", true],
};
const get = async (path: string) => {
  const response = await fetch(new URL(path, origin), { signal: AbortSignal.timeout(30000) });
  assert.equal(response.status, 200, path);
  return response;
};
const text = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

try {
  const catalog = await (await get("/api/trainings")).json() as Training[];
  const listings = await Promise.all(["/formations", "/tarifs"].map(async path => (await get(path)).text()));
  for (const [slug, [price, kit]] of Object.entries(expected)) {
    const training = catalog.find(t => t.slug === slug);
    assert.ok(training, slug);
    assert.equal(training.price, price, slug);
    assert.equal(training.kitIncluded, kit, `${slug}: kit`);
    const detail = await (await get(`/formations/${slug}`)).text();
    for (const html of [...listings, detail]) {
      const offset = html.indexOf(`data-testid="training-pricing-${slug}"`);
      assert.ok(offset > 0, `${slug}: prix présent sur liste, tarifs et fiche`);
      const snippet = text(html.slice(offset, offset + 650));
      assert.ok(snippet.includes(Number(price).toLocaleString("fr-FR")), slug);
      if (kit) assert.ok(snippet.includes("Kit de démarrage offert"), `${slug}: kit offert visible`);
      if (slug === "extensions-de-cils") {
        assert.ok(snippet.includes("850") && snippet.includes("Deux forfaits possibles"));
      }
    }
    if (slug === "extensions-de-cils") {
      assert.deepEqual(training.priceOptions.map(option => option.price), ["690.00", "850.00"]);
      const graph = JSON.parse(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/.exec(detail)![1]);
      const course = graph["@graph"].find((node: any) => node["@type"] === "Course");
      assert.deepEqual(course.offers.map((offer: any) => offer.price), ["690.00", "850.00"]);
    }
  }
  const home = await (await get("/")).text();
  assert.match(home, /Centre de Formation/);
  assert.match(home, /Espaces Coworking/);
  assert.doesNotMatch(home, /data-testid="button-hero-(reserve|formations)"/);
  assert.match(home, /<a\b(?=[^>]*data-testid="home-path-formation")(?=[^>]*href="\/inscription-formation")[^>]*>/);
  assert.match(home, /<a\b(?=[^>]*data-testid="home-path-espace")(?=[^>]*href="\/reservation-espace")[^>]*>/);

  const snapshot = async () => ({
    trainings: await db.select().from(trainings).orderBy(trainings.id),
    content: await db.select().from(siteContent).orderBy(siteContent.id),
  });
  const before = await snapshot();
  await applyOwnerContentUpdate();
  assert.deepEqual(await snapshot(), before, "Deuxième exécution : aucune réécriture des tarifs ou du CMS");
  console.log("9 tarifs, deux forfaits cils, 7 kits offerts, liens d’accueil/menu, SEO et idempotence vérifiés.");
} finally {
  await db.$client.end();
}
