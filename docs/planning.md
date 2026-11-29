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
| **D1** Ouverture lun.–sam. 09:00–20:00, dimanche sur rendez-vous | Règles d’espace : plages + « jours sur rendez-vous ». Planning : « Ouverture : 09:00–20:00 », « Sur rendez-vous » le dimanche. Le dimanche, une demande est reçue mais jamais réservable automatiquement (disponibilité « à confirmer ») ; l’équipe propose un créneau validé ou confirme avec une dérogation motivée. Fermetures, blocages et réservations inchangés. | Capacité, marges, délai minimum et durées des formules : non fournis. Champ vide = « à compléter » (jamais zéro) : disponibilité « à confirmer », pas de plage « libre » proposée, confirmation directe soumise à dérogation. |
| **D3** Montant différent | Direction et responsable planning, côté serveur : montant catalogue et montant convenu enregistrés séparément, motif interne, accord daté et canal, auteur et date (historique). Accueil : refus (403), montants masqués. Aucun paiement, remboursement ni appel Stripe. | — |
| **D5** Pas de confirmation par l’accueil | Réglage supprimé ; l’accueil prépare, prend en charge et propose. Droits de la direction et du planning inchangés. | — |
| **D4** Proposition valable 72 h | Rappel à 48 h, expiration à 72 h depuis l’événement qui a émis la proposition (un renvoi identique n’en crée pas). Initiale → « En étude » ; déplacement → réservation actuelle conservée ; acceptation après échéance refusée ; trace dans l’historique ; e-mails par la file (clé unique). | Minuteur actif **uniquement** si `PLANNING_PROPOSAL_DEADLINES=enabled` (préproduction). Aucun minuteur en production. Texte des e-mails : modèle générique « votre demande a évolué ». |
| **D6** Offres de forfaits maintenues | Constat ci-dessous ; aucune conversion, aucun recalcul de solde. | Ajustement quand la durée change : à trancher, aucun automatisme. |
| **D7** Restitution du crédit | Annulation d’un créneau de forfait (client ou équipe) : restitution du crédit effectivement débité, une seule fois (verrou + index unique), aucune si aucun débit actif, trace débit / annulation / restitution dans `credit_movements`. Déplacement à durée identique : aucun mouvement. | Aucun déplacement de créneau de forfait n’est proposé dans l’interface (inchangé). |

### Qui confirme quoi (parcours actuel)

| Étape | Qui |
|---|---|
| Dépôt d’une demande (site, téléphone, accueil) | Client sur le site ; accueil, planning ou direction pour une saisie |
| Prise en charge, réponse, proposition de créneau | Accueil, planning, direction |
| Confirmation directe d’une demande | Responsable planning ou direction (règles respectées, sinon dérogation motivée) |
| Acceptation d’une proposition (créneau ou déplacement) | Le client, depuis son espace sur le site, dans les 72 h |
| Déplacer maintenant (accord client daté) | Responsable planning ou direction |
| Annulation d’une réservation confirmée | Responsable planning ou direction ; le client pour ses créneaux de forfait |

### D6 · Offres de forfaits existantes (constat)

| Offre | Unité | Débit | Ajustement si la durée change |
|---|---|---|---|
| Forfait 10 h, 30 h, 60 h, 90 h (`FORFAIT_HOURS`) | Heures (explicite) | À la réservation : un créneau confirmé est décompté dès sa création (explicite dans le calcul du solde) | **À trancher** : aucune règle ; automatisme inactif |

Points relevés, non modifiés : la durée débitée est saisie avec le créneau (heures entières), pas recalculée depuis l’horaire ; la validité de 12 mois affichée sur la page Tarifs n’est pas appliquée ; la création de créneaux en ligne est désactivée (paiements en ligne inactifs). En production : 2 forfaits, tous deux annulés, aucun forfait actif.

## À fournir par la direction

Espaces réels (6) : Équilibre, Essentiel, Éclat, Signature, Élégance, Prestige. Aucun n’a de règles enregistrées. Pour chacun, dans **Espaces › Règles d’ouverture d’un espace** :

| Paramètre | Valeur connue | À renseigner |
|---|---|---|
| Plages d’ouverture | D1 : lun.–sam. 09:00–20:00 | Confirmer qu’elle s’applique à cet espace |
| Dimanche | D1 : sur rendez-vous | — |
| Capacité locative (personnes) | Fiche publique : « 1 praticienne + 1 cliente » (Équilibre, Essentiel, Éclat), « + 3 clients » (Signature, Élégance), « + 4 clients » (Prestige) | Valider le nombre retenu |
| Marges de préparation / nettoyage (min) | — | Oui |
| Délai minimum de réservation (min) | — | Oui |
| Bornes de durée des formules (heure, demi-journée, journée) | — | Oui ; les prix restent ceux du catalogue |

Formations, dans **Formations › Sessions** : dates et horaires, salle, capacité, lieu, formatrice ou formateur, clôture des demandes, puis publication. Les sessions historiques ne sont pas clôturées en masse.

Décisions encore ouvertes : D6 (ajustement d’un créneau de forfait de durée différente), D7 complémentaire (règles d’annulation tardive : aucune pénalité appliquée), D8/D9 appliquées.

## Lot 2 · extensions (non livrées)

1. **Glisser-déposer** dans la grille (préremplit « Déplacer »).
2. **Exports** CSV (réservations, demandes) : colonnes et destinataires à définir ; masquage des montants respecté.
3. **Forfaits dans le nouveau modèle** : rattacher les réservations du planning à un forfait (débit/restitution via `credit_movements`). Dépend de D6.
4. **Indicateurs financiers** (direction) : dépend du suivi d’encaissement.
5. **Modèles d’e-mail dédiés** au rappel et à l’expiration (aujourd’hui : modèle générique).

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
