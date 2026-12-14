# Paiement en ligne Stripe — configuration et exploitation

Périmètre V1 :
- paiement ponctuel par Stripe Checkout hébergé, pour une location acceptée par l'équipe et pour l'achat d'un pack d'heures ;
- pas d'abonnement, pas de carte enregistrée, pas de Stripe Connect ;
- aucun formulaire de carte ni aucune donnée de carte chez Maison Beauxlieux.

Le compte Stripe existe déjà : n'en créez pas d'autre. Aucune clé n'est installée par défaut. Tant que la configuration est absente ou incohérente, le paiement en ligne reste fermé, et le site comme l'application fonctionnent comme avant.

## 1. Fonctionnement

| Étape | Où | Effet |
|---|---|---|
| Le client envoie une demande | site ou application | aucun paiement |
| L'équipe choisit « Accepter sous réserve du paiement en ligne » | Administration › Planning (fiche) ou dossier | créneau revérifié, puis **option** exclusive (occupation du planning, même contrôle de chevauchement que les réservations), commande « à payer » |
| Le client clique « Payer et confirmer » | site (Mon compte) ou application (Réservations) | le serveur crée une session Checkout payable 30 min ; l'option est prolongée pour couvrir toute la session |
| Stripe confirme le paiement | webhook | le serveur relit la session chez Stripe, contrôle le montant, la devise et la référence, puis confirme la réservation une seule fois et notifie le client par la file d'e-mails existante |
| Aucun paiement avant l'échéance de l'option | réconciliation (toutes les 5 min) | libération seulement quand aucune session ne peut encore être payée ; la demande repasse « En étude » |

Une proposition de créneau peut aussi être marquée « à régler en ligne ». Quand le client l'accepte, elle devient une option avec paiement attendu.

**Packs d'heures** : la vente est fermée par défaut, par le réglage de direction « Packs d'heures (non validée, désactivée) » (Administration › Plus › Équipe et accès).
- Tant que les validités du PDF (30, 60, 90 et 120 jours) ne sont pas confirmées, la validité appliquée est la règle de 12 mois en vigueur (`FORFAIT_VALIDITY_FROM`).
- Activer ce réglage revient à confirmer cette validité.
- Le pack est attribué une seule fois, après le paiement vérifié, avec sa date d'achat, son échéance et un mouvement au registre.

**Un pack déjà acheté** continue de se débiter à la confirmation d'une réservation, sans paiement Stripe.

États suivis séparément pour chaque commande :
- paiement : à payer, payé, expiré, option retirée, incohérent ;
- réalisation : en attente, réalisée, option libérée, à reprendre ;
- remboursement : aucun, en cours, abouti, en échec.

## 2. Variables

Modèle sans valeur : `deploy/payments.env.example`.

| Variable | Rôle |
|---|---|
| `PAYMENTS_ENABLED` | `true` ouvre les **nouveaux** paiements. `false` les ferme, mais le webhook et la réconciliation continuent de traiter les paiements déjà ouverts ou reçus. |
| `STRIPE_ENV` | `test` ou `live`. La clé doit correspondre à cet environnement, sinon le paiement reste fermé. |
| `STRIPE_SECRET_KEY` | Clé serveur. Une clé restreinte `rk_test_…` / `rk_live_…` est recommandée, avec la permission **Checkout Sessions : écriture** (création, lecture, expiration). |
| `STRIPE_WEBHOOK_SECRET` | Secret de signature `whsec_…` propre à **un** endpoint et à **un** environnement. |
| `STRIPE_PAYMENT_METHOD_CONFIGURATION` | Optionnel (`pmc_…`) : configuration de moyens de paiement réservée à la carte et aux portefeuilles (Apple Pay, Google Pay). |
| `PAYMENTS_LIVE_APPROVED` | `true` seulement lors de la bascule réelle demandée par le propriétaire. Sans cette valeur, `STRIPE_ENV=live` reste fermé. |
| `APP_PUBLIC_URL`, `SITE_PUBLIC_URL` | Domaines de retour autorisés. Valeurs par défaut : `https://app.maisonbeauxlieux.com` et `https://maisonbeauxlieux.com`. |
| `PAYMENT_CHECKOUT_MINUTES` | Durée d'une session payable. Défaut 30 ; bornée à 30–1440 (limites documentées de `expires_at`). |
| `PAYMENT_HOLD_HOURS` | Durée maximale de l'option après acceptation. Défaut 24 ; bornée à 1–72. |

Aucune clé publiable n'est nécessaire : la redirection vers Checkout ne charge pas Stripe.js.

### Renseigner les secrets sans les publier

Les fichiers sont lus par Docker Compose, en option (`required: false`) :
- recette : `/opt/maisonbeauxlieux/env/payments-preprod.env` ;
- production : `/opt/maisonbeauxlieux/env/payments-prod.env`.

Ils restent hors du dépôt, accessibles seulement à root. Saisissez les valeurs **localement sur le serveur**, jamais dans un chat ni un ticket. `read -s` n'affiche pas la saisie et ne l'écrit pas dans l'historique :

```bash
F=/opt/maisonbeauxlieux/env/payments-preprod.env
sudo install -m 600 -o root -g root /dev/null "$F"
sudo sh -c "grep -v '^STRIPE_SECRET_KEY=\|^STRIPE_WEBHOOK_SECRET=' deploy/payments.env.example > $F"   # modèle sans les deux secrets
read -rsp "Clé Stripe (test) : " K; echo; printf 'STRIPE_SECRET_KEY=%s\n' "$K" | sudo tee -a "$F" >/dev/null; unset K
read -rsp "Secret du webhook (test) : " W; echo; printf 'STRIPE_WEBHOOK_SECRET=%s\n' "$W" | sudo tee -a "$F" >/dev/null; unset W
sudo chmod 600 "$F"
```

Ne lancez aucune commande qui affiche ce fichier ou l'environnement complet (`cat`, `env`, `docker inspect`). Pour vérifier la configuration, utilisez seulement le diagnostic (§ 7), qui indique la présence et non la valeur.

## 3. Recharger uniquement le service concerné

Un `env_file` modifié n'est pris en compte qu'en recréant le conteneur. Recréez seulement celui de Maison Beauxlieux, sans toucher aux autres sites ni à Traefik :

```bash
cd /opt/maisonbeauxlieux/repo
APP_TAG=<image actuelle> docker compose -f deploy/compose.yml --env-file /opt/maisonbeauxlieux/env/compose.env up -d --no-deps --force-recreate app-preprod
# production, sur demande seulement : même commande avec app-prod
```

## 4. Webhook à déclarer dans Stripe

| | Recette (mode test) | Production (live, à la bascule) |
|---|---|---|
| URL | `https://<hôte de préproduction>/api/payments/stripe/webhook`. L'hôte est donné dans le suivi local et n'est pas publié ici. | `https://maisonbeauxlieux.com/api/payments/stripe/webhook` |
| Mode | Test (ou sandbox du compte) | Live |
| Format d'événement | Snapshot (objet complet dans `data.object`) | Snapshot |
| Version d'API | `2026-11-18.endive`, celle du SDK `stripe` 23.2.0 utilisé par le serveur | identique |

Les deux domaines servent la même API. Déclarez **un seul** endpoint par environnement pour éviter les doublons, même s'ils seraient dédupliqués.

Événements à sélectionner : exactement ceux que traite le serveur, ni plus ni moins.

```
checkout.session.completed
checkout.session.async_payment_succeeded
checkout.session.async_payment_failed
checkout.session.expired
charge.refunded
refund.created
refund.updated
refund.failed
```

La route est publique mais chaque requête est authentifiée par sa signature, vérifiée sur le corps brut avec `STRIPE_WEBHOOK_SECRET`. En préproduction, une règle Traefik dédiée à ce seul chemin (POST) n'applique pas l'authentification HTTP de la préproduction : Stripe ne peut pas la fournir.

Comportement à la réception :
- Un événement est enregistré (dédupliqué par son identifiant) **avant** la réponse 200. Si la base est indisponible, la réponse est 500 et Stripe renvoie l'événement.
- Un événement de l'autre environnement (live reçu en recette, ou l'inverse) est enregistré comme ignoré : aucun droit n'est attribué.
- Un événement sans référence Maison Beauxlieux, par exemple d'un autre projet du même compte, est ignoré proprement, avec une réponse 200.

**Secret du Dashboard ou secret de la CLI.**
- Le secret d'un endpoint déclaré dans le Dashboard (Développeurs › Webhooks) est permanent et propre à cet endpoint.
- `stripe listen --forward-to …` affiche un **autre** secret, valable seulement pour cette écoute locale.
- Ne mélangez jamais les deux : le secret installé sur le serveur est celui de l'endpoint déclaré pour ce serveur.

## 5. Moyens de paiement

V1 : carte bancaire et portefeuilles compatibles (Apple Pay, Google Pay) affichés par Checkout.

Les moyens à confirmation différée (prélèvement SEPA, virement…) ne conviennent pas à des créneaux en nombre limité. Ils ne doivent pas être proposés. Deux réglages au choix :
- dans le Dashboard, n'activer que les cartes et portefeuilles ;
- ou créer une configuration de moyens de paiement limitée à ceux-ci et la renseigner dans `STRIPE_PAYMENT_METHOD_CONFIGURATION`.

Le code ne fige aucune liste. Par sécurité, une session terminée mais non payée (moyen différé) ne confirme rien : la commande est signalée à l'équipe.

## 6. Retours et domaines autorisés

| Origine du paiement | Retour après paiement | Retour après abandon |
|---|---|---|
| Site | `https://maisonbeauxlieux.com/paiement/retour?commande=<id>` | même adresse, avec `&abandon=1` |
| Application (web ou installée) | `https://app.maisonbeauxlieux.com/paiement/retour?commande=<id>` | même adresse, avec `&abandon=1` |

La page de retour ne prouve rien. Elle demande au serveur l'état de la commande ; le serveur relit Stripe si nécessaire. Elle affiche « Paiement confirmé », « Vérification en cours » (rafraîchie au plus 20 fois) ou « Paiement non effectué ».

Seul le titulaire connecté voit sa commande. Connaître un identifiant de session ne donne accès à rien.

Dans l'application installée, la page Stripe s'ouvre dans le navigateur du système. Le retour HTTPS peut ouvrir la version web, où une reconnexion peut être demandée. La réservation ou le pack est de toute façon finalisé par le webhook et visible dans le compte.

## 7. Recette (mode test) et diagnostic

Recette automatisée, sur une base jetable avec l'API Stripe **simulée**. Elle vérifie la logique du serveur, pas le compte Stripe :

```bash
npm run payments:check
```

Recette sur la préproduction avec le compte Stripe en mode test (base `mbl_demo`, comptes fictifs, e-mails capturés par Mailpit) :
1. Créez l'endpoint de test (§ 4), puis renseignez `payments-preprod.env` (§ 2) avec `STRIPE_ENV=test` et `PAYMENTS_ENABLED=false`.
2. Rechargez `app-preprod` (§ 3).
3. Lancez le diagnostic, puis vérifiez l'accès à Stripe en lecture seule :
   ```bash
   docker build -q --target build -t maisonbeauxlieux-outils:<sha> .
   docker run --rm --network maisonbeauxlieux_internal --env-file /opt/maisonbeauxlieux/env/preprod.env --env-file /opt/maisonbeauxlieux/env/preprod-demo.env \
     --env-file /opt/maisonbeauxlieux/env/payments-preprod.env maisonbeauxlieux-outils:<sha> npx tsx script/payments.ts diagnostic
   # puis la même commande avec : verifier-stripe
   ```
   Le diagnostic affiche la présence et non les valeurs. `verifier-stripe` fait un seul appel en lecture.
4. Passez `PAYMENTS_ENABLED=true` dans le fichier de recette, puis rechargez à nouveau.
5. Utilisez les cartes de test officielles Stripe : paiement accepté, refus, authentification 3-D Secure. Vérifiez chaque cas dans Administration › Paiements et dans le Dashboard en mode test.

Diagnostic des erreurs, sans divulguer de secret :

| Symptôme | Cause probable |
|---|---|
| Administration › Paiements : « STRIPE_SECRET_KEY ne correspond pas à l'environnement » | clé live en recette, ou l'inverse |
| Webhook en 400 dans le Dashboard | secret d'un autre endpoint, ou secret de la CLI |
| Webhook en 503 | clé ou secret absents du service rechargé |
| Webhook en 500 | base indisponible (Stripe renverra l'événement) |
| Commande « à reprendre » | paiement reçu mais réservation impossible (créneau repris entre-temps) : décision de l'équipe, éventuellement remboursement **dans Stripe** |

Si un événement n'a pas été reçu ou traité, utilisez le bouton « Relire Stripe (réconciliation) » dans Administration › Paiements, ou la commande `script/payments.ts reconcilier`. La réconciliation relit Stripe et réutilise la même finalisation ; elle ne crée jamais de paiement.

## 8. Remboursements et annulations

Aucune annulation gratuite ni aucun remboursement automatique n'est ajouté.
- En V1, un remboursement se fait **dans le Dashboard Stripe**.
- Le serveur en suit l'état (en cours, abouti, en échec) sans régression et l'affiche dans Paiements. Il ne modifie ni la réservation ni les heures d'un pack.
- L'annulation d'une réservation et la restitution d'heures restent des décisions de l'équipe, prises avec les outils existants.
- Rembourser un pack déjà en partie consommé se traite au cas par cas.

## 9. Bascule live (séparée, sur demande explicite seulement)

1. Dans le Dashboard live, vérifiez que le compte peut encaisser : activation terminée, paiements acceptés, virements configurés. Après installation de la clé, `verifier-stripe` doit indiquer `paiementsAcceptes: true`.
2. Créez une clé restreinte live et l'endpoint live (§ 4), puis notez son secret.
3. Renseignez `/opt/maisonbeauxlieux/env/payments-prod.env` (§ 2) :
   - `STRIPE_ENV=live`
   - `PAYMENTS_LIVE_APPROVED=true`
   - `PAYMENTS_ENABLED=false` dans un premier temps
4. Rechargez `app-prod` seul (§ 3). Contrôlez le diagnostic dans Administration › Paiements, l'URL du webhook (événement de test « Envoyer » depuis le Dashboard : réponse 200, événement ignoré proprement) et les domaines de retour.
5. Ouvrez les paiements : `PAYMENTS_ENABLED=true`, puis rechargez `app-prod`.

**Retour arrière** : `PAYMENTS_ENABLED=false`, puis rechargement de `app-prod`.
- Plus aucune nouvelle session n'est créée.
- Le webhook et la réconciliation continuent de traiter les paiements déjà ouverts ou reçus.
- Ne retirez pas les secrets et ne désactivez pas l'endpoint tant que des commandes restent ouvertes.
- Ne restaurez jamais une ancienne base : elle effacerait des transactions.

## 10. Règlement des réservations déjà confirmées (parcours A)

Une réservation confirmée directement par l'équipe peut être réglée en ligne. Ce parcours coexiste avec « Accepter sous réserve du paiement » (parcours B) et utilise la même intégration : commandes `payment_orders` de type `settlement`, mêmes sessions Checkout, même webhook, même réconciliation.

- **Activation** : réglage de la direction « Paiement en ligne des réservations confirmées » (Administration › Équipe et réglages). Il est désactivé par défaut, et `PAYMENTS_ENABLED` doit aussi être `true`.
- **Réservations antérieures** : toute réservation confirmée avant la dernière activation, sans trace de règlement, est « à vérifier ». Aucun bouton ne lui est proposé tant que l'équipe n'a pas, depuis la fiche planning › Paiement, soit enregistré le règlement reçu, soit ouvert le paiement en ligne, soit indiqué qu'aucun paiement n'est requis.
- **Montant** : le reste à régler est calculé par le serveur : montant validé du dossier − paiements en ligne reçus − règlements hors ligne. Le navigateur ne fournit jamais de montant.
- **Conditions du bouton** : réservation confirmée, liée à un compte client, créneau non terminé, ni forfait, ni dispense, ni remboursement, ni anomalie.
- **Après paiement** : la réservation reste « Confirmée » (aucune nouvelle occupation ni confirmation). Le règlement est enregistré, et un reçu est envoyé par e-mail une seule fois.
- **Annulation ou changement de montant** : la session ouverte est expirée chez Stripe puis la commande est annulée. Un paiement arrivé malgré tout est enregistré sans réactiver la réservation, et une alerte est envoyée à l'équipe.
- **Règlement hors ligne** : il ferme d'abord la session en ligne. Si le paiement en ligne est déjà passé, il prévaut et la saisie est refusée.
- **Lien de paiement** : l'e-mail mène à l'espace client (`/mon-compte?vue=messages&fil=…`), jamais à un lien Stripe figé.
- **Bilan en lecture seule** : `npx tsx script/payments.ts bilan-reservations`.
- **Retour arrière** : désactiver le réglage. Les règlements déjà reçus restent affichés et le webhook continue de les traiter.

## 11. Packs d'heures

- **Vente** : réglage général « Packs d'heures » (direction), plus un réglage par pack (`pack_sale_10h`, `30h`, `60h`, `90h`, ouverts par défaut). Les prix viennent des fiches des espaces. La validité appliquée est celle de la grille si elle est confirmée, sinon la règle en vigueur (12 mois calendaires à compter de l'achat, `FORFAIT_VALIDITY_FROM`). Une durée seulement « proposée » n'est jamais appliquée.
- **Où acheter** : page Tarifs, fiches des espaces, Mon compte › Mes packs d'heures, onglet Forfaits de l'application. Le montant est calculé par le serveur. Le crédit n'a lieu qu'après le paiement vérifié (webhook ou relecture de la session), une seule fois.
- **Utilisation** : dans « Demander un créneau » (site et application), « Utiliser mon pack d'heures » vérifie au dépôt le propriétaire, l'état, l'échéance, l'espace, la durée et le solde. Le débit a lieu à la confirmation par l'équipe, sous verrou. Aucune session Stripe n'est créée.
- **Restitution** : annulation avant le début, une seule fois.
- **Remboursement** (dans le Dashboard) : un pack intégralement remboursé et jamais utilisé est clôturé automatiquement. Un pack entamé ou partiellement remboursé reste en l'état et l'équipe est alertée ; la direction peut le clôturer dans Administration › Packs d'heures (motif tracé).
