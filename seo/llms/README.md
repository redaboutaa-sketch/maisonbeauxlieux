# llms.txt — maisonbeauxlieux.com

`/llms.txt` présente le site aux agents qui consultent ce format (proposition https://llmstxt.org/) : un titre, une
présentation, puis une sélection commentée de pages publiques. Complément documentaire expérimental : ni facteur de
classement, ni garantie de citation, ni correction d'indexation. Google indique ne pas utiliser ces fichiers pour
ses résultats de recherche, y compris génératifs.

## Fichiers

- `server/llms.ts` : **source unique**. `buildLlmsTxt()` porte le texte éditorial et les liens fixes ; `llmsTxt()`
  ajoute les fiches espaces et met le résultat en cache une heure.
- `server/seo.ts` : route `GET /llms.txt` (`text/plain; charset=utf-8`, `Cache-Control: public, max-age=3600`).
- `script/verify-llms.ts` : contrôle hors ligne (`npm run llms:check`) du format, du périmètre et du repli.
- `seo/llms/sources.md` : correspondance affirmation → page publique et date de vérification (interne).

## Ce qui vient de la base, et pourquoi

Uniquement le **nom affiché** et le **slug** des espaces actifs, par `storage.getSpaces()` — la lecture du sitemap et
des pages. Les noms sont gérés dans l'administration et ne correspondent pas aux slugs historiques (la fiche
`/espaces/espace-prestige` s'intitule « Espace Signature ») : les saisir une seconde fois à la main créerait un écart
au premier renommage. Une lecture par heure au plus, jamais à chaque requête ; si la base ne répond pas, la dernière
version valide est servie, et à défaut le fichier sans les fiches. Aucun prix, horaire, capacité, session, coordonnée
ni texte du CMS n'est lu.

## Règles de rédaction

- Décrire le site, sans injonction adressée au lecteur.
- Location d'espaces et formations présentées comme deux offres distinctes.
- Qualiopi : seulement la mention du pied de page (« Titulaire du certificat : TECH FORMATION NORD — actions de
  formation »), rattachée aux formations. Jamais « formation certifiée Qualiopi », jamais de financement acquis
  (`seo/kb/brand-ssot.md`).
- Aucun tarif, taxe (HT/TTC), horaire, capacité, date de session ni adresse : renvoyer vers la page.
- Jamais d'écran privé (`PRIVATE_PAGES`), d'API ni d'offre temporaire (`/offre-lancement`).
- Les formations ne sont pas listées une à une : le catalogue et le calendrier y mènent (fichier court).
- Pas de `llms-full.txt`, pas de versions `.md`, pas d'ajout au sitemap, aucune règle robots modifiée.
  `/mcp-context.json` est inchangé.

## Entretien

- Un espace ajouté, renommé ou désactivé dans l'administration est repris dans l'heure, sans commit ni déploiement.
- Une page fixe ajoutée ou supprimée : corriger `buildLlmsTxt()` et `sources.md` dans une PR dédiée.
- Contrôle quotidien du serveur (`tfn-seo-daily`, sans LLM) : disponibilité, type de contenu et format de
  `/llms.txt`. Contrôle hebdomadaire (`tfn-seo-weekly`) : chaque lien répond 200, sans redirection ni noindex. Un
  échec réseau ne modifie rien : il est signalé.
- Aucune réécriture automatique : une évolution éditoriale ou juridique ambiguë reste à valider.

## Vérification manuelle

```bash
npm run llms:check && npm run check
curl -sSI https://maisonbeauxlieux.com/llms.txt      # 200, text/plain; charset=utf-8, aucun Set-Cookie
curl -sS https://maisonbeauxlieux.com/llms.txt | head
```
