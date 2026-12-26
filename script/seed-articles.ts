/**
 * Dépose les articles préparés en BROUILLON (jamais publiés) : la direction relit et publie depuis l'administration.
 * Simulation par défaut. Écriture : ARTICLES_APPLY=1, et ARTICLES_PRODUCTION=confirmé si NODE_ENV=production.
 * Un article dont l'adresse existe déjà n'est jamais modifié.
 */
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { articleInput } from "../shared/visibility";

const folder = new URL("../seo/articles/", import.meta.url);
export async function preparedArticles() {
  const names = (await readdir(folder)).filter(n => n.endsWith(".md")).sort();
  return Promise.all(names.map(async name => {
    const [head, ...rest] = (await readFile(new URL(name, folder), "utf8")).split("\n---\n");
    const field = (key: string) => new RegExp(`^${key}: (.+)$`, "m").exec(head)?.[1].trim() ?? "";
    return articleInput.parse({ slug: name.replace(/^\d+-|\.md$/g, ""), title: field("titre"), seoTitle: field("titre_seo"), excerpt: field("resume"), body: rest.join("\n---\n").trim(), imageUrl: "", imageAlt: "", status: "draft" });
  }));
}
if (process.argv[1]?.endsWith("seed-articles.ts")) {
  const apply = process.env.ARTICLES_APPLY === "1";
  if (apply && process.env.NODE_ENV === "production" && process.env.ARTICLES_PRODUCTION !== "confirmé") throw new Error("Production : ARTICLES_PRODUCTION=confirmé requis.");
  const { db } = await import("../server/db");
  const { seoArticles } = await import("../shared/schema");
  try {
    const existing = new Set((await db.select({ slug: seoArticles.slug }).from(seoArticles)).map(a => a.slug));
    for (const article of await preparedArticles()) {
      const skip = existing.has(article.slug);
      if (!skip && apply) await db.insert(seoArticles).values({ id: randomUUID(), ...article }).onConflictDoNothing();
      console.log(`${skip ? "déjà présent" : apply ? "brouillon déposé" : "à déposer"} : ${article.slug}`);
    }
  } finally { await db.$client.end(); }
}
