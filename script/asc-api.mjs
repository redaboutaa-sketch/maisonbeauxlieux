// Accès en lecture à l'API App Store Connect (jeton ES256 de 15 min signé avec la clé .p8 du runner, jamais affichée).
import { createPrivateKey, sign } from "node:crypto";
import { readFileSync } from "node:fs";

export const env = (k) => { const v = process.env[k]; if (!v) throw new Error(`Variable manquante : ${k}`); return v; };
const key = createPrivateKey(readFileSync(env("ASC_KEY_PATH")));
const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
function token() {
  const now = Math.floor(Date.now() / 1000);
  const head = `${b64({ alg: "ES256", kid: env("ASC_KEY_ID"), typ: "JWT" })}.${b64({ iss: env("ASC_ISSUER_ID"), iat: now, exp: now + 900, aud: "appstoreconnect-v1" })}`;
  return `${head}.${sign("sha256", Buffer.from(head), { key, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
}
export async function request(method, path, body) {
  const r = await fetch(`https://api.appstoreconnect.apple.com${path}`, { method,
    headers: { Authorization: `Bearer ${token()}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`App Store Connect ${r.status} sur ${method} ${path.split("?")[0]} : ${(json.errors ?? []).map(e => e.detail ?? e.title).join(" ; ")}`);
  return json;
}
export const get = (path) => request("GET", path);
