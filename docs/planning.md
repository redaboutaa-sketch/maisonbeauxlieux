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
| Confirmer | Oui | Oui | Si **D5** activée : règles respectées et prix catalogue | Oui (fils attribués) |
| Déplacer maintenant | Oui | Oui | — | — |
| Annuler une réservation confirmée | Oui | Oui | — | Oui (fils attribués) |
| Montant différent avec accord daté du client | Si **D3** activée | Si **D3** activée | — | — |
| Règles d’espace, blocages, sessions | Oui | Oui | — | — |
| Montants | Oui | Oui | Masqués côté serveur | Oui |
| Équipe et accès, contenu du site | Oui | — | — | — |

Un rôle est accordé nommément (Plus › Équipe et accès) à un compte existant vérifié avec la personne ; il n’est jamais déduit. D3 et D5 sont **désactivées par défaut** ; chaque changement exige un motif.

## Règles métier appliquées

- Une proposition (initiale ou de déplacement) **ne bloque aucune salle** ; elle apparaît en pointillés, avec le nombre de demandes sur le même créneau.
- Proposition identique renvoyée (même créneau, montant et message) : aucun nouvel événement ni e-mail. Toute décision d’équipe porte une clé d’idempotence et la version du dossier ; une fiche périmée est refusée (« actualisez la fiche »).
- Acceptation d’une proposition devenue impossible : le créneau déjà pris est conservé, le dossier repasse « En étude » (proposition initiale) ou garde sa réservation actuelle (déplacement), l’alerte reste visible dans « Conflits et alertes » ; l’API répond 409 après avoir enregistré ce retour.
- **Déplacer maintenant** : accord du client (date, canal, précision) obligatoire ; vérification des règles, tarifs, marges et conflits dans une seule transaction, verrous des salles concernées dans un ordre stable ; ancienne occupation libérée et nouvelle créée ensemble. En cas de conflit : réservation inchangée, cause expliquée, jusqu’à trois plages réellement libres proposées.
- **Annuler / refuser** : motif interne obligatoire, jamais renvoyé au client (API, e-mails, historique client, calendrier public) ; message client distinct. Aucune opération comptable automatique. Un échec d’e-mail ne remet pas en cause la décision ; la relance est contrôlée sans doublon.
- Question → demande de location et demande de dates → inscription à une session : même fil, même référence, conversation conservée, aucune occupation avant confirmation.
- Historique : un créneau « confirmé » d’un forfait annulé n’occupe rien et n’entre dans aucun indicateur ; il reste visible avec sa provenance dans le filtre « Historique / forfaits ». Une ancienne occupation sans horaire exploitable bloque la journée entière, avec le libellé correspondant.

## À fournir par la direction

Pour chaque espace, dans **Espaces › Règles d’ouverture d’un espace** :
1. plages d’ouverture par jour de la semaine ;
2. capacité locative (nombre de personnes) ;
3. marges de préparation et de nettoyage (minutes) ;
4. délai minimum de réservation (minutes) ;
5. bornes de durée de chaque formule utilisée (heure, demi-journée, journée) ; les prix restent ceux du catalogue.

Pour les formations, dans **Formations › Sessions** : dates et horaires de chaque séance, salle, capacité, lieu, formatrice ou formateur, date de clôture des demandes, puis publication. Les sessions historiques ne sont pas clôturées en masse.

Décisions : D3 (montant différent avec accord daté), D5 (confirmation par l’accueil au prix catalogue), D4 (délai d’expiration des propositions), D6/D7 (forfaits et restitutions, voir ci-dessous), D8 (montants masqués pour l’accueil : appliqué).

## Lot 2 · extensions (non livrées), dépendances et ordre

1. **Expiration des propositions (D4)** : 72 h, rappel à 48 h. Dépend d’une tâche planifiée et de modèles d’e-mail validés. À la date d’expiration : la proposition disparaît, le dossier repasse « En étude » (initiale) ou garde sa réservation (déplacement), avec trace et message.
2. **Glisser-déposer** dans la grille, qui ne fait que préremplir le panneau « Déplacer » ; l’alternative clavier existe déjà.
3. **Exports** (CSV des réservations et des demandes) : définir colonnes et destinataires ; respecter le masquage des montants.
4. **Forfaits** dans le nouveau modèle : table des droits (crédit) et des mouvements (débit, restitution) liés aux occupations ; lecture des anciens forfaits. Dépend de **D6**.
5. **Indicateurs financiers** (direction seulement) : dépend du suivi d’encaissement ; le paiement en ligne est désactivé.

### Effets d’un déplacement ou d’une annulation sur les forfaits (D6/D7)

- Aujourd’hui : aucun débit ni restitution automatique ; un créneau de forfait annulé par le client fait remonter le solde ; l’annulation d’un forfait ne libère pas les heures déjà planifiées dans le calcul du solde.
- Avec le modèle cible : déplacement à durée égale = aucun mouvement ; durée différente = ajustement ; annulation par la maison = restitution intégrale (recommandation D7) ; annulation par le client = règle par délai à valider.
- Décisions commerciales requises avant toute restitution réelle : offre de forfaits maintenue ou non, règle de délai, texte client, traitement des montants déjà encaissés. Les paiements restent dans leur état actuel.

## Vérification

- `npm run planning:check` : PostgreSQL jetable (conteneur si `initdb` est absent), identités synthétiques distinctes, aucun SMTP.
- Recette navigateur : `bash script/verify-support-isolated.sh --planning-demo <port> <fichier>` lance un aperçu isolé avec le jeu fictif, puis `node script/browser-planning.mjs http://127.0.0.1:<port> <fichier> <captures>`.
- Jeu fictif : `script/seed-planning-demo.ts` (base jetable ou base de recette uniquement ; `PLANNING_DEMO_RESET=1` retire seulement les données fictives).

## Migration

`migrations/planning/0000_planning_accueil.sql` crée quatre tables additives (`planning_roles`, `planning_settings`, `planning_decisions`, `planning_alerts`) sans modifier les tables existantes. Retour arrière : redéployer l’image précédente ; les tables peuvent rester en place.
