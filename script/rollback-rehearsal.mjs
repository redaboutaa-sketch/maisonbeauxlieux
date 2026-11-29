// Répétition du retour arrière après écritures — base jetable entièrement fictive uniquement (jamais la production).
//   node script/rollback-rehearsal.mjs <base> <comptes.json> <phase>
// Phases : etat (lecture), ecritures (nouvelle version : forfait débité, déplacé, annulé), ancienne (contrôles sur l'image
// de référence, dont une annulation faite par l'ancienne version), reconciliation (de retour sur la nouvelle version).
import { readFileSync } from "node:fs";

const [base, file, phase] = process.argv.slice(2);
const demo = JSON.parse(readFileSync(file, "utf8"));
const jars = {};
const headers = who => ({ "X-Site-Request": "1", "X-Forwarded-Proto": "https", "Content-Type": "application/json", ...(jars[who] ? { Cookie: jars[who] } : {}) });
async function call(who, path, method = "GET", body) {
  const res = await fetch(`${base}${path}`, { method, headers: headers(who), body: body ? JSON.stringify(body) : undefined, redirect: "manual" });
  const set = res.headers.getSetCookie?.() ?? [];
  if (set.length) jars[who] = set.map(c => c.split(";")[0]).join("; ");
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text.slice(0, 80); }
  return { status: res.status, data };
}
const login = async who => { const r = await call(who, "/api/auth/login", "POST", { email: demo.accounts[who].email, password: demo.accounts[who].password }); if (r.status !== 200) throw new Error(`connexion ${who} : ${r.status}`); };
const forfait = async (who, id) => { const r = await call(who, "/api/forfaits"); const f = r.data.find(x => x.id === id); return { status: r.status, remainingHours: f?.remainingHours, remainingMinutes: f?.remainingMinutes ?? null, uses: f?.uses?.length ?? null }; };
const out = {};
const pages = async () => { for (const p of ["/", "/espaces", "/tarifs", "/connexion", "/admin", "/mon-compte"]) out[`page ${p}`] = (await call("visiteur", p)).status; };
const local = (days, hm) => { const d = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date(Date.now() + days * 86_400_000)); return `${d}T${hm}`; };

await login("planning"); await login("chloe"); await login("ambre"); await login("direction");
if (phase === "etat" || phase === "reconciliation") {
  await pages();
  out.chloe = await forfait("chloe", demo.forfaits.chloe);
  out.ambre = await forfait("ambre", demo.forfaits.ambreSoon);
}
if (phase === "ecritures") {
  const D = "/api/team/agenda/dossiers", T = "/api/team/planning";
  const ficheC = (await call("planning", `${T}/fiche/${demo.threads.chloe_forfait}`)).data;
  out.confirmChloe = (await call("planning", `${D}/${demo.threads.chloe_forfait}`, "PATCH", { status: "confirmed", forfait: demo.forfaits.chloe, version: ficheC.dossier.version })).status;
  const cur = (await call("planning", `${T}/fiche/${demo.threads.chloe_forfait}`)).data.dossier;
  const start = cur.current.start, endPlus = new Date(Date.parse(cur.current.end) + 30 * 60_000);
  const toLocal = d => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(d).replace(" ", "T");
  out.moveChloe = (await call("planning", `${T}/dossiers/${demo.threads.chloe_forfait}/move`, "POST", { spaceId: cur.spaceId, slot: { start: toLocal(new Date(start)), end: toLocal(endPlus) },
    mode: "now", clientMessage: "Votre réservation est prolongée de 30 minutes.", agreement: { date: local(0, "00:00").slice(0, 10), channel: "phone", note: "Accord (répétition fictive)" }, version: cur.version })).status;
  const ficheA = (await call("planning", `${T}/fiche/${demo.threads.ambre}`)).data;
  out.confirmAmbre = (await call("planning", `${D}/${demo.threads.ambre}`, "PATCH", { status: "confirmed", forfait: demo.forfaits.ambreSoon, version: ficheA.dossier.version })).status;
  const a2 = (await call("planning", `${T}/fiche/${demo.threads.ambre}`)).data.dossier;
  out.cancelAmbre = (await call("planning", `${D}/${demo.threads.ambre}`, "PATCH", { status: "cancelled", reason: "Annulation (répétition fictive)", internalReason: "Répétition", version: a2.version })).status;
  out.chloe = await forfait("chloe", demo.forfaits.chloe);
  out.ambre = await forfait("ambre", demo.forfaits.ambreSoon);
}
if (phase === "ancienne") {
  await pages();
  out.chloe = await forfait("chloe", demo.forfaits.chloe);
  out.ambre = await forfait("ambre", demo.forfaits.ambreSoon);
  // Devis public à l'heure (heures entières) dans un espace aux règles proposées, un jour ouvré.
  let n = 20; while (new Date(`${local(n, "12:00").slice(0, 10)}T12:00:00Z`).getUTCDay() === 0) n++;
  const q = await call("visiteur", "/api/agenda/rental/quote", "POST", { spaceId: demo.rooms.essentiel, slot: { start: local(n, "10:00"), end: local(n, "12:00") }, formula: "hour", guests: 2 });
  out.devisHeure = { status: q.status, price: q.data?.price ?? null };
  const q9 = await call("visiteur", "/api/agenda/rental/quote", "POST", { spaceId: demo.rooms.essentiel, slot: { start: local(n, "09:00"), end: local(n, "10:00") }, formula: "hour", guests: 2 });
  out.devis0900 = q9.status;
  // Écriture par l'ancienne version : annulation de la réservation réglée par forfait (direction).
  const d = (await call("direction", `/api/team/agenda/dossiers/${demo.threads.chloe_forfait}`)).data;
  out.annulationAncienne = (await call("direction", `/api/team/agenda/dossiers/${demo.threads.chloe_forfait}`, "PATCH", { status: "cancelled", reason: "Annulation pendant le retour arrière (fictif)", ...(d?.version ? { version: d.version } : {}) })).status;
  out.chloeApres = await forfait("chloe", demo.forfaits.chloe);
}
if (phase === "correction") {
  const r = await call("direction", `/api/team/planning/dossiers/${demo.threads.chloe_forfait}/forfait-correction`, "POST", { reason: "Réservation annulée pendant le retour arrière (répétition fictive)" });
  out.correction = { status: r.status, released: r.data?.released };
  out.rejeu = (await call("direction", `/api/team/planning/dossiers/${demo.threads.chloe_forfait}/forfait-correction`, "POST", { reason: "Rejeu" })).data?.released;
  out.chloe = await forfait("chloe", demo.forfaits.chloe);
}
console.log(JSON.stringify({ phase, base, ...out }));
