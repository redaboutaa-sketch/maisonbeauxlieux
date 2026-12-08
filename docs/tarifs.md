# Grille tarifaire — décembre 2026

Source : `MBL_Grille_tarifaire.pdf` (2 pages), conservé sur le serveur dans `docs/tarifs/MBL_Grille_tarifaire.pdf` (hors Git).
La grille a d'abord été saisie à partir de la transcription du cadrage. Le 08/12/2026, les 42 montants, les durées (4 h, 7 h), les horaires et les validités proposées ont été comparés au PDF : tout est identique.

Le PDF annonce aussi un accès autonome par serrure connectée, un accès 7 j/7 et un paiement à la réservation. Ces points ne sont pas en place : ils ne sont pas affichés sur le site ni dans l'application.

## Une seule source de prix

| Donnée | Emplacement | Lue par |
|---|---|---|
| Prix TTC (1 h, demi-journée, journée, packs 10/30/60/90 h) | `spaces` (colonnes existantes, décimales exactes) | site, application, devis, administration |
| Durées des formules, horaires, offre horaire, marges | `agenda_policies` (règles de chaque espace) | calcul serveur `assessRental`, disponibilités |
| Versions de grille (brouillon, active, archivée), date d'effet, état précédent | `tarif_grids` (module `tarif`, migration additive) | outil de bascule, `/api/tarifs`, `meta` de l'application |

- Le site (`/tarifs`, `/espaces`, fiches, FAQ, données structurées) et l'application lisent tous deux `/api/tarifs` ou le catalogue de l'application. Ces deux sources sont construites par la même fonction `catalog()`.
- Aucun prix n'est intégré dans l'application. Une nouvelle grille ne demande donc pas de recompiler le binaire mobile.
- Le montant est toujours calculé par le serveur. Le devis porte une empreinte qui couvre le prix. Si cette empreinte a changé à l'envoi, la demande est refusée avec le code 409 « actualisez ». L'application affiche alors le nouveau montant et redemande l'accord du client.
- La version servie est exposée par `GET /api/tarifs` (`version`, `fingerprint`) et dans `GET /api/coworking/meta` (`tarif`). L'empreinte change aussi après une modification faite dans l'administration.

## Règles posées par la grille

| | Avant | Après activation |
|---|---|---|
| Horaires | lun.–sam. 9 h–20 h, dimanche sur rendez-vous | lun.–sam. 8 h–20 h, dimanche 9 h–18 h |
| Marges de 15 min avant et après chaque client | comptées dans les horaires (créneaux de 9 h 15 à 19 h 45) | comptées **entre deux occupations seulement** (décision du 07/12/2026). Les horaires sont ceux du client |
| Demi-journée / journée | 4 h / 8 h | 4 h / **7 h** consécutives |
| Tarif horaire | non publié (« à confirmer ») | publié : 1 h minimum, puis par 30 min. C'est la règle validée le 29/11, inchangée |
| Supplément le week-end | aucun | aucun |
| Capacité, délai de 2 h, débuts par 15 min | conservés | conservés |

Aucune « optimisation » tarifaire n'est appliquée : 5 h à l'heure coûtent 5 × le tarif horaire, jamais « 4 h + 1 h ». Une demande de 6 h n'est jamais transformée en journée.

## Packs

- Montants approuvés : tarif horaire × volume, sans remise supplémentaire.
- Validités 30 / 60 / 90 / 120 jours (formules Découverte, Business, Expert, Premium) : **proposées, à confirmer**. Elles sont enregistrées dans la grille avec le statut `proposed` et **ne sont pas appliquées**.
- La règle en vigueur reste celle de 12 mois calendaires (`FORFAIT_VALIDITY_FROM`). C'est elle qu'affichent le site et l'application.
- Les packs déjà achetés gardent leur montant, leur solde, leur espace et leur échéance.

## Offre de lancement

À l'activation, le contenu `navigation.offre_lancement` passe à `masquee`. Effets :
- le lien disparaît du menu ;
- la page `/offre-lancement` indique que l'offre est terminée ;
- la page est retirée du plan du site ;
- un nouveau devis avec `offre=lancement` est refusé.

Une demande déjà reçue avec l'offre reste traitée par l'équipe.

## Activation (une seule commande, rejouable)

À lancer sur la base de production, au moment de la bascule, après une sauvegarde.

L'image de production ne contient ni `script/` ni `tsx`. On utilise donc l'étape de construction du **même commit**, branchée sur le réseau de la base et avec les variables de production (lues depuis le fichier d'environnement, jamais affichées) :

```bash
docker build -q --target build -t maisonbeauxlieux-outils:<sha> .
docker run --rm --network <réseau de la base> --env-file <prod.env> -e NODE_ENV=production maisonbeauxlieux-outils:<sha> npx tsx script/tarif-grid.ts simuler
```

La migration `migrations/tarif/0000_tarif_grids.sql` (création de table uniquement) s'applique avant, comme les précédentes : `psql --single-transaction`.

Commandes, dans l'ordre (ici sous leur forme `npm`) :

```bash
npm run tarifs:grille -- simuler                     # ancien → nouveau, 42 prix, règles, contenus (aucune écriture)
npm run tarifs:grille -- brouillon                   # enregistre la grille en brouillon (rejouable)
npm run tarifs:grille -- activer --effet AAAA-MM-JJ --confirmer 2026-12-grille-pdf
npm run tarifs:grille -- etat                        # version servie
```

- La date d'effet est obligatoire. Elle n'est jamais déduite automatiquement, et une date future est refusée : on active le jour même.
- L'activation se fait en une seule transaction, avec les verrous des six espaces. Une seule grille peut être active (index unique).
- Relancer l'activation ne fait aucune nouvelle écriture.
- Un espace manquant, ou sans règles, bloque toute l'activation : aucun prix n'est attribué à un autre espace.
- Après l'activation, vérifier :
  - `GET /api/tarifs` et `GET https://app…/api/coworking/meta` : même `version` et même `fingerprint` ;
  - `/tarifs` ;
  - la fiche d'un espace ;
  - le récapitulatif dans l'application.

## Retour arrière ciblé

```bash
npm run tarifs:grille -- annuler --version 2026-12-grille-pdf --motif "…" --confirmer 2026-12-grille-pdf
```

- Remet les prix, les règles et les contenus d'avant l'activation, mais seulement là où la grille est encore en place.
- Une valeur modifiée depuis dans l'administration est conservée et signalée.
- Ne touche jamais aux demandes, réservations, packs ni paiements : chacun garde son instantané de prix.

## Recette

`npm run tarifs:check` exécute 14 groupes de contrôles sur une base jetable, sans e-mail ni paiement. Ils couvrent :
- les 42 montants ;
- les durées de 4 h et 7 h ;
- le week-end ;
- les horaires : dimanche 11 h–18 h accepté, 12 h–19 h refusé ;
- les marges entre clients ;
- la granularité ;
- un prix envoyé par le client, qui est refusé ;
- un devis périmé ;
- les packs historiques ;
- les validités proposées, non appliquées ;
- l'offre de lancement ;
- l'administration ;
- les activations simultanées et la relance ;
- le retour arrière.
