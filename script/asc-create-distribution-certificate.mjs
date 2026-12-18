// Création unique d'un certificat Apple Distribution à partir d'une demande (CSR) dont la clé privée reste sur le serveur
// de l'exploitant. Lancé seulement par le workflow iOS (entrée « csr »), sur accord de la direction. Ne révoque rien.
// Écrit le certificat public (DER, base64) dans $RUNNER_TEMP/distribution.cer.b64 pour assemblage du .p12 hors GitHub.
//   ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH, CSR_B64 (CSR PEM encodé en base64)
import { writeFileSync } from "node:fs";
import { env, request } from "./asc-api.mjs";

const csr = Buffer.from(env("CSR_B64"), "base64").toString("utf8");
if (!/^-----BEGIN CERTIFICATE REQUEST-----/.test(csr.trim()) || /PRIVATE KEY/.test(csr)) throw new Error("CSR invalide (ou contenant une clé privée) : rien n'est envoyé.");
const { data: existing } = await request("GET", "/v1/certificates?filter[certificateType]=DISTRIBUTION&limit=200");
if (existing.length >= 2) throw new Error(`Déjà ${existing.length} certificats Apple Distribution : aucune création (ni révocation) automatique.`);
const { data } = await request("POST", "/v1/certificates", { data: { type: "certificates",
  attributes: { certificateType: "DISTRIBUTION", csrContent: csr.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "") } } });
writeFileSync(`${env("RUNNER_TEMP")}/distribution.cer.b64`, data.attributes.certificateContent + "\n");
console.log(`Certificat Apple Distribution créé : id ${data.id}, « ${data.attributes.displayName} », série ${data.attributes.serialNumber}, échéance ${data.attributes.expirationDate}`);
