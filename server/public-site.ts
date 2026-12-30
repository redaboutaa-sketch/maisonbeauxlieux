// Menu public et simulateur de location. Lecture seule ; prix et règles : /api/tarifs (même grille que l'application et les devis).
import type { Express } from "express";
import { shortSpaceName } from "@shared/agenda";
import { simulate, simulationInput } from "@shared/simulator";
import { storage } from "./storage";
import { modelesPublished } from "./modeles/service";

export type SiteMenu = { trainings: { slug: string; title: string }[]; spaces: { slug: string; name: string }[]; models: boolean };
export async function siteMenu(): Promise<SiteMenu> {
  const [trainings, spaces, models] = await Promise.all([storage.getTrainings(), storage.getSpaces(), modelesPublished()]);
  return { trainings: trainings.filter(t => t.isActive).map(t => ({ slug: t.slug, title: t.title })), spaces: spaces.filter(s => s.isActive).map(s => ({ slug: s.slug, name: shortSpaceName(s.name) })), models };
}

export function registerPublicSite(app: Express) {
  app.get("/api/navigation", async (_req, res) => {
    try { res.set("Cache-Control", "no-cache").json(await siteMenu()); } catch { res.status(503).json({ message: "Menu indisponible." }); }
  });
  app.get("/api/simulateur", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const input = simulationInput.safeParse(req.query);
    if (!input.success) return res.status(400).json({ message: "Choisissez un espace, une durée et un nombre de venues." });
    try {
      const { publicTarifs } = await import("./tarif/grid");
      const result = simulate(await publicTarifs(), input.data);
      return result ? res.json(result) : res.status(404).json({ message: "Cet espace n’est plus proposé." });
    } catch { return res.status(503).json({ message: "Simulation momentanément indisponible." }); }
  });
}
