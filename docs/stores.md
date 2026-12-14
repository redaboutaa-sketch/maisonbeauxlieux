# Publication App Store et Google Play — kit préparé (rien n’est soumis)

> **iOS** : la chaîne de publication (Codemagic), la fiche App Store et la confidentialité à jour sont dans `docs/ios/README.md`. Les éléments iOS ci-dessous sont remplacés par ce document.

Captures : `script/store-screenshots.mjs` génère 7 écrans au format Google Play (1080×1920) et iPhone 6,9 pouces (1320×2868), sur un serveur de test à données fictives :
- bienvenue ;
- accueil ;
- fiche ;
- créneau ;
- disponibilités ;
- réservations ;
- forfaits.

**À relancer quand les vraies photos des espaces seront en ligne** : aujourd’hui, tous les espaces partagent le visuel par défaut.

## Fiche Google Play
- **Nom (30 max)** : Maison Beauxlieux
- **Description courte (80 max)** : Réservez votre cabine ou salle beauté à Vendeville, près de Lille.
- **Description complète** :
  > Maison Beauxlieux est un lieu de coworking dédié aux professionnels de la beauté et du bien-être à Vendeville, près de Lille.
  >
  > Avec l’application :
  > • consultez les espaces, leurs équipements et leurs tarifs ;
  > • trouvez un créneau disponible à la demi-journée, à la journée ou à l’heure ;
  > • envoyez votre demande de réservation : l’équipe la confirme et vous répondez à ses propositions ;
  > • retrouvez vos réservations, vos échanges avec l’équipe et vos forfaits d’heures ;
  > • ajoutez une réservation confirmée à votre agenda.
  >
  > Votre compte est le même que sur maisonbeauxlieux.com. Après confirmation par l’équipe, vous pouvez régler votre réservation en ligne (paiement sécurisé par Stripe) et acheter vos packs d’heures.
- **Catégorie** : Entreprise (à confirmer ; alternative : Beauté).
- **Coordonnées** : e-mail et téléphone publics du site ; politique de confidentialité `https://maisonbeauxlieux.com/confidentialite#application` (section à publier, branche `docs/confidentialite-app`).

### Sécurité des données (formulaire Data safety)
| Donnée | Collectée | Partagée | Finalité | Facultative |
|---|---|---|---|---|
| Nom | oui | non | fonctionnement de l’app, gestion du compte | non |
| Adresse e-mail | oui | non | fonctionnement, gestion du compte, communications de service | non |
| Numéro de téléphone | oui | non | fonctionnement (joindre le client au sujet d’une demande) | oui à l’inscription, requis pour une demande |
| Messages (échanges avec l’équipe) | oui | non | fonctionnement de l’app | oui |
| Autre contenu (activité prévue, besoins) | oui | non | fonctionnement de l’app | partiellement |
| Identifiants de l’appareil, localisation, contacts, photos, données financières | **non** | — | — | — |

Autres réponses :
- données chiffrées en transit (HTTPS) : oui ;
- suppression possible : oui (Compte › Supprimer mon compte, ou e-mail) ;
- aucune publicité, aucun SDK d’analyse ni de publicité.

## Fiche App Store
- **Nom (30)** : Maison Beauxlieux
- **Sous-titre (30)** : Réservez votre espace beauté
- **Texte promotionnel** : Cabines et salles équipées pour les pros de la beauté, près de Lille.
- **Description** : identique à Google Play.
- **Mots-clés (100)** : coworking,beauté,cabine,esthétique,location,salle,bien-être,Lille,Vendeville,réservation
- **Catégorie** : Économie et entreprise (secondaire : Style de vie).
- **Classification** : 4+.
- **URL d’assistance** : `https://maisonbeauxlieux.com/contact`.
- **URL de confidentialité** : `https://maisonbeauxlieux.com/confidentialite#application`.

### Confidentialité (App Privacy)
- **Coordonnées** (nom, e-mail, téléphone) : liées à l’identité, pour la fonctionnalité de l’app ; pas de suivi.
- **Contenu utilisateur** (messages, assistance) : lié à l’identité, pour la fonctionnalité ; pas de suivi.
- **Identifiants** (identifiant de compte) : lié à l’identité, pour la fonctionnalité ; pas de suivi.
- **Suivi (ATT)** : aucun.

## Compte de revue
Apple et Google demandent un compte pour tester l’application. Il doit exister **en production** et ne doit déclencher aucune réservation réelle.

Proposition, à valider : un compte dédié `revue-app@…` (adresse de la Maison), sans forfait. Dans les notes de revue, indiquer :
> les demandes envoyées sont étudiées par l’équipe ; aucune n’est confirmée automatiquement.

**Non créé** : la création d’un compte en production demande votre accord.

## Points requis par les stores, déjà présents dans l’app
- Suppression du compte effective depuis l’app (immédiate, mot de passe requis) : Compte › Supprimer mon compte.
- Fonctions au-delà d’une vitrine : recherche de disponibilités, demandes, suivi, messagerie, forfaits, agenda.
- Paiement des services physiques (location d’espaces, packs d’heures) par Stripe Checkout, sans achat intégré : conforme aux règles Apple 3.1.3(e) et Google Play pour les biens et services physiques.
- Contenu local : le bundle est intégré à l’app, sans simple `server.url`.

## Ce qu’il vous reste à fournir ou décider
1. **Comptes développeur** :
   - Google Play Console : 25 $, une fois ;
   - Apple Developer Program : 99 $ par an.
2. **Signature Android** : la clé d’envoi est à créer et conserver par la Maison. Je peux la générer sur le serveur et la ranger hors Git, avec votre accord.
3. **iPhone** : un Mac avec Xcode, et un identifiant d’équipe Apple pour les liens universels.
4. **Logo haute définition**, d’au moins 1024 px, pour les icônes des stores.
5. **Vraies photos des espaces** dans l’administration, puis nouvelles captures.
6. **Publication de la section confidentialité** du site.
7. **Compte de revue** en production.
