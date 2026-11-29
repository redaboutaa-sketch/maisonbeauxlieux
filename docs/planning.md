# Planning d’accueil

L’administration (`/admin`) s’ouvre sur le **Planning** : quatre indicateurs, la grille espaces × jours, la colonne « À traiter / Conflits et alertes / Prochaines arrivées » et une fiche latérale unique. La date du jour, les rôles, les disponibilités et les opérations viennent du serveur (fuseau Europe/Paris).

## Navigation

| Destination | Contenu | Ancien point d’entrée |
|---|---|---|
| Planning | Semaine (défaut), Jour, Mois ; filtres espace, activité, statut, historique | Vue d’ensemble, Planning partagé, Planning (forfaits) |
| Demandes | Files « À traiter » (défaut), « En attente du client », « Non attribuées », « Messages non lus », « Mes demandes », « Confirmées », « Clôturées » ; type, période, recherche (y compris anciens messages et anciennes réservations, en lecture seule) | Demandes, Messagerie |
| Réservations | Confirmées à venir, passées, annulées ; anciennes réservations, annulations et historique des forfaits | Réservations, Annulations, Planning (forfaits) |
| Formations | Sessions (nouveau module), sessions historiques, catalogue | Sessions, Formations |
| Espaces | Règles d’ouverture, blocages et fermetures, fiches des espaces | Espaces, configuration du planning partagé |
| Clients | Comptes, anciens messages, documents, signatures | Utilisateurs, Anciens messages, Documents, Signatures |
| Plus | Équipe et accès, contenu du site, avis, indicateurs, ancien tableau de bord | Contenu, Avis, Indicateurs, Messagerie (gestion des accès) |

L’état de la vue (section, vue, date, filtres, fiche ouverte) est dans l’URL : retour navigateur et liens profonds fonctionnent. `/admin?vue=messagerie&dossier=<id>` ouvre la fiche dans Demandes ; `/admin?vue=indicateurs` ouvre Plus › Indicateurs. Les membres de l’équipe gardent « Mon compte ».

## Rôles et autorisations

| Capacité | Direction (administrateur) | Responsable planning | Équipe accueil | Membre sans rôle (ancien périmètre) |
|---|---|---|---|---|
| Planning, toutes les demandes | Oui (noms complets) | Oui | Oui (prénom + initiale dans la grille) | Non (fils attribués) |
| Prendre en charge / attribuer | Oui / Oui | Oui / Oui | Prendre pour soi | — |
| Saisir une demande (téléphone, accueil) | Oui | Oui | Oui (état « Reçue ») | — |
| Proposer un créneau ou un déplacement | Oui | Oui | Oui | Créneau seulement |
| Confirmer | Oui | Oui | **Non (D5)** : prépare la demande et propose un créneau | Oui (fils attribués) |
| Déplacer maintenant | Oui | Oui | — | — |
| Annuler une réservation confirmée | Oui | Oui | — | Oui (fils attribués) |
| Montant différent du catalogue (motif interne, accord daté, canal) | Oui (**D3**) | Oui (**D3**) | — | — |
| Règles d’espace, blocages, sessions | Oui | Oui | — | — |
| Montants | Oui | Oui | Masqués côté serveur | Oui |
| Annuler un créneau de forfait (restitution du crédit, D7) | Oui | Oui | — | — |
| Équipe et accès, contenu du site | Oui | — | — | — |

Un rôle est accordé nommément (Plus › Équipe et accès) à un compte existant vérifié avec la personne ; il n’est jamais déduit. D3 est **active par défaut** (décision du 29/11/2026) et peut être suspendue par la direction, motif à l’appui. D5 est **fixée** : aucun réglage ne permet à l’accueil de confirmer.

## Règles métier appliquées

- Une proposition (initiale ou de déplacement) **ne bloque aucune salle** ; elle apparaît en pointillés, avec le nombre de demandes sur le même créneau.
- Proposition identique renvoyée (même créneau, montant et message) : aucun nouvel événement ni e-mail. Toute décision d’équipe porte une clé d’idempotence et la version du dossier ; une fiche périmée est refusée (« actualisez la fiche »).
- Acceptation d’une proposition devenue impossible : le créneau déjà pris est conservé, le dossier repasse « En étude » (proposition initiale) ou garde sa réservation actuelle (déplacement), l’alerte reste visible dans « Conflits et alertes » ; l’API répond 409 après avoir enregistré ce retour.
- **Déplacer maintenant** : accord du client (date, canal, précision) obligatoire ; vérification des règles, tarifs, marges et conflits dans une seule transaction, verrous des salles concernées dans un ordre stable ; ancienne occupation libérée et nouvelle créée ensemble. En cas de conflit : réservation inchangée, cause expliquée, jusqu’à trois plages réellement libres proposées.
- **Annuler / refuser** : motif interne obligatoire, jamais renvoyé au client (API, e-mails, historique client, calendrier public) ; message client distinct. Aucune opération comptable automatique. Un échec d’e-mail ne remet pas en cause la décision ; la relance est contrôlée sans doublon.
- Question → demande de location et demande de dates → inscription à une session : même fil, même référence, conversation conservée, aucune occupation avant confirmation.
- Historique : un créneau « confirmé » d’un forfait annulé n’occupe rien et n’entre dans aucun indicateur ; il reste visible avec sa provenance dans le filtre « Historique / forfaits ». Une ancienne occupation sans horaire exploitable bloque la journée entière, avec le libellé correspondant.

## Décisions de la direction (29/11/2026)

| Décision | Appliqué | Reste désactivé ou à trancher |
|---|---|---|
| **D1** Ouverture lun.–sam. 09:00–20:00, dimanche sur rendez-vous (**validée**) | Règles d’espace : plages + « jours sur rendez-vous ». Planning : « Ouverture : 09:00–20:00 », « Sur rendez-vous » le dimanche. Le dimanche, une demande est reçue mais jamais réservée automatiquement ; l’équipe confirme ou propose un **rendez-vous convenu** (note obligatoire : date, canal), tracé dans l’historique. Fermetures, blocages et réservations inchangés. | Capacité, marges, délai minimum et durées des formules : non fournis (tableau ci-dessous). |
| **D3** Montant différent | Direction et responsable planning, côté serveur : montant catalogue et montant convenu enregistrés séparément, motif interne, accord daté et canal, auteur et date (historique). Accueil : refus (403), montants masqués. Aucun paiement, remboursement ni appel Stripe. | — |
| **D5** Pas de confirmation par l’accueil | Réglage supprimé ; l’accueil prépare, prend en charge et propose. Droits de la direction et du planning inchangés. | — |
| **D4** Proposition valable 72 h | Rappel à 48 h, expiration à 72 h depuis l’événement qui a émis la proposition (un renvoi identique n’en crée pas). Initiale → « En étude » ; déplacement → réservation actuelle conservée ; acceptation après échéance refusée ; trace dans l’historique ; e-mails par la file (clé unique), **modèles dédiés** (ci-dessous). | Minuteur actif **uniquement** si `PLANNING_PROPOSAL_DEADLINES=enabled` (préproduction). Aucun minuteur en production. |
| **D6** Offres de forfaits maintenues | Constat ci-dessous ; aucune conversion, aucun recalcul de solde, aucune expiration. | Ajustement quand la durée change ; validité de 12 mois ; rattachement au planning. |
| **D7** Restitution du crédit | Annulation d’un créneau de forfait (client ou équipe) : le créneau sort du solde (restitution), une seule fois, tracée dans `credit_movements` ; rien si aucun débit actif. | Annulation d’un créneau déjà passé : à trancher (voir Forfaits). |

### Règles incomplètes et dérogation (autorisations actuelles)

Une **dérogation générale** (confirmer sur simple motif un créneau hors des plages d’ouverture, ou dans un espace aux règles incomplètes) **n’a pas été validée**. Elle est désactivée : le réglage « Dérogation (non validée, désactivée) » vaut « non » par défaut et seule la direction peut le modifier, motif à l’appui (trace dans `planning_settings`).

| Situation du créneau | Confirmer · proposer · déplacer | Qui | Ce qui est exigé |
|---|---|---|---|
| Règles complètes, dans les plages | Oui | Planning, direction ; l’accueil propose seulement (D5) | Contrôles habituels (conflits, marges, capacité, tarif) |
| **Dimanche sur rendez-vous** (D1, validé), règles complètes | Oui, jamais automatiquement | Planning, direction ; l’accueil propose | Note « rendez-vous convenu avec le client » (date, canal), tracée ; un motif de dérogation ne la remplace pas |
| Règles incomplètes (capacité, marges, délai ou durées manquants) | **Non** | Personne, direction comprise | Renseigner les règles de l’espace. Un motif est refusé (409) ; la fiche affiche les paramètres manquants et désactive « Confirmer » |
| Hors des plages d’ouverture | **Non** | Personne | Proposer un autre créneau |
| Dérogation réactivée par la direction (non validée) | Oui, sur motif interne | Planning, direction ; jamais l’accueil | Motif tracé |

Contrôle côté serveur pour toutes les voies : fiche du planning, ancienne fiche de dossier, déplacement, acceptation d’une proposition par le client. Séparément, la **création d’une session de formation** dans une salle sans plages validées accepte encore un « motif de dérogation de plage » (direction, inchangé) : à confirmer avec la direction.

### Qui confirme quoi (parcours actuel)

| Étape | Qui |
|---|---|
| Dépôt d’une demande (site, téléphone, accueil) | Client sur le site ; accueil, planning ou direction pour une saisie |
| Prise en charge, réponse, proposition de créneau | Accueil, planning, direction (règles de l’espace complètes) |
| Confirmation directe d’une demande | Responsable planning ou direction, règles complètes ; dimanche avec rendez-vous convenu |
| Acceptation d’une proposition (créneau ou déplacement) | Le client, depuis son espace sur le site, dans les 72 h |
| Déplacer maintenant (accord client daté) | Responsable planning ou direction |
| Annulation d’une réservation confirmée | Responsable planning ou direction ; le client pour ses créneaux de forfait |

### D4 · Modèles d’e-mail dédiés

Aucune donnée personnelle ni détail de créneau dans l’e-mail : référence, échéance (heure de Paris) et lien vers Mon compte.

| Cas | Objet | Message clé |
|---|---|---|
| Rappel 48 h · proposition initiale | « Rappel : une proposition de créneau attend votre réponse » | Valable jusqu’au … ; sans réponse, la demande repassera en étude |
| Rappel 48 h · déplacement | « Rappel : une proposition de déplacement attend votre réponse » | La réservation actuelle reste confirmée ; sans réponse, elle sera simplement conservée |
| Expiration 72 h · proposition initiale | « Votre proposition de créneau a expiré » | La demande reste ouverte et repasse en étude |
| Expiration 72 h · déplacement | « Proposition de déplacement expirée : votre réservation est maintenue » | Réservation actuelle conservée, sans changement ; **aucune mention d’annulation** |

### Forfaits : périmètre actuel (D6/D7)

| Sujet | État |
|---|---|
| Offres | Forfaits 10, 30, 60 et 90 h (`FORFAIT_HOURS`), unité : heures. Achat en ligne indisponible (paiements désactivés). |
| Solde affiché au client | Mon compte › Forfaits (`/api/forfaits`) : crédit de l’offre − heures des créneaux **confirmés**. C’est le seul solde utilisé par le site ; le registre du planning lit le même chiffre. |
| Débit | À la réservation d’un créneau (heures entières saisies avec le créneau, non recalculées depuis l’horaire). Création de créneaux en ligne désactivée (503) tant que les paiements sont inactifs. |
| Annulation et restitution (D7) | Client (Mon compte) ou planning/direction (fiche du créneau, motif obligatoire). Le créneau passe « annulé » et sort du solde : c’est la restitution, tracée une fois dans `credit_movements`. Une nouvelle annulation, un créneau déjà annulé auparavant (ancien créneau d’un déplacement, annulation antérieure au registre) ou un forfait annulé ne créditent rien. |
| Rattachement au nouveau planning | Les créneaux de forfait apparaissent dans le planning (filtre « Historique / forfaits ») et bloquent la salle. Ils ne sont pas rattachés aux demandes et réservations du nouveau modèle ; une réservation du planning ne débite aucun forfait (lot 2, dépend de D6). |
| Changement de durée | Aucun déplacement ni modification de créneau de forfait. Durée identique : aucun mouvement ; durée différente : **à trancher**, aucun calcul automatique. |
| Validité 12 mois | Annoncée sur la page Tarifs, **non appliquée** : aucun solde n’expire. Aucune expiration rétroactive ni recalcul sans décision (date de départ, sort des heures restantes, prévenance du client). |
| Annulation d’un créneau passé | Le client peut encore annuler un créneau dont la date est passée, ce qui le retire du solde (comportement historique, conservé). **À trancher** avant de rouvrir les forfaits. |
| Production | 2 forfaits, tous deux annulés ; aucun forfait actif. |

## À fournir par la direction

Horaires D1 validés : lundi–samedi 09:00–20:00, dimanche sur rendez-vous. Espaces réels (6), aucune règle enregistrée à ce jour. Tant qu’une ligne n’est pas complète, l’espace ne peut être ni confirmé ni proposé depuis le planning.

| Espace | Capacité (personnes) | Préparation avant (min) | Nettoyage après (min) | Délai minimum de réservation | Durées autorisées (heure · demi-journée · journée) |
|---|---|---|---|---|---|
| Équilibre | À valider (fiche publique : 1 praticienne + 1 cliente) | À fournir | À fournir | À fournir | À fournir |
| Essentiel | À valider (fiche publique : 1 praticienne + 1 cliente) | À fournir | À fournir | À fournir | À fournir |
| Éclat | À valider (fiche publique : 1 praticienne + 1 cliente) | À fournir | À fournir | À fournir | À fournir |
| Signature | À valider (fiche publique : 1 praticienne + 3 clients) | À fournir | À fournir | À fournir | À fournir |
| Élégance | À valider (fiche publique : 1 praticienne + 3 clients) | À fournir | À fournir | À fournir | À fournir |
| Prestige | À valider (fiche publique : 1 praticienne + 4 clients) | À fournir | À fournir | À fournir | À fournir |

Saisie : **Espaces › Règles d’ouverture d’un espace** (planning ou direction). Les prix restent ceux du catalogue. Formations, dans **Formations › Sessions** : dates et horaires, salle, capacité, lieu, formatrice ou formateur, clôture des demandes, puis publication.

## Lot 2 · extensions (non livrées)

1. **Glisser-déposer** dans la grille (préremplit « Déplacer »).
2. **Exports** CSV (réservations, demandes) : colonnes et destinataires à définir ; masquage des montants respecté.
3. **Forfaits dans le nouveau modèle** : rattacher les réservations du planning à un forfait (débit/restitution via `credit_movements`). Dépend de D6.
4. **Indicateurs financiers** (direction) : dépend du suivi d’encaissement.

## Vérification

- `npm run planning:check` : PostgreSQL jetable (conteneur si `initdb` est absent), identités synthétiques distinctes, aucun SMTP.
- Recette navigateur : `bash script/verify-support-isolated.sh --planning-demo <port> <fichier>` lance un aperçu isolé avec le jeu fictif, puis `node script/browser-planning.mjs http://127.0.0.1:<port> <fichier> <captures>`.
- Jeu fictif : `script/seed-planning-demo.ts` (base jetable, base de démonstration `mbl_demo` ou base de recette ; `PLANNING_DEMO_RESET=1` retire seulement les données fictives).
- Préproduction partageable : `mbl_demo` (données et comptes fictifs uniquement), sélectionnée par `/opt/maisonbeauxlieux/env/preprod-demo.env` ; sans ce fichier, la préproduction revient sur `mbl_recette`. Tous les e-mails partent vers Mailpit (`SMTP_HOST` imposé).

## Migration

- `migrations/planning/0000_planning_accueil.sql` : quatre tables additives (`planning_roles`, `planning_settings`, `planning_decisions`, `planning_alerts`).
- `migrations/credit/0000_forfait_credit.sql` : `credit_movements` (D7), additive.
- Règles d’espace : champs `before`, `after`, `lead` désormais facultatifs et `appointmentDays` ajouté, dans le JSON existant (aucune migration ; les règles déjà enregistrées restent valides).

Aucune table existante n’est modifiée. Retour arrière : redéployer l’image précédente ; les tables peuvent rester en place.
