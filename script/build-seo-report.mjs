import { readFile, writeFile, stat } from "node:fs/promises";
import { execFileSync } from "node:child_process";

const escape = value => String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const inline = value => escape(value).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
const inventory = JSON.parse(await readFile("reports/seo-inventory.json", "utf8"));
const before = JSON.parse(await readFile("reports/performance-before.json", "utf8"));
const after = JSON.parse(await readFile("reports/performance-after-dev.json", "utf8"));
const table = (headers, rows) => `<div class="table-wrap"><table><thead><tr>${headers.map(h => `<th>${escape(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(v => `<td>${escape(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
const inventoryTable = table(["URL", "Title", "H1 initial", "Canonical", "HTTP", "Indexation voulue après publication"], inventory.rows.map(r => [r.url, r.title, r.h1, r.canonical, r.status, r.indexable ? "Index, follow" : "Noindex, nofollow"]));
const labTable = table(["Page", "LCP avant publié", "LCP après DEV", "CLS avant / DEV", "TTFB avant / DEV"], before.measurements.map((b, i) => [new URL(b.url).pathname, `${Math.round(b.lcpMs)} ms`, `${Math.round(after.measurements[i].lcpMs)} ms`, `${b.cls} / ${after.measurements[i].cls}`, `${Math.round(b.ttfbMs)} / ${Math.round(after.measurements[i].ttfbMs)} ms`]));
const files = [...new Set([
  ...execFileSync("git", ["diff", "--name-only"], { encoding: "utf8" }).trim().split("\n"),
  ...execFileSync("git", ["ls-files", "--others", "--exclude-standard"], { encoding: "utf8" }).trim().split("\n"),
])].filter(Boolean).filter(file => !file.startsWith(".agents/") && !file.startsWith("reports/")).sort();
const filesHtml = `<ul class="files">${files.map(file => `<li><code>${escape(file)}</code></li>`).join("")}</ul>`;
const lines = (await readFile("reports/SEO_GEO_REPORT.md", "utf8")).split("\n");
const output = [];
for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  if (!line.trim()) continue;
  if (line === "{{INVENTORY}}") { output.push(inventoryTable); continue; }
  if (line === "{{LAB}}") { output.push(labTable); continue; }
  if (line === "{{FILES}}") { output.push(filesHtml); continue; }
  const heading = /^(#{1,3}) (.*)$/.exec(line);
  if (heading) { output.push(`<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`); continue; }
  if (line.startsWith("|")) {
    const rows = [];
    while (i < lines.length && lines[i].startsWith("|")) {
      rows.push(lines[i].split("|").slice(1, -1).map(s => s.trim()));
      i++;
    }
    i--;
    output.push(table(rows[0], rows.slice(2)));
    continue;
  }
  if (/^- /.test(line) || /^\d+\. /.test(line)) {
    const ordered = /^\d+\./.test(line);
    const items = [];
    while (i < lines.length && (ordered ? /^\d+\. /.test(lines[i]) : /^- /.test(lines[i]))) {
      items.push(`<li>${inline(lines[i].replace(ordered ? /^\d+\. / : /^- /, ""))}</li>`);
      i++;
    }
    i--;
    output.push(`<${ordered ? "ol" : "ul"}>${items.join("")}</${ordered ? "ol" : "ul"}>`);
    continue;
  }
  output.push(`<p>${inline(line)}</p>`);
}
const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Maison Beaux Lieux — bilan SEO/GEO du 5 octobre 2026</title><style>
:root{color-scheme:light}*{box-sizing:border-box}body{margin:0;background:#f7f3ef;color:#292622;font:16px/1.7 system-ui,-apple-system,Arial,sans-serif}main{max-width:1180px;margin:auto;padding:48px 32px 80px}h1{font:600 clamp(30px,5vw,48px)/1.2 Georgia,serif;max-width:900px;color:#634638}h2{margin-top:56px;padding-top:20px;border-top:1px solid #d7c7b8;font:600 27px/1.35 Georgia,serif;color:#634638}h3{margin-top:32px;font-size:19px}p,li{max-width:90ch}li{margin-bottom:10px}strong{color:#492f24}.table-wrap{overflow:auto;margin:24px 0;background:white;border:1px solid #dfd4cb}table{width:100%;border-collapse:collapse;font-size:13px;line-height:1.5;min-width:740px}th,td{padding:12px 14px;border-bottom:1px solid #e9e1db;text-align:left;vertical-align:top;overflow-wrap:anywhere}th{background:#efe5db;color:#493529;font-weight:650}tbody tr:nth-child(even){background:#fcfaf7}code{font-size:13px;overflow-wrap:anywhere}.files{columns:2;font-size:14px}.files li{break-inside:avoid}footer{margin-top:40px;color:#66574d;font-size:13px}@media(max-width:640px){main{padding:28px 18px 48px}.files{columns:1}h2{font-size:24px}}@media print{body{background:white}main{max-width:none;padding:12px}table{min-width:0;font-size:9px}th,td{padding:5px}h2{break-after:avoid}.table-wrap{overflow:visible}}
</style></head><body><main>${output.join("\n")}<footer>Rapport autonome, données au 5 octobre 2026. Aucune requête de données ni ressource distante n’est nécessaire à sa lecture.</footer></main></body></html>`;
if (Buffer.byteLength(html, "utf8") > 5_242_880) throw new Error("Rapport supérieur à 5 MiB");
await writeFile("reports/maison-beauxlieux-seo-geo.html", html);
console.log(`Rapport créé : ${(await stat("reports/maison-beauxlieux-seo-geo.html")).size} octets ; ${inventory.rows.length} URL ; ${files.length} fichiers source/assets.`);
