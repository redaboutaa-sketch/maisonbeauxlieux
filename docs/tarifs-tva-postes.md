# Tarifs HT, TVA, Signature et postes d'Élégance (mission du 15/12/2026)

Code :
- `shared/vat.ts` : calcul HT, TVA et TTC, libellés ;
- `server/tarif/tax.ts` : régime en vigueur et taux de TVA ;
- `shared/tarif.ts` : `priceLabels`, `taxNotice` ;
- `server/agenda/dossiers.ts` : devis ;
- `server/agenda/rooms.ts` : postes et conflits ;
- `script/apply-space-corrections.ts` : correction des espaces.

Recette : `bash script/verify-support-isolated.sh --vat` (base jetable, Stripe simulé).

## Constat de l'audit

- La grille validée (`MBL_Grille_tarifaire.pdf`, 07/12/2026) indique « Tous les tarifs sont TTC ». Le catalogue (`spaces`), la grille publique (`/api/tarifs`), le site, l'application, les e-mails et les commandes Stripe (`terms.taxes = "TTC"`) suivent tous ce régime.
- Aucun taux de TVA, numéro de TVA intracommunautaire ni régime fiscal de la société exploitante (TFN SAS) n'est documenté dans le projet.
- Montant transmis à Stripe : montant validé en centimes, sans ajout de taxe. Une demande d'1 h dans Signature encaisse donc 20,00 €.
- Postes individuels : aucune gestion existante. Une location privatise la salle ; `capacity` compte des personnes, pas des postes.
- Signature (slug historique `espace-prestige`, 23 m², 20 €/h) portait 7 activités, dont Madérothérapie et Extensions de cils, et une description qui la nommait encore « Espace Prestige ». Les slugs `espace-signature` et `espace-prestige` sont croisés avec les noms : non modifiés, pour préserver les URL.

## Régime de taxe (source unique, désactivé par défaut)

Deux décisions de la direction, dans Équipe et accès › Décisions de la direction :

1. **Tarifs horaires HT** (`hourly_prices_ht`, désactivé).
2. **Taux de TVA** : aucun par défaut. Taux reconnus : 20 %, 10 %, 5,5 %, 2,1 %. La direction seule le fixe, avec un motif et une case de confirmation, et chaque changement est historisé.

Les tarifs horaires ne deviennent HT que si les deux sont réunis. Dans ce cas :
- le catalogue garde la valeur saisie (20,00), désormais lue comme HT ;
- chaque devis à l'heure ajoute la TVA **une seule fois**, arrondie au centime (demi-centime supérieur) : `price` = TTC à régler, avec la décomposition `tax { htCents, vatCents, ttcCents, rateBp }`. Exemple : 1 h Signature = 20,00 € HT + 4,00 € TVA = 24,00 € TTC ;
- Stripe reçoit le montant TTC validé (2 400 c). La commande conserve la décomposition (`terms.tax`) sans la recalculer ;
- le site, l'application et la grille publique affichent « 20 € HT / heure, soit 24 € TTC ». Les récapitulatifs affichent Montant HT, TVA (20 %) et Total TTC ; les données structurées SEO portent `valueAddedTaxIncluded: false` pour ce tarif.

Demi-journées, journées, packs et formations restent TTC : leur régime n'est pas confirmé, ils ne sont jamais convertis automatiquement.

**Montants existants** :
- les demandes déjà reçues gardent leur montant ;
- à la confirmation, un écart avec le devis du moment suit la règle D3 (proposition, ou accord daté du client). L'équipe peut aussi confirmer au montant d'origine, avec un motif ;
- les commandes, règlements, remboursements et justificatifs existants ne sont jamais modifiés.

Désactiver la décision rétablit immédiatement le régime TTC pour les nouveaux devis.

## Postes individuels (Élégance)

Les règles de l'espace (Administration › Espaces › règles) comportent un bloc « Postes individuels » :
- tarif par poste ;
- nombre réel de postes (vide tant qu'il n'est pas confirmé) ;
- ouverture des réservations simultanées.

Une seconde décision de la direction, **Réservation par poste** (`seat_booking`), est désactivée.

**Affichage** : avec le seul tarif par poste, le site et l'application indiquent « 18 € HT / heure / poste » (ou TTC, selon le régime) et précisent qu'il s'agit d'un poste individuel, pas de la salle entière. La réservation reste celle d'aujourd'hui : la salle est privatisée.

**Réservation par poste ouverte** (nombre réel, ouverture et décision réunis) :
- le client choisit le nombre de postes ;
- montant = tarif × postes × durée. Exemple : 2 postes × 1 h = 36 € HT, soit 43,20 € TTC à 20 % ;
- plusieurs locations peuvent se chevaucher dans la limite des postes. La somme est prudente : tous les chevauchements comptent, marges comprises ;
- une location antérieure, sans nombre de postes, occupe toute la salle ;
- les disponibilités, le planning (« 2/3 postes », sans faux conflit) et la confirmation appliquent la même règle.

### Décision du 28/12/2026

- À l'heure : un ou plusieurs postes. Demi-journée, journée et packs d'heures : **salle entière**, au prix du forfait, jamais multiplié par le nombre de postes.
- `rentalExtent` (`server/agenda/rooms.ts`) décide de l'étendue d'une demande ; `confirmedExtent` l'enregistre au dossier à la confirmation. Sans nombre de postes au dossier, la location occupe toute la salle.
- `peakSeats` compte les postes au moment le plus chargé : des clientes qui se succèdent peuvent utiliser le même poste. Remplace la somme de tous les chevauchements décrite ci-dessus.
- Un pack n'a pas de prix de poste : le devis indique « Salle entière », sans montant. Confirmée sans pack, la demande exige un montant validé par l'équipe.
- Formations, blocages et fermetures occupent toujours toute la salle.
- Libellés : `priceScope` et `seatNotice` (`shared/tarif.ts`), communs au site et à l'application.

## Correction des espaces

`script/apply-space-corrections.ts` :
- simulation par défaut ; `SPACE_FIX_APPLY=1` pour appliquer, `SPACE_FIX_ROLLBACK=1` pour revenir en arrière ;
- `SPACE_FIX_EDITOR=<id direction>` est obligatoire pour écrire ;
- `SPACE_FIX_PRODUCTION=confirmé` est obligatoire en production.

Modifications :
- **Signature** (`espace-prestige`) :
  - activités : Coiffure, Soins capillaires ;
  - nom : « Espace Signature - Pour les professionnel(les) de la coiffure et des soins capillaires » ;
  - description : « Espace Prestige » devient « Espace Signature » ;
  - inchangés : surface, tarifs, photos et équipements.
- **Élégance** (`espace-elegance`) :
  - accent du nom corrigé ;
  - règles : tarif par poste, nombre de postes à confirmer, réservation par poste fermée ;
  - des postes déjà renseignés ne sont jamais écrasés.

Le script est tout ou rien et idempotent. Il vérifie le slug, le nom, la surface et le tarif avant d'écrire, et trace tout dans `agenda_events` (`space_correction_20261215`), y compris les valeurs précédentes. Madérothérapie et Extensions de cils restent associées aux autres espaces et aux formations.

## Activation en production (décision de la direction du 16/12/2026)

`script/activate-hourly-ht.ts` passe par les mêmes fonctions que l'écran Décisions de la direction : `setVatRate`, puis `updateSetting`. Chaque changement est historisé (auteur, motif, avant / après).
- Simulation par défaut ; `HT_APPLY=1` pour activer, `HT_ROLLBACK=1` pour revenir en arrière.
- `HT_EDITOR=<id direction>` est obligatoire, ainsi que `HT_PRODUCTION=confirmé` en production.
- Le retour arrière désactive « Tarifs horaires HT ». Le taux reste enregistré mais n'a plus d'effet.

Une fois l'activation faite :
- **Paiement après confirmation** : la commande Stripe reprend la ventilation HT / TVA / TTC du devis accepté (`terms.tax`), sans la recalculer, si le montant validé est bien ce TTC.
- **Équipe** : les montants saisis sont libellés « TTC ».
- **Application** : la fiche d'une réservation affiche Montant HT, TVA et Total TTC. La recherche affiche le tarif unitaire du catalogue (« 20 € HT / heure ») et, séparément, le total TTC du créneau.

## Activation (procédure d'origine)

1. Confirmer le régime fiscal de la société avec l'expert-comptable : taux, et affichage TTC dû aux particuliers.
2. Équipe et accès : enregistrer le taux, puis activer « Tarifs horaires HT » avec un motif.
3. Élégance : renseigner le nombre réel de postes, ouvrir la réservation par poste dans les règles, puis activer « Réservation par poste ».
4. Applications natives : les prochaines compilations iOS et Android embarquent ces écrans (même bundle web). Les montants viennent du serveur : aucune nouvelle version n'est nécessaire pour changer de régime.
