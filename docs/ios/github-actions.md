# iOS : compilation, signature et TestFlight avec GitHub Actions

Workflow : `.github/workflows/ios-testflight.yml`. Il ne nécessite pas de Mac local. Il remplace Codemagic comme chaîne principale (premier envoi TestFlight réussi le 18/12/2026 : build 1.0 (113), traitement Apple VALID) ; `codemagic.yaml` est conservé tel quel, en solution de repli.

## Ce que fait le workflow
| Déclenchement | Job | Secrets | Résultat |
|---|---|---|---|
| Pull request touchant l'app iOS | `validate` | aucun | TypeScript, bundle embarqué, `cap sync ios`, contrôles App Store (`script/ios-preflight.mjs`), compilation simulateur non signée |
| Lancement manuel (Actions › iOS — TestFlight › Run workflow) | `validate` puis `testflight` | les 4 secrets ci-dessous, environnement `testflight` | archive signée, IPA App Store Connect ; envoi TestFlight seulement si « upload » est coché ; suivi du traitement Apple en lecture seule |

**Aucune publication sur push**, aucune soumission App Review, aucune publication App Store.

Protections :
- permissions GitHub `contents: read` ;
- environnement protégé `testflight`, limité aux branches `vps-migration`, `main` et `feature/ios-*` ;
- une seule exécution TestFlight à la fois (`concurrency: ios-testflight`, sans annulation) ;
- clé `.p8` écrite dans un fichier temporaire du runner (droits 600), jamais affichée, supprimée en fin de job ;
- Team ID du secret comparé à celui du projet.

Pour exiger une approbation humaine avant chaque signature : Settings › Environments › `testflight` › Required reviewers.

Runner `xcode-27` (macOS 27, Xcode 27.2, SDK iOS 27), gratuit pour un dépôt public. Capacitor 9 exige Xcode 27 ; Apple exige le SDK iOS 26 ou plus récent.

## Secrets (Settings › Secrets and variables › Actions)
| Secret | Contenu |
|---|---|
| `APPLE_TEAM_ID` | `M3XYQ25XL6` |
| `APP_STORE_CONNECT_ISSUER_ID` | Issuer ID de la clé API |
| `APP_STORE_CONNECT_KEY_ID` | Key ID de la clé « MBL-GitHub-CICD » |
| `APP_STORE_CONNECT_PRIVATE_KEY` | contenu du fichier `.p8` (texte PEM ou base64) |

## Signature
La clé API « App Manager » ne permet pas la signature gérée par Apple (« Cloud signing permission error »). Le compte n'a aucun appareil enregistré, donc pas de profil de développement possible. La chaîne utilise donc un **certificat Apple Distribution dédié** :
1. **Archive** signée localement (identité « - ») : les droits de l'app (Associated Domains) sont embarqués, et aucun profil n'est imposé aux paquets Swift de Capacitor.
2. **Export** signé manuellement avec le certificat Apple Distribution, importé dans un trousseau temporaire puis supprimé en fin de job.
3. **Profil** App Store « MBL App Store CI … » : réutilisé, ou créé par l'API App Store Connect (`script/asc-appstore-profile.mjs`).

| Secret supplémentaire | Contenu |
|---|---|
| `IOS_DIST_P12_BASE64` | certificat Apple Distribution et sa clé privée (.p12, base64) |
| `IOS_DIST_P12_PASSWORD` | mot de passe du .p12 |

### Certificat
- Créé le 18/12/2026, valable jusqu'au **18/12/2027**.
- La clé privée a été générée sur le serveur de l'exploitant (hors dépôt, droits 600) ; seule la demande de certificat (CSR) a été transmise à Apple, par l'entrée `csr` du workflow (job « Création du certificat », usage unique).
- Le workflow ne révoque jamais rien. Il refuse aussi d'en créer un nouveau s'il en existe déjà deux.

**Renouvellement**, avant l'échéance :
1. Générer une nouvelle clé et une CSR sur le serveur.
2. Lancer le workflow avec l'entrée `csr` (CSR en base64).
3. Assembler le .p12 avec le certificat rendu en artefact.
4. Remplacer les deux secrets.

## Lancer un envoi TestFlight
1. Actions › **iOS — TestFlight** › Run workflow, sur la branche voulue.
2. Cocher **upload** et choisir la **distribution** :
   - `testflight-interne` (défaut) : build réservée aux testeurs internes (`testFlightInternalTestingOnly = true`). Elle apparaît **grisée** dans App Store Connect › Distribution › Ajouter un build ;
   - `app-store` : build TestFlight **et** App Store (`testFlightInternalTestingOnly = false`), sélectionnable pour la version App Store. Le workflow vérifie `buildAudienceType = APP_STORE_ELIGIBLE`. La soumission App Review reste manuelle.
3. Numéro de build : laisser vide pour « numéro d'exécution + 100 », ou saisir un nombre supérieur aux builds déjà envoyées.
4. Le résumé de l'exécution indique la version, la build, la signature, l'envoi et l'état du traitement Apple (`VALID` attendu).

## Préparer une version App Store
Actions › **iOS — TestFlight** › Run workflow : renseigner **app_store_version** (ex. `1.0.1`) et **build_number** (build déjà envoyée, VALID et APP_STORE_ELIGIBLE). Le job « Préparation de la version App Store » (`script/asc-prepare-version.mjs`) :
- crée la version si elle n'existe pas, en publication **manuelle** ;
- y associe la build ;
- renseigne « Nouveautés » (fr-FR) depuis la section « Notes de version » de `docs/appstore/fiche-fr.md` ;
- contrôle la fiche (description, mots-clés, assistance, captures, copyright).

Aucune compilation. Soumission App Review seulement si **submit_review** est coché (accord explicite de la direction) : `script/asc-submit-review.mjs` vérifie l'état, la build, la publication manuelle et la présence des informations de revue, puis soumet. La mise en ligne reste manuelle après validation d'Apple.

## Liens universels
L'application revendique `applinks:app.maisonbeauxlieux.com` : c'est le seul domaine utilisé, et `app.maisonbeaulieux.com` n'existe pas.

Le serveur publie `/.well-known/apple-app-site-association` seulement si `COWORKING_IOS_APP_ID` est défini (`server/coworking/host.ts`) :
- valeur : `M3XYQ25XL6.com.maisonbeauxlieux.coworking`, ajoutée en production le 18/12/2026 avec l'accord de la direction ;
- réponse vérifiée : 200 en HTTPS, sans redirection, `Content-Type: application/json`, également servi par le CDN d'Apple (`app-site-association.cdn-apple.com`).

Le bouton « Revenir dans l'application » (schéma `maisonbeauxlieux://`) reste disponible en secours.
