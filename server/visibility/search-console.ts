// Données Search Console : export officiel (ZIP ou CSV) importé à la main, ou API en lecture seule si la direction l'a
// configurée. Rien n'est estimé : seules les lignes fournies par Google sont enregistrées, avec leur période exacte.
import { createSign } from "node:crypto";
import { readFile } from "node:fs/promises";
import { inflateRawSync } from "node:zlib";

export type Row = { kind: "date" | "query" | "page" | "device"; key: string; clicks: number; impressions: number; position: number | null };
export class ImportError extends Error {}
const MAX_UNZIPPED = 20 * 1024 * 1024, MAX_ROWS = 30_000;

/** Lecture minimale d'un ZIP (répertoire central, méthodes 0 et 8), avec plafond de taille décompressée. */
export function unzip(buf: Buffer): { name: string; data: Buffer }[] {
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new ImportError("Fichier ZIP illisible.");
  const files: { name: string; data: Buffer }[] = [];
  let at = buf.readUInt32LE(end + 16), budget = MAX_UNZIPPED;
  const count = buf.readUInt16LE(end + 10);
  if (count > 50) throw new ImportError("Ce ZIP contient trop de fichiers pour un export Search Console.");
  try {
    for (let i = 0; i < count; i++) {
      if (buf.readUInt32LE(at) !== 0x02014b50) throw new ImportError("Fichier ZIP illisible.");
      const method = buf.readUInt16LE(at + 10), packed = buf.readUInt32LE(at + 20), nameLength = buf.readUInt16LE(at + 28);
      const local = buf.readUInt32LE(at + 42), name = buf.toString("utf8", at + 46, at + 46 + nameLength);
      at += 46 + nameLength + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
      if (!/\.csv$/i.test(name)) continue;
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const raw = buf.subarray(start, start + packed);
      if (method !== 0 && method !== 8) throw new ImportError("Compression ZIP non prise en charge.");
      const data = method === 0 ? raw : inflateRawSync(raw, { maxOutputLength: Math.max(1, budget) });
      budget -= data.length;
      if (budget <= 0) throw new ImportError("Export trop volumineux.");
      files.push({ name, data: Buffer.from(data) });
    }
  } catch (error) {
    throw error instanceof ImportError ? error : new ImportError("Fichier ZIP illisible ou trop volumineux.");
  }
  return files;
}

export function parseCsv(text: string): string[][] {
  text = text.replace(/^\uFEFF/, "");
  const head = text.split(/\r?\n/, 1)[0];
  const sep = [",", ";", "\t"].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows: string[][] = []; let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch; }
    else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, "")); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim()));
}

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
const integer = (s: string | undefined) => { const n = Number((s ?? "").replace(/[\s\u00a0\u202f]/g, "").replace(/,(?=\d{3}\b)/g, "")); return Number.isInteger(n) && n >= 0 ? n : null; };
const decimal = (s: string | undefined) => { const n = Number((s ?? "").replace(/[\s\u00a0\u202f]/g, "").replace(",", ".")); return s?.trim() && Number.isFinite(n) && n > 0 ? n : null; };
function isoDay(value: string) {
  const v = value.trim(), fr = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v);
  const day = fr ? `${fr[3]}-${fr[2]}-${fr[1]}` : v;
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day ? day : null;
}
const devices: Record<string, string> = { mobile: "MOBILE", ordinateur: "DESKTOP", desktop: "DESKTOP", tablette: "TABLET", tablet: "TABLET" };

/** Tableau exporté → lignes. Le type est reconnu à l'en-tête de la première colonne (français ou anglais). */
export function rowsFromTable(table: string[][]): Row[] {
  const head = (table[0] ?? []).map(plain);
  const first = head[0] ?? "";
  const kind = /^date/.test(first) ? "date" : /requete|quer/.test(first) ? "query" : /page/.test(first) ? "page" : /appareil|device/.test(first) ? "device" : null;
  const column = (test: RegExp) => head.findIndex(h => test.test(h));
  const clicks = column(/^clic/), impressions = column(/^impression/), position = column(/^position/);
  if (!kind || clicks < 0 || impressions < 0) return [];
  return table.slice(1).flatMap(line => {
    const key = kind === "date" ? isoDay(line[0]) : kind === "device" ? devices[plain(line[0])] : line[0].trim().slice(0, 500);
    const c = integer(line[clicks]), i = integer(line[impressions]);
    if (!key || c === null || i === null || c > i) return [];
    return [{ kind, key, clicks: c, impressions: i, position: position < 0 ? null : decimal(line[position]) }];
  });
}

export function readExport(name: string, buf: Buffer): Row[] {
  const files = buf.length > 4 && buf.readUInt32LE(0) === 0x04034b50 ? unzip(buf) : [{ name, data: buf }];
  const rows = files.flatMap(f => rowsFromTable(parseCsv(f.data.toString("utf8"))));
  if (!rows.length) throw new ImportError("Aucune donnée Search Console reconnue. Importez le ZIP obtenu avec « Exporter › Télécharger en CSV » dans Performances.");
  if (rows.length > MAX_ROWS) throw new ImportError("Export trop volumineux.");
  if (new Set(rows.map(r => `${r.kind}\u0000${r.key}`)).size !== rows.length) throw new ImportError("Cet export contient des lignes en double (comparaison de périodes ?). Exportez une seule période.");
  return rows;
}

// ——— API (facultative, lecture seule) ———
// GSC_SERVICE_ACCOUNT_FILE : clé d'un compte de service ajouté comme utilisateur de la propriété par son propriétaire.
export const apiConfigured = () => Boolean(process.env.GSC_SERVICE_ACCOUNT_FILE) && process.env.NODE_ENV !== "test";
const site = () => process.env.GSC_SITE || "sc-domain:maisonbeauxlieux.com";

async function accessToken() {
  const key = JSON.parse(await readFile(process.env.GSC_SERVICE_ACCOUNT_FILE!, "utf8")) as { client_email: string; private_key: string };
  const now = Math.floor(Date.now() / 1000);
  const part = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const unsigned = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iss: key.client_email, scope: "https://www.googleapis.com/auth/webmasters.readonly", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 600 })}`;
  const assertion = `${unsigned}.${createSign("RSA-SHA256").update(unsigned).sign(key.private_key, "base64url")}`;
  const res = await fetch("https://oauth2.googleapis.com/token", { method: "POST", redirect: "error", signal: AbortSignal.timeout(10_000),
    headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) });
  if (!res.ok) throw new ImportError("Google a refusé l’accès du compte de service.");
  return (await res.json() as { access_token: string }).access_token;
}
export async function fetchPeriods(periods: { start: string; end: string }[]) {
  const token = await accessToken();
  const query = async (kind: Row["kind"], start: string, end: string): Promise<Row[]> => {
    const res = await fetch(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site())}/searchAnalytics/query`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(20_000), headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ startDate: start, endDate: end, dimensions: [kind], rowLimit: 1000, type: "web", dataState: "final" }) });
    if (!res.ok) throw new ImportError(res.status === 403 ? "Le compte de service n’a pas accès à cette propriété Search Console." : "Search Console est momentanément indisponible.");
    const body = await res.json() as { rows?: { keys: string[]; clicks: number; impressions: number; position: number }[] };
    return (body.rows ?? []).map(r => ({ kind, key: r.keys[0].slice(0, 500), clicks: Math.round(r.clicks), impressions: Math.round(r.impressions), position: r.position }));
  };
  return Promise.all(periods.map(async p => ({ ...p, rows: (await Promise.all((["date", "query", "page", "device"] as const).map(k => query(k, p.start, p.end)))).flat() })));
}
