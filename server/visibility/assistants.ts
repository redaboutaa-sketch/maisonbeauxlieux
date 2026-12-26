// Visites venues d'un assistant IA : total par jour, assistant et page. Aucune donnée sur la personne n'est lue ni conservée.
import type { Request } from "express";
import { sql } from "drizzle-orm";
import { geoVisits } from "@shared/schema";
import { assistantOf } from "@shared/visibility";
import { db } from "../db";

export const parisDay = (date = new Date()) => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(date);
export function countAssistantVisit(req: Request, path: string) {
  const assistant = assistantOf(req.get("referer"), typeof req.query.utm_source === "string" ? req.query.utm_source : null);
  if (!assistant || req.method !== "GET" || /bot|crawl|spider|preview|headless/i.test(req.get("user-agent") ?? "")) return;
  // Sans attendre : un compteur indisponible ne retarde ni n'empêche jamais l'affichage d'une page.
  void db.insert(geoVisits).values({ day: parisDay(), assistant, path, visits: 1 })
    .onConflictDoUpdate({ target: [geoVisits.day, geoVisits.assistant, geoVisits.path], set: { visits: sql`${geoVisits.visits} + 1` } }).catch(() => {});
}
