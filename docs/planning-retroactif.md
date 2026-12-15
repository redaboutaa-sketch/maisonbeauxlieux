# Gestion rétroactive des réservations (administration)

Permet à l’équipe habilitée de traiter des demandes ou réservations dont le créneau est **antérieur à la date actuelle** : confirmer une ancienne demande jamais traitée, enregistrer une réservation prise par téléphone ou à l’accueil, corriger un créneau, déclarer le règlement ou le forfait, marquer la prestation réalisée, annuler ou clôturer.

Code : `server/planning/retro.ts` (opérations), `shared/retro.ts` (libellés), panneau « Régulariser » de la fiche (`client/src/components/planning/sheet.tsx`). Recette : `bash script/verify-support-isolated.sh --retro` (base jetable, Stripe simulé).

## Cause du blocage d’origine

Toute confirmation appelle `checkSchedule` (`server/agenda/rooms.ts`), qui refuse un début passé (« La date de début doit être future. »). Seuls les dossiers saisis par l’équipe comme « saisie rétroactive » y échappaient, et seulement dans la limite de 30 jours (`RETRO_DAYS`).

Une demande déposée par un client (site ou application) et restée sans réponse jusqu’après son créneau tombait donc dans l’état `past` : la fiche affichait « Créneau passé : proposez un autre créneau » et aucun rôle ne pouvait la confirmer.

## Gouvernance

| Élément | Règle |
|---|---|
| Décision de la direction | « Gestion rétroactive des réservations » (`retro_management`), **désactivée par défaut**, activée ou désactivée avec motif dans Équipe et accès › Décisions de la direction. Chaque changement est historisé (auteur, date réelle, motif). |
| Direction | Habilitée dès l’activation. |
| Responsable planning | Seulement avec la **permission nominative** accordée par la direction (Équipe et accès › Rôles), motif obligatoire. La permission tombe si le rôle est retiré ou changé. |
| Accueil, ancien périmètre « agent » | Jamais (la permission ne peut pas leur être accordée). |
| Client | Jamais : les routes sont réservées à l’équipe, et les devis et demandes clients refusent toujours un créneau passé. |

La permission est vérifiée **côté serveur à chaque appel** (`requireRetro`). Les boutons de l’interface n’en sont qu’un reflet.

## Opérations

Chaque opération exige :
- un **motif** (liste fermée ; « Autre motif » exige un commentaire) ;
- la case de **confirmation explicite** ;
- une **clé d’idempotence** (double clic sans effet).

| Opération | Statut de départ | Effet |
|---|---|---|
| Confirmer rétroactivement | Reçue, en étude, créneau proposé | Confirmée (ou réalisée si demandé). Créneau ou espace corrigeables (toujours passés). Occupation enregistrée. |
| Modifier le créneau ou l’espace | Confirmée ou réalisée | Nouvel horaire ou espace (toujours passé), occupation échangée. Montant conservé sauf correction motivée. Forfait : différence de durée. |
| Marquer la prestation comme réalisée | Confirmée, fin passée | Réalisée. Aucune demande d’avis automatique. |
| Régulariser une consommation de forfait | Confirmée ou réalisée, sans règlement | Débit du forfait. Montant 0. |
| Annuler la réservation | Confirmée | Occupation libérée. Heures de forfait conservées (prestation commencée), sauf restitution par la direction. Aucun remboursement automatique. |
| Clôturer la demande | Reçue, en étude, créneau proposé | Refusée, avec un message visible par le client. |

**Règlement**, déclaré à la confirmation rétroactive. La confirmation n’implique jamais un paiement.
- **Non reçu** (par défaut) : la réservation devient « Confirmée, non réglée ».
- **Reçu**, total ou partiel : montant, moyen de paiement (espèces, carte sur place, chèque, virement, autre) et date réelle de réception, qui ne peut pas être future. Le montant reçu ne dépasse jamais le montant validé.
- **Forfait** : le forfait doit avoir été acquis avant la prestation et être valable à sa date ; le solde ne devient jamais négatif ; un seul débit par réservation.
- **Aucun règlement requis** : justification obligatoire.
- **À vérifier.**

Aucune transaction Stripe n’est créée ni déclenchée.

**Montant** : règle D3 inchangée. Un montant différent de la demande exige l’exception tarifaire activée et l’accord daté du client.

**Conflits** : l’aperçu et l’enregistrement listent tout chevauchement : locations, formations, blocages, fermetures, anciennes réservations et anciens créneaux de forfait.
- Par défaut, refus explicite ; aucune autre réservation n’est déplacée ni annulée.
- Seule la direction peut passer outre, avec une justification tracée.
- Hors des plages d’ouverture : dérogation existante (`rules_derogation`) avec motif.

## Dates (Europe/Paris)

Ces dates sont distinctes et ne sont jamais antidatées :
- **Demande** : `support_threads.created_at`, inchangée.
- **Prestation** : `agenda_dossiers.current_slot`, début et fin.
- **Confirmation administrative et régularisation** : `agenda_events.at`, date réelle de l’opération.
- **Prestation réalisée** : `completed_at`, date réelle.
- **Règlement** : `payment_settlements.received_on`, date déclarée, jamais future.

## Notifications

Une régularisation n’envoie rien au client par défaut : ni e-mail de statut, ni invitation à payer, ni rappel, ni demande d’avis. Le dossier est marqué `form.retro`, comme une saisie rétroactive, et les opérations ultérieures restent elles aussi silencieuses.

L’option « Informer le client de cette régularisation » est décochée par défaut. Cochée, elle envoie :
- une notification dans l’espace client ;
- un e-mail dédié (`regul:<événement>`), qui précise qu’il s’agit d’une prestation passée, sans rendez-vous à venir ni invitation à payer.

L’envoi est unique, même en cas de rejeu.

## Traçabilité

Chaque opération ajoute à l’événement final du dossier (`agenda_events.data.retro`) :
- l’administrateur et son rôle ;
- la date réelle et la référence du dossier ;
- les anciennes et nouvelles valeurs (statut, créneau, espace, montant) ;
- le motif et le commentaire ;
- l’impact sur le paiement et sur le forfait ;
- le conflit accepté, le cas échéant ;
- si le client a été informé.

Le motif apparaît aussi comme « motif interne » dans l’historique de la fiche. Il n’est jamais exposé au client.

## Tableau de bord

- **Accueil** : compteur « Anciennes demandes à régulariser » (créneau commencé, demande toujours en attente).
- **Demandes** :
  - file « Anciennes à régulariser » ;
  - filtre « Créneau » : toutes les périodes, à venir, passés ;
  - tri : par défaut (« À traiter » : plus récentes d’abord ; « Anciennes à régulariser » : plus anciennes d’abord), demandes les plus récentes, les plus anciennes, ou date de prestation.
- **Réservations** :
  - confirmées à venir, passées, prestations réalisées ;
  - **passées non réglées** (direction et planning, d’après l’état de règlement réel) ;
  - annulées.

Aucune confirmation massive, aucune suppression de demande.

## Statistiques

- Les indicateurs comptent les événements à leur **date d’opération** : une confirmation rétroactive faite le 15/12 compte en décembre.
- L’occupation (planning, synthèse mensuelle) suit le **créneau de la prestation**.
- Un montant n’est compté comme réglé que sur un paiement reçu (Stripe) ou un règlement hors ligne enregistré, jamais sur la seule confirmation.
- L’application n’a pas de clôture comptable : aucune écriture existante n’est modifiée, et les régularisations s’ajoutent au journal.

## Règlement en ligne d’une prestation passée

Réglage distinct `past_online_payment`, **désactivé par défaut**. Une fois activé par la direction, et seulement si le paiement des réservations confirmées est ouvert, le client peut régler en ligne le reste dû d’une location passée, confirmée ou réalisée.

Il reprend le parcours « Payer ma réservation » existant :
- montant calculé par le serveur ;
- une seule commande ouverte ;
- second encaissement impossible.

Aucun paiement n’est déclenché automatiquement.

## Activation (après validation de la direction)

1. Administration › Équipe et accès › Décisions de la direction › « Gestion rétroactive des réservations » : saisir le motif, puis **Activer**.
2. Facultatif : Rôles › responsable planning › « Accorder la permission » avec un motif.
3. Le réglage « Règlement en ligne d’une prestation passée » reste désactivé, sauf décision distincte.

Désactiver le réglage rétablit immédiatement le comportement d’origine. Les régularisations déjà faites restent intactes.

## Régulariser une ancienne demande

1. Demandes › file « Anciennes à régulariser », ou le compteur de l’accueil.
2. Ouvrir la fiche, puis **Régulariser**.
3. Choisir l’opération. Pour confirmer : vérifier le créneau et l’espace (corriger si besoin), lire l’aperçu (conflits, règles, tarif catalogue).
4. Indiquer le montant (D3 si différent de la demande) et la situation du règlement.
5. Choisir le motif, ajouter un commentaire, laisser « Informer le client » décoché sauf décision contraire, puis cocher la confirmation.
6. Enregistrer. Le résultat se lit dans l’historique de la fiche (badge « Régularisation rétroactive »).

Un règlement constaté plus tard se saisit dans la carte « Règlement » de la fiche (règlement hors ligne existant).

## Retour arrière

- **Fonctionnel** : désactiver le réglage.
- **Technique** : redéployer l’image précédente.

Aucune migration de schéma : les permissions sont des lignes de `planning_settings` (`retro_management`, `past_online_payment`, `retro_grant:<id>`), et le règlement « à vérifier » est une valeur de `payment_settlements.kind`. Après un retour à l’image précédente, ces lignes sont ignorées. Les dossiers déjà régularisés restent cohérents : ils sont confirmés, réalisés ou annulés, avec leurs événements.
