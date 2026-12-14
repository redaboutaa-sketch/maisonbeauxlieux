# Application iOS — chaîne de publication (Codemagic, sans Mac)

Application : `apps/coworking` (React + Capacitor 9, bundle embarqué), même API et même base que le site.
Identifiant (Bundle ID) : **`com.maisonbeauxlieux.coworking`** — définitif, identique à Android, ne jamais le changer après la première publication.
Nom affiché : **Maison Beaux Lieux** · version initiale **1.0.0** · iPhone uniquement · iOS 16 minimum · Xcode 27.2 (Capacitor 9 exige Xcode 27+, Apple le SDK iOS 26+).

## 1. Apple Developer (une fois, par le titulaire du compte)
1. **Certificates, Identifiers & Profiles › Identifiers › +** : App IDs › App.
   - Bundle ID explicite : `com.maisonbeauxlieux.coworking`.
   - Capacité à cocher : **Associated Domains** (uniquement).
   - Ne pas cocher Push, Sign in with Apple, Apple Pay ni In-App Purchase : l'application n'en utilise pas. Apple Pay reste disponible sur la page Stripe, sans capacité côté application.
2. **Team ID** (10 caractères) : Membership details. Il sert au fichier des liens universels côté serveur. On le saisit dans la configuration du serveur, jamais dans Git.
3. **Certificats** : laisser Codemagic créer le certificat *Apple Distribution* et le profil *App Store*, avec la clé API ci-dessous.
   - Ne révoquer aucun certificat existant.
   - Une équipe a au plus 3 certificats de distribution : si la limite est atteinte, Codemagic peut importer un certificat existant au format .p12, chargé dans Codemagic et jamais dans Git.

## 2. App Store Connect
1. **Utilisateurs et accès › Intégrations › API App Store Connect** :
   - créer une clé « App Manager » ;
   - télécharger le `.p8`, une seule fois, et le garder hors de Git et hors du chat ;
   - noter le **Key ID** et l'**Issuer ID**.
2. **Apps › + › Nouvelle app** :
   - plateforme iOS ;
   - nom « Maison Beaux Lieux » ;
   - langue principale Français ;
   - Bundle ID `com.maisonbeauxlieux.coworking` ;
   - SKU `maisonbeauxlieux-ios` ;
   - noter l'**Apple ID** numérique de l'app (Informations sur l'app).
3. **TestFlight › Testeurs internes** : ajouter les membres de l'équipe.

## 3. Codemagic
1. Ajouter le dépôt GitHub existant. Codemagic lit `codemagic.yaml` à la racine.
2. **Teams › Integrations › Developer Portal** : connecter la clé API (fichier .p8, Key ID, Issuer ID) sous le nom **`Maison Beaux Lieux ASC`**. Ce nom est utilisé tel quel dans `codemagic.yaml`.
3. **Code signing identities** :
   - générer ou importer le certificat *Apple Distribution* ;
   - récupérer le profil *App Store* de `com.maisonbeauxlieux.coworking`.
4. **Environment variables**, groupe **`ios_appstore`** : `APP_STORE_APP_ID` = Apple ID numérique de l'app (non secret, mais gardé hors du dépôt).

| Variable / réglage | Où | Secret |
|---|---|---|
| Clé API App Store Connect (.p8), Key ID, Issuer ID | Codemagic › Integrations (`Maison Beaux Lieux ASC`) | oui |
| Certificat Apple Distribution, profil App Store | Codemagic › Code signing identities | oui |
| `APP_STORE_APP_ID` | Codemagic › groupe `ios_appstore` | non |
| Team ID | serveur : `COWORKING_IOS_APP_ID=<TEAMID>.com.maisonbeauxlieux.coworking` (env de production) | non |
| Clés Stripe | serveur uniquement — **jamais** dans l'application ni dans Codemagic | oui |

## 4. Workflows (`codemagic.yaml`)
| Workflow | Déclenchement | Ce qu'il fait | Publication |
|---|---|---|---|
| `ios-build-validation` | chaque pull request, ou manuel | TypeScript, bundle embarqué, `cap sync ios`, contrôles App Store (`script/ios-preflight.mjs`), compilation simulateur et archive non signée | aucune |
| `ios-testflight` | manuel, ou étiquette `ios-testflight-<n>` | idem, puis signature Distribution, numéro de build = dernier TestFlight + 1, IPA | TestFlight **interne** |
| `ios-appstore-release` | étiquette `ios-vX.Y.Z` sur le commit validé | version marketing = étiquette, IPA signée | envoi App Store Connect ; **soumission App Review manuelle** |

Les tests serveur (suites `script/verify-*.ts`) s'exécutent sur le serveur, car ils ont besoin d'une base PostgreSQL jetable dans Docker. Ils sont un préalable à toute fusion.

## 5. Publier
1. Fusionner la PR, puis déployer le serveur. L'application appelle l'API de production : les routes dont elle dépend, comme la suppression de compte, doivent être en ligne **avant** l'envoi en TestFlight.
2. Lancer `ios-testflight`, puis faire la recette sur iPhone réel : `livraison-ios-appstore/checklist-testflight.md`, hors dépôt.
3. Poser l'étiquette `ios-v1.0.0` sur le même commit, puis lancer `ios-appstore-release`.
4. Dans App Store Connect :
   - choisir la build et compléter la fiche, la confidentialité et la classification ;
   - indiquer le compte de revue ;
   - **Soumettre pour vérification**, en publication *manuelle* après acceptation.

## 6. Versions suivantes
- Correctif : étiquette `ios-v1.0.1`. Évolution : `ios-v1.1.0`. Le numéro de build s'incrémente automatiquement.
- Une modification qui ne concerne que le serveur ne demande pas de nouvelle version de l'application.
- Une modification de l'interface de l'application en demande une, car le bundle est embarqué.
- Toute nouvelle permission (caméra, notifications…) exige de mettre à jour `Info.plist`, `PrivacyInfo.xcprivacy`, le questionnaire de confidentialité et `script/ios-preflight.mjs`.

## 7. Liens universels et retour de paiement
- **Fichier des liens :** `https://app.maisonbeauxlieux.com/.well-known/apple-app-site-association`, servi par l'application.
  - Il n'est publié que si `COWORKING_IOS_APP_ID` a le format `TEAMID.bundle`.
  - Routes : `/paiement/*`, `/reservations*`, `/espaces/*`, `/forfaits*`, `/compte/*`.
- **Retour après Stripe :** Stripe Checkout s'ouvre dans Safari. Au retour, iOS peut laisser la page dans Safari, car les liens universels ne s'ouvrent pas toujours après une redirection. La page de retour propose alors **« Revenir dans l'application »** (`maisonbeauxlieux://paiement/retour?commande=…`).
- **Statut :** dans l'application, il est relu auprès du serveur au retour et à chaque reprise.
