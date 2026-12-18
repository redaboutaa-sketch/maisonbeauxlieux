# iOS : compilation, signature et TestFlight avec GitHub Actions

Workflow : `.github/workflows/ios-testflight.yml`. Il ne nécessite pas de Mac local. Il remplace Codemagic comme chaîne principale ; `codemagic.yaml` est conservé tel quel, en solution de repli.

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
Signature **automatique** par Xcode avec la clé API App Store Connect (`-allowProvisioningUpdates -authenticationKey…`). Xcode crée ou réutilise le certificat Apple Distribution géré par Apple (cloud) et le profil App Store de `com.maisonbeauxlieux.coworking`. Aucun certificat n'est stocké dans le dépôt, et aucun certificat existant n'est révoqué.

Si Apple refuse la signature cloud pour une clé « App Manager » (« Cloud signing permission error »), il faut l'une des deux interventions humaines suivantes :
1. Dans App Store Connect › Utilisateurs et accès › Intégrations, créer une clé **Admin** et remplacer les secrets `APP_STORE_CONNECT_KEY_ID` et `APP_STORE_CONNECT_PRIVATE_KEY`.
2. Ou fournir un certificat Apple Distribution `.p12` et son mot de passe dans deux nouveaux secrets ; le workflow l'importera dans un trousseau temporaire.

## Lancer un envoi TestFlight
1. Actions › **iOS — TestFlight** › Run workflow, sur la branche voulue.
2. Cocher **upload**. Laisser « internal_only » coché : la build est alors réservée aux testeurs internes et ne peut pas être soumise à App Review.
3. Numéro de build : laisser vide pour « numéro d'exécution + 100 », ou saisir un nombre supérieur aux builds déjà envoyées.
4. Le résumé de l'exécution indique la version, la build, la signature, l'envoi et l'état du traitement Apple (`VALID` attendu).

## Liens universels
L'application revendique `applinks:app.maisonbeauxlieux.com` : c'est le seul domaine utilisé, et `app.maisonbeaulieux.com` n'existe pas.

Le serveur publie `/.well-known/apple-app-site-association` seulement si `COWORKING_IOS_APP_ID` est défini (`server/coworking/host.ts`) :
- valeur attendue : `M3XYQ25XL6.com.maisonbeauxlieux.coworking` ;
- à ajouter dans l'environnement de production, puis recréer le conteneur de l'application, **sur accord de la direction** ;
- réponse attendue : 200 en HTTPS, sans redirection, `Content-Type: application/json`.

Tant que ce fichier n'est pas publié, le retour après paiement passe par le bouton « Revenir dans l'application » (schéma `maisonbeauxlieux://`).
