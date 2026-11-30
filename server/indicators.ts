import type { Express, Request, RequestHandler } from "express";
import { asc, sql } from "drizzle-orm";
import { z } from "zod";
import { spaces, trainings } from "@shared/schema";
import { fundingModes, rentalStates, shortSpaceName, trainingStates } from "@shared/agenda";
import { statuses } from "@shared/support";
import { indicatorKinds, indicatorScope, type IndicatorResult, type IndicatorScope } from "@shared/indicators";
import { db } from "./db";
import { getActor, SupportError } from "./support/service";
import { validLocal } from "./agenda/rooms";
import { measurementConfig } from "./measurement";

export async function indicatorTotals(scope: IndicatorScope): Promise<IndicatorResult> {
  const start = validLocal(`${scope.start}T00:00`);
  const endDay = validLocal(`${scope.end}T00:00`);
  if (endDay < start || (endDay.getTime() - start.getTime()) / 86400_000 > 367) throw new SupportError(400, "Choisissez une période d’un an maximum.");
  // Advance the calendar date before converting local midnight: Paris days can be 23 or 25 hours.
  const nextDay = new Date(Date.parse(`${scope.end}T12:00:00Z`) + 86400_000).toISOString().slice(0, 10);
  const end = validLocal(`${nextDay}T00:00`);
  const a = start.toISOString(), b = end.toISOString();
  const result = await db.execute(sql`
    WITH matching AS (
      SELECT t.id, coalesce(d.kind, 'question') AS kind, coalesce(d.status, t.status) AS status, t.created_at,
        d.funding, d.session_id
      FROM support_threads t LEFT JOIN agenda_dossiers d ON d.thread_id=t.id
      WHERE (${scope.training ?? null}::integer IS NULL OR coalesce(d.training_id, t.training_id)=${scope.training ?? null})
        AND (${scope.space ?? null}::integer IS NULL OR coalesce(d.space_id, t.space_id)=${scope.space ?? null}
          OR EXISTS (SELECT 1 FROM agenda_sessions s WHERE s.id=d.session_id AND s.space_id=${scope.space ?? null}))
    ), intake AS (
      SELECT * FROM matching WHERE created_at>=${a}::timestamptz AND created_at<${b}::timestamptz
    ), first_replies AS (
      SELECT i.id, min(m.created_at)-i.created_at AS delay FROM intake i JOIN support_messages m ON m.thread_id=i.id
      WHERE m.author='team' AND m.created_at>=i.created_at GROUP BY i.id,i.created_at
    )
    SELECT
      (SELECT coalesce(json_agg(v),'[]') FROM (SELECT kind, count(*)::int AS count FROM intake GROUP BY kind ORDER BY kind) v) AS created,
      (SELECT coalesce(json_agg(v),'[]') FROM (SELECT kind, status, count(*)::int AS count FROM intake GROUP BY kind,status ORDER BY kind,status) v) AS statuses,
      (SELECT coalesce(json_agg(v),'[]') FROM (SELECT m.kind, e.to_value AS status, count(DISTINCT m.id)::int AS count FROM matching m JOIN agenda_events e ON e.thread_id=m.id
        WHERE e.field='status' AND e.to_value IN ('confirmed','cancelled') AND e.at>=${a}::timestamptz AND e.at<${b}::timestamptz
        GROUP BY m.kind,e.to_value ORDER BY m.kind,e.to_value) v) AS transitions,
      (SELECT coalesce(json_agg(v),'[]') FROM (SELECT i.kind, count(*)::int AS count, count(*) FILTER (
        WHERE EXISTS (SELECT 1 FROM agenda_events e WHERE e.thread_id=i.id AND e.field='status' AND e.to_value='confirmed'))::int AS confirmed
        FROM intake i WHERE i.kind IN ('training','rental') GROUP BY i.kind ORDER BY i.kind) v) AS cohort,
      (SELECT coalesce(json_agg(v),'[]') FROM (SELECT funding, count(*)::int AS count FROM intake WHERE funding IS NOT NULL GROUP BY funding ORDER BY funding) v) AS funding,
      (SELECT json_build_object('answered', count(*)::int, 'averageMinutes', round(avg(extract(epoch FROM delay)/60),1)) FROM first_replies) AS replies,
      (SELECT count(*)::int FROM intake i JOIN agenda_sessions s ON s.id=i.session_id
        WHERE i.kind='training' AND i.status='confirmed' AND s.status='published' AND s.first_at>=now()) AS "upcomingSeats"`);
  return { ...(result.rows[0] as Omit<IndicatorResult, "scope" | "webConfigured">), scope, webConfigured: Boolean(measurementConfig()) };
}

export function csvCell(value: string | number | null) {
  let text = String(value ?? "");
  if (typeof value === "string" && (/^[\s\uFEFF]*[=+\-@\uff1d\uff0b\uff0d\uff20]/.test(text) || /^[\t\r\n]/.test(text))) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

async function options() {
  const [train, rooms] = await Promise.all([
    db.select({ id: trainings.id, title: trainings.title }).from(trainings).orderBy(asc(trainings.title)),
    db.select({ id: spaces.id, name: spaces.name }).from(spaces).orderBy(asc(spaces.name)),
  ]);
  return { trainings: train, spaces: rooms.map(room => ({ ...room, name: shortSpaceName(room.name) })) };
}

export function indicatorCsv(data: IndicatorResult, labels: { training?: string; space?: string } = {}) {
  const status: Record<string, string> = { ...trainingStates, ...rentalStates, ...statuses };
  const funds: Record<string, string> = fundingModes;
  const rows: (string | number | null)[][] = [
    ["Indicateur", "Périmètre", "Valeur"],
    ["Début (Europe/Paris)", "", data.scope.start], ["Fin incluse (Europe/Paris)", "", data.scope.end],
    ["Formation", "", labels.training ?? (data.scope.training ? `#${data.scope.training}` : "Toutes")],
    ["Espace", "", labels.space ?? (data.scope.space ? `#${data.scope.space}` : "Tous")],
    ...(Object.entries(indicatorKinds).map(([kind, name]) => ["Nouveaux dossiers", name, data.created.find(row => row.kind === kind)?.count ?? 0])),
    ...data.statuses.map(row => ["Statut actuel (dossiers reçus)", `${indicatorKinds[row.kind]} · ${status[row.status] ?? row.status}`, row.count]),
    ...data.transitions.map(row => ["Événement pendant la période", `${indicatorKinds[row.kind]} · ${status[row.status] ?? row.status}`, row.count]),
    ...data.cohort.flatMap(row => [["Cohorte reçue", indicatorKinds[row.kind], row.count], ["Cohorte confirmée au moins une fois", indicatorKinds[row.kind], row.confirmed]]),
    ...data.funding.map(row => ["Financement souhaité", funds[row.funding] ?? row.funding, row.count]),
    ["Fils avec une première réponse humaine", "", data.replies.answered],
    ["Moyenne première réponse (minutes)", "", data.replies.averageMinutes],
    ["Places confirmées sur les sessions à venir (cohorte)", "", data.upcomingSeats],
  ];
  return "\uFEFF" + rows.map(row => row.map(csvCell).join(";")).join("\r\n") + "\r\n";
}

function protect(run: (req: Request, res: Parameters<RequestHandler>[1]) => Promise<unknown>): RequestHandler {
  return async (req, res) => {
    res.set({ "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" });
    try {
      if (!req.session?.userId) throw new SupportError(401, "Connectez-vous pour consulter les indicateurs.");
      if ((await getActor(req.session.userId, true))?.mode !== "admin") throw new SupportError(403, "Accès réservé aux administrateurs.");
      await run(req, res);
    } catch (err) {
      if (err instanceof SupportError) res.status(err.status).json({ message: err.message });
      else if (err instanceof z.ZodError) res.status(400).json({ message: "Vérifiez les dates et les filtres." });
      else { console.error("Indicateurs : calcul indisponible."); res.status(503).json({ message: "Les indicateurs sont temporairement indisponibles." }); }
    }
  };
}

export function registerIndicators(app: Express) {
  app.get("/api/admin/indicateurs/options", protect(async (_req, res) => res.json(await options())));
  app.get("/api/admin/indicateurs", protect(async (req, res) => res.json(await indicatorTotals(indicatorScope.parse(req.query)))));
  app.get("/api/admin/indicateurs.csv", protect(async (req, res) => {
    const scope = indicatorScope.parse(req.query);
    const [data, labels] = await Promise.all([indicatorTotals(scope), options()]);
    return res.attachment("indicateurs-maison-beauxlieux.csv").type("text/csv; charset=utf-8").send(indicatorCsv(data, {
      training: labels.trainings.find(item => item.id === scope.training)?.title,
      space: labels.spaces.find(item => item.id === scope.space)?.name,
    }));
  }));
}
