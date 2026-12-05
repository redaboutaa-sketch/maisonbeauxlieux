# Application coworking Maison Beauxlieux (web, PWA, iPhone, Android)

**Statut :** version web connectée et recettée sur données fictives. Prévisualisation protégée disponible. **Rien n’est publié** : ni `app.maisonbeauxlieux.com`, ni DNS, ni stores. La production et la préproduction ne sont pas modifiées.

## 1. Diagnostic (audit du 5 décembre 2026)

| Élément | Constat |
|---|---|
| Dépôt | `redaboutaa-sketch/maisonbeauxlieux`, branche déployée `vps-migration`, copie de déploiement `/opt/maisonbeauxlieux/repo` (même dépôt que le site en ligne, image `maisonbeauxlieux:6e05279`). Aucun workflow GitHub. |
| Pile | Node 20 (image), Express 5, React 18 + Vite 7 (rendu serveur SEO du site), Drizzle ORM, PostgreSQL 16 (`mbl-db`, base `mbl_prod`). Médias : fichiers `client/public/images` et images saisies dans l’administration (contenu du site). |
| Hébergement | VPS Hostinger (IPv4 vérifiée 76.13.44.177, celle du domaine racine ; IPv6 présente sur le serveur mais non publiée dans le DNS). Traefik partagé (réseau `traefik-public`, Let’s Encrypt). DNS chez Hostinger (`dns-parking.com`), domaine racine : enregistrement A seulement, pas d’AAAA. |
| Administration | `/admin` du site, comptes `users.role = admin` (direction), rôles d’équipe `planning` / `accueil` (planning d’accueil), session `express-session` en base, cookie hôte `SameSite=Lax`, `Secure` en production, en-tête `X-Site-Request` contre la falsification de requête. |
| Moteur de réservation existant | **Déjà complet côté serveur** : demandes de location (`agenda_dossiers` + fils de messagerie), devis serveur avec empreinte, règles par espace (plages, marges 15/15 min, délai 2 h, pas de 15 min, durées 1 h+30 / 4 h / 8 h, dimanche sur rendez-vous), occupations (`agenda_occupations` : locations confirmées, formations, blocages, fermetures), verrous d’espace (`pg_advisory_xact_lock`), confirmation transactionnelle, propositions de créneau (72 h), forfaits d’heures (solde unique, débit à la confirmation, restitution, validité 12 mois), saisie téléphone/accueil, saisie rétroactive, état des e-mails et relance. |
| Paiement | Stripe présent mais désactivé (`ONLINE_PAYMENTS_ENABLED` faux, mode catalogue). Non touché. |
| Notifications | E-mails transactionnels (file `support_mail`, relance contrôlée). Pas de push. |
| Manquait pour l’application | recherche de disponibilités par jour, demandes rattachées au compte connecté, liste « mes réservations » du nouveau planning, favoris, export agenda, demande de suppression de compte, interface mobile, PWA, projets natifs. |

## 2. Architecture retenue

```
Site (SSR)  ─┐
Application ─┼──► API Express commune ──► PostgreSQL (une seule base, un seul planning)
Admin       ─┘    (mêmes règles : assessRental, checkSchedule, findConflicts, decideDossier, forfaits)
```

- **Même serveur, même image** : l’application est un bundle client distinct (`apps/coworking`, `npm run coworking:build` → `dist/coworking`) servi par le serveur existant :
  - `COWORKING_APP_HOSTS=app.maisonbeauxlieux.com` : cet hôte sert l’application à la racine ; le site vitrine n’y est jamais servi ; l’API et les photos (`/api`, `/images`) sont partagées ; `robots.txt` interdit l’indexation.
  - `COWORKING_APP_PATH=enabled` : prévisualisation sous `/app` (environnement protégé uniquement).
  - Sans ces variables : aucun changement pour le site.
- **Même origine** pour le web (pas de CORS, pas de sous-domaine `api.`). Cookie de session propre à chaque hôte (pas de cookie de domaine partagé avec l’administration). Même compte que le site.
- **Natif** : bundle local (Capacitor 9.1, `webDir` = `dist/coworking`), requêtes natives `CapacitorHttp` vers `https://app.maisonbeauxlieux.com` (cookie de session httpOnly dans le stockage natif, aucun secret dans le bundle), **pas de `server.url`**. Les origines des applications installées (`https://localhost` Android, `capacitor://localhost` iOS, réglables par `COWORKING_NATIVE_ORIGINS`) sont acceptées pour les écritures **uniquement sur l’hôte de l’application** ; le site et l’administration gardent leur contrôle d’origine strict.
- **Aucune seconde base**, aucune synchronisation périodique, aucune administration parallèle.

## 3. API ajoutée (`/api/coworking`, contrat v1, en-tête `X-Coworking-Api: 1`)

| Route | Accès | Rôle |
|---|---|---|
| `GET /meta` | public | version de contrat, réservation immédiate désactivée, paiement en ligne désactivé, coordonnées publiques |
| `GET /catalog` | public | espaces **actifs** de l’administration (id, slug, nom court, photo, surface, équipements, usages), formats et prix issus des règles, forfaits 10/30/60/90 h |
| `GET /availability?date&formula&minutes&space` | public, limité | débuts possibles par espace (heure de Paris) et prix serveur ; aucune identité ni détail d’occupation |
| `GET /me` | public | compte connecté ou `null` |
| `POST /requests` | compte | demande de location : identité reprise du compte, devis à empreinte, clé d’idempotence, **rattachée au compte** (`client_id`), provenance `channel=app`, souhait de forfait (aucun débit) |
| `GET /reservations`, `GET /reservations/:id` | compte (les siennes) | demandes et réservations du planning |
| `GET /reservations/:id/calendar.ics` | compte, confirmée | ajout ponctuel à l’agenda, `UID` stable |
| `GET/PUT/DELETE /favorites/:space` | compte | favoris (table `coworking_favorites`) |
| `GET /forfaits` | compte | solde unique, échéance, mouvements |
| `POST /account/deletion-request` | compte | demande tracée à l’équipe, aucun effacement automatique |
| `/.well-known/assetlinks.json`, `/.well-known/apple-app-site-association` | hôte de l’application | liens d’application, publiés seulement si `COWORKING_ANDROID_PACKAGE` + `COWORKING_ANDROID_CERT_SHA256` ou `COWORKING_IOS_APP_ID` sont fournis (404 sinon) |

Réutilisées telles quelles : `/api/support/claim` et `/reissue` (écran « Rattacher une demande faite sur le site »), `/api/auth/*`, `/api/agenda/rental/quote`, `/api/agenda/my/:id/proposal`, `/api/support/threads/:id` (+ `/reply`), `/api/contact`, `/api/users/me`.

Modifications additives du code existant : `createSupportThread` accepte `clientId` ; `submitAgenda` accepte une provenance (compte + `channel=app`) et renvoie `threadId` (retiré des réponses publiques du site) ; la fiche du planning affiche « Provenance : application » et le souhait de forfait.

## 4. Maquette → composants

Référence : `docs/maquettes/coworking/maquette-reference.webp` (document de conception, jamais affichée dans l’application).

| Zone de la maquette | Composant | Écart assumé |
|---|---|---|
| A · photo immersive, logo, accroche, 3 bénéfices, « Commencer », « Se connecter » | `screens/welcome.tsx` | logo officiel MB (la maquette montre un logo lotus « Coworking Beauty » qui n’existe pas dans les ressources) ; photo réelle du site ; affiché au premier lancement seulement |
| B · en-tête logo + compte, « Bonjour Claire », panneau 3 lignes, « Rechercher », « Nos espaces / Voir tout », cartes avec cœur, navigation basse 5 entrées | `screens/home.tsx`, `pickers.tsx`, `ui.tsx` | prénom du compte (accroche neutre sans connexion) ; tous les espaces actifs ; prix et unité du serveur ; sélecteurs réels (calendrier, « Tous les espaces », durées configurées) |
| C · photo, retour et favori sur la photo, titre serif, surface · usage, équipements, onglets Réserver/Détails, semaine, formats radio + prix, bouton brun | `screens/space.tsx` | équipements **réels** seulement (pas de « table de soin » ni « climatisation » non confirmées) ; mois/année et navigation au-delà de la semaine ; heures de début issues des règles ; « Demander ce créneau » au lieu de « Réserver maintenant » (validation par l’équipe) ; Journée Équilibre = 55 € (administration) et non 65 € |
| Écrans non montrés | résultats, récapitulatif, demande envoyée, réservations, détail, forfaits, compte, connexion, assistance, suppression | même vocabulaire graphique ; couleurs sémantiques conservées (succès, attente, erreur) |

Jetons : fond `#FBF3EE`, carte `#FFFCF8`, brun `#885A43` / `#613D2D`, texte `#231B17`, séparateur `#E9DDD5`. Titres « Playfair Display », interface « Plus Jakarta Sans » (polices du site, OFL, auto-hébergées). Contrastes calculés (WCAG) : texte sur fond 15,4:1, blanc sur brun 5,7:1, texte secondaire sur fond 6,0:1, badges succès/attente/erreur ≥ 5,2:1 (AA) ; bouton désactivé 2,6:1 (état inactif, exempté). Coques, heure 9:41 et barres système non reproduites ; zones sûres respectées.

## 5. Règles métier : trouvées et manquantes

Trouvées et appliquées (validées le 29–30/11/2026) : plages lun–sam 09:00–20:00, dimanche sur rendez-vous ; marges 15/15 min ; délai 2 h ; débuts par 15 min ; demi-journée 4 h, journée 8 h, à l’heure 1 h à 10 h 30 par 30 min **sans prix publié** (tarif à confirmer ou forfait) ; capacité 5 personnes au total (contrôlée par le serveur, non affichée) ; validation par l’équipe ; forfaits débités à la confirmation, 12 mois calendaires.

Encore à décider (paramètres absents, parcours de demande à l’équipe utilisé en attendant) :
1. Conditions d’annulation et de modification par le client (aujourd’hui : demande écrite à l’équipe, la réservation reste confirmée tant que l’équipe n’a pas validé).
2. Réservation immédiate (paramètre `instantBooking: false`, non exposé).
3. Éligibilité des forfaits entre espaces (aujourd’hui décidée par l’équipe à la confirmation).
4. Photos propres à chaque espace : les 6 espaces réels n’ont pas d’`image_url` ; la même photo générique s’affiche partout tant que l’administration n’en renseigne pas.
5. Logo officiel en haute définition (fichier actuel 717 px) pour les icônes des stores.
6. Notifications push (aucun service configuré) ; comptes développeur Apple et Google.

## 6. Commandes

```sh
npm run coworking:build        # bundle web/PWA (dist/coworking), distinct du site (npm run build)
npm run coworking:dev          # Vite sur :5174, API proxifiée vers :5000
npm run coworking:check        # recette serveur sur PostgreSQL jetable (15 groupes)
node script/browser-coworking.mjs <origine> <comptes.json> <captures> [/app]   # recette navigateur (40 contrôles)
```

L’image Docker construit les deux bundles (`Dockerfile` : `npm run build && npm run coworking:build`).

Variables (aucune valeur secrète dans le dépôt) : `COWORKING_APP_HOSTS`, `COWORKING_APP_PATH`, `COWORKING_DIST` (développement), `VITE_API_ORIGIN` (build natif uniquement).

## 7. Prévisualisation isolée (active)

- Deux hôtes protégés, définis hors Git dans `env/coworking-preview-hosts.env` : application (`MBL_CW_APP_HOST`) ; site et administration de la même base fictive (`MBL_CW_SITE_HOST`).
- Accès : identifiant et mot de passe de la préproduction. Comptes fictifs : `/opt/maisonbeauxlieux/secrets/coworking-preview-accounts.json` (600).
- Base PostgreSQL dédiée (`mbl-coworking-preview-db`, réseau interne), données fictives uniquement, **aucun e-mail** (`SUPPORT_MAIL_MODE=disabled`), `noindex`.
- Démarrage : `APP_TAG=coworking-<sha> docker compose -f deploy/coworking-preview/compose.yml --env-file /opt/maisonbeauxlieux/env/compose.env --env-file /opt/maisonbeauxlieux/env/coworking-preview-hosts.env up -d` puis `bash deploy/coworking-preview/seed.sh <dépôt> <comptes.json>`.
- Arrêt et suppression : même commande avec `down -v`.

## 8. Mise en production (préparée, non exécutée — accord explicite requis)

1. Fusion de la PR, `git pull --ff-only` dans `/opt/maisonbeauxlieux/repo`, image `maisonbeauxlieux:<sha>` ; diff applicatif nul avec l’image recettée.
2. Sauvegarde : `bash deploy/backup/backup-prod.sh`.
3. Migration additive (une table, aucune donnée existante modifiée) :
   ```sh
   sed 's/--> statement-breakpoint//' migrations/coworking/0000_coworking_favorites.sql | docker exec -i mbl-db psql -U mbl_admin -d mbl_prod -v ON_ERROR_STOP=1 --single-transaction
   ```
4. Nouvelle image **sans** activer l’hôte (comportement du site identique) : recréation de `app-preprod` puis `app-prod`, surveillance 45 × 1 s.
5. DNS (Hostinger, zone `maisonbeauxlieux.com`) :

   | Type | Nom | Cible | TTL | Raison |
   |---|---|---|---|---|
   | A | `app` | `76.13.44.177` | 3600 | IPv4 vérifiée du VPS qui sert déjà le site (Traefik) |

   Pas d’AAAA : le domaine racine n’en a pas et le service IPv6 de Traefik n’est pas vérifié. Aucun changement sur la racine, `www`, MX ni les autres sous-domaines.
6. Activation : `COWORKING_APP_HOSTS=app.maisonbeauxlieux.com` dans `env/prod.env` ; `MBL_PROD_RULE` complété par `|| Host(\`app.maisonbeauxlieux.com\`)` dans `env/compose.env` ; recréation de `app-prod`. Traefik obtient le certificat Let’s Encrypt (redirection HTTP→HTTPS déjà active sur l’entrée `websecure`).
7. Contrôles : `https://app.maisonbeauxlieux.com/` et une route profonde (`/espaces/espace-equilibre`) en 200, `robots.txt` = `Disallow`, `https://maisonbeauxlieux.com/` inchangé, certificat valide, connexion d’un compte interne désigné, aucune demande réelle créée.

**Retour arrière** : retirer l’hôte de `MBL_PROD_RULE` et `COWORKING_APP_HOSTS`, recréer `app-prod` (le site reste intact) ; ou `APP_TAG=6e05279` (la table `coworking_favorites` est ignorée par l’ancienne version). Les demandes déposées depuis l’application sont des demandes ordinaires du planning : elles restent visibles et traitées dans l’administration. Aucune restauration de sauvegarde.

**Bascule progressive** : le formulaire « Réserver un espace » du site reste inchangé. Un lien vers l’application pourra être ajouté après validation.

**Versions mobiles** : contrat `X-Coworking-Api` et `minClientVersion` dans `/meta`. Toute évolution incompatible passe par `/api/coworking/v2` (ou des champs additifs) ; les anciennes versions installées continuent d’appeler v1.

## 9. iPhone et Android (Capacitor 9.1.0)

- Sources : `apps/coworking/android`, `apps/coworking/ios` (Swift Package Manager), `apps/coworking/capacitor.config.ts`.
- Identifiant **à confirmer** avant publication : `com.maisonbeauxlieux.coworking`. Nom : « Maison Beauxlieux ».
- Permissions : Android `INTERNET` seulement ; aucune caméra, aucun contact, aucune localisation.
- Icônes et écrans de lancement générés depuis le logo officiel (`node script/coworking-native-assets.mjs`).
- Bouton retour Android → historique de l’application ; reprise → actualisation des données.
- Liens d’application : filtre Android `autoVerify` sur `https://app.maisonbeauxlieux.com` (`/reservations`, `/espaces`, `/forfaits`, `/compte`), fichier `ios/App/App/App.entitlements` (Associated Domains, à activer dans Xcode) ; ouverture traitée par `appUrlOpen` (origine de l’application uniquement). Fichiers de vérification servis dès que l’empreinte de signature Android et l’identifiant d’équipe Apple sont connus.

Construction (Node ≥ 24 pour la CLI Capacitor 9) :
```sh
VITE_API_ORIGIN=https://app.maisonbeauxlieux.com COWORKING_BUILD_VERSION=native npm run coworking:build
cd apps/coworking && npm ci && npx cap sync
npx cap open android   # Android Studio : Build > Generate Signed Bundle
npx cap open ios       # macOS + Xcode : Product > Archive (compte Apple Developer)
```

État réel :
- **Android : compilé** le 05/12/2026 (version a08ba82 ; bundle vérifié par `script/browser-coworking-native.mjs`, 8 contrôles) (APK de test signé avec une clé de débogage, `com.maisonbeauxlieux.coworking`, SDK 37, permission Internet seule), via `script/coworking-android-build.sh` dans un conteneur jetable (licence du SDK Android acceptée sur accord de la direction). **Non testé** sur émulateur ni appareil. Version Play Store : à signer avec la clé de publication de la Maison (Android Studio ou `bundleRelease`).
- **iOS : non compilé** (pas de macOS/Xcode). **Non testés** sur simulateur ni sur appareil. Le natif ne fonctionnera qu’une fois `app.maisonbeauxlieux.com` publié.

À préparer pour les stores (aucune soumission ni compte créé) :
- comptes Apple Developer et Google Play Console ;
- politique de confidentialité (URL du site) ;
- suppression de compte accessible (présente : Compte › Supprimer mon compte) ;
- compte de revue fictif ;
- déclarations de collecte : nom, e-mail, téléphone, demandes de location ; aucun SDK publicitaire ni analytique dans l’application ;
- captures d’écran ;
- logo haute définition.

## 10. Recette (preuves)

- `npm run coworking:check` — **15 groupes** :
  - catalogue ;
  - règles de disponibilité ;
  - changement d’heure ;
  - dépôt (connexion, CSRF, montant forgé, devis modifié, capacité) ;
  - double clic et nouvel essai réseau ;
  - autorisations entre comptes ;
  - visibilité dans l’administration ;
  - panne d’e-mail ;
  - **confirmation concurrente (une seule occupation)** ;
  - ICS ;
  - blocage et formation ;
  - **forfait : deux confirmations simultanées sans dépasser le solde, restitution unique** ;
  - favoris et suppression ;
  - rattachement d’une demande du site (référence + code personnel, compte à la même adresse, code à usage unique) ;
  - hôte dédié et liens d’application.
- Non-régression : `planning:check` 26/26, suites agenda, messagerie, avis et indicateurs vertes.
- `script/browser-coworking.mjs` — **40 contrôles, 0 erreur JavaScript**, sur serveur isolé et sur l’image de production :
  - écrans A, B et C ;
  - parcours complet jusqu’à « Demande envoyée » ;
  - visiteur sans compte ;
  - clavier (ouverture, Échap, retour du focus) ;
  - 375, 390, 768 et 1440 px sans défilement horizontal ;
  - hors ligne (coque en cache, aucune donnée d’API en cache, message explicite).
