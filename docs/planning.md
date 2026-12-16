# Planning d’accueil

L’administration (`/admin`) s’ouvre sur le **Planning** : quatre indicateurs, la grille espaces × jours, la colonne « À traiter / Conflits et alertes / Prochaines arrivées » et une fiche latérale unique. La date du jour, les rôles, les disponibilités et les opérations viennent du serveur (fuseau Europe/Paris).

## Navigation

| Destination | Contenu | Ancien point d’entrée |
|---|---|---|
| Planning | Semaine (défaut), Jour, Mois ; filtres espace, activité, statut, historique | Vue d’ensemble, Planning partagé, Planning (forfaits) |
| Demandes | Files « À traiter » (défaut), « En attente du client », « Non attribuées », « Messages non lus », « Mes demandes », « Confirmées », « Clôturées » ; « À traiter » (accueil et liste) des plus récentes aux plus anciennes selon la date de création réelle, tri appliqué avant la pagination (« Demandes les plus anciennes » reste disponible) ; type, période, recherche (y compris anciens messages et anciennes réservations, en lecture seule) | Demandes, Messagerie |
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
| Annuler un créneau de forfait avant son début (restitution, D7) | Oui | Oui | — | — |
| Régler une réservation par forfait (débit à la confirmation) | Oui | Oui | — | — |
| Corriger un crédit après le début d’un créneau ; enregistrer une date d’achat validée | Oui | — | — | — |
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
| **D1** Ouverture lun.–sam. 09:00–20:00, dimanche sur rendez-vous (**validée**) | Règles d’espace : plages + « jours sur rendez-vous ». Le dimanche, une demande est reçue mais jamais réservée automatiquement ; l’équipe confirme ou propose avec l’**accord daté du client, son canal et la plage convenue**, qui doit couvrir le créneau et ses marges (le reste du dimanche reste fermé). Tracé dans l’historique. | — |
| **D3** Montant différent | Direction et responsable planning, côté serveur : montant catalogue et montant convenu distincts, motif interne, accord daté et canal, auteur et date. Accueil : refus (403), montants masqués. Un montant modifié ne contourne jamais capacité, conflits ni règles. | — |
| **D5** Pas de confirmation par l’accueil | L’accueil prépare, prend en charge et propose. | — |
| **D4** Proposition valable 72 h | Rappel à 48 h, expiration à 72 h, sans remise à zéro pour un renvoi identique, une fois malgré les traitements concurrents ; déplacement expiré : réservation conservée. Modèles d’e-mail dédiés. | Minuteur **uniquement** en préproduction (`PLANNING_PROPOSAL_DEADLINES=enabled`) ; activation en production prévue au plan de déploiement, non exécutée. |
| **D6/D7** Forfaits | Règles proposées ci-dessous, appliquées en préproduction. | Voir « Points encore indécidables ». |

## Règles d’espace proposées (29/11/2026)

**Statut** : règles **validées** (29–30/11/2026), **configurées en préproduction** sur six espaces fictifs équivalents (`mbl_demo`), **non publiées** : en production, les six espaces réels n’ont aucune règle. Application prévue par `script/apply-space-rules.ts` (correspondance explicite 10–15, simulation vérifiée le 30/11) dans le lot `docs/deploiement-planning.md`.

| Espace | Capacité totale | Préparation | Nettoyage | Délai minimum | Durées de location |
|---|---|---|---|---|---|
| Équilibre, Essentiel, Éclat, Signature, Élégance, Prestige | 5 personnes | 15 min | 15 min | 2 h avant le début | 1 h minimum puis pas de 30 min ; demi-journée 4 h ; journée 8 h |

Valeurs effectivement configurées (préproduction, `proposedSpaceRules` dans `shared/agenda.ts`) :

| Champ | Valeur | Remarque |
|---|---|---|
| `capacity` | 5 | toutes les personnes présentes (professionnel·le, formateur·rice, assistant·e·s, client·e·s ou apprenant·e·s) |
| `before` / `after` | 15 / 15 min | préparation avant, nettoyage après |
| `lead` | 60 min (décision du 13/12/2026 : réservation jusqu’à 1 h avant ; 120 min auparavant) | heure du serveur, à chaque confirmation, proposition et déplacement |
| `openings` | lun.–sam. 09:00–20:00 | D1 |
| `appointmentDays` | dimanche | D1 |
| `startStep` | 15 min | débuts 09:15, 09:30… |
| `rates` | heure : 60–630 min, pas de 30 ; demi-journée : 240 ; journée : 480 | 630 min = 09:15–19:45 (borne déduite des horaires et des marges, pas une règle nouvelle) |
| `hourlyOffer` | non | aucune offre horaire publiée : aucun prix horaire n’est calculé |

### Effets concrets des marges

- Occupation technique comprise dans les horaires : un créneau client ordinaire commence **au plus tôt à 09:15** et finit **au plus tard à 19:45** (affiché « créneaux client 09:15–19:45 » en vue Jour).
- Deux locations successives dans le même espace laissent **30 minutes** entre la fin de l’une et le début de l’autre. Ex. : client 10:00–12:00 → espace occupé 09:45–12:15 → prochain client au plus tôt 12:30.
- Un conflit peut venir de la seule marge (heures client sans chevauchement) : il est expliqué comme tel.
- Formations : mêmes marges et mêmes horaires ; chaque séance est contrôlée jour par jour. Blocages et fermetures n’ont pas de marge propre : la location garde la sienne (nettoyage terminé au début du blocage). Les marges enregistrées sur une occupation ne sont jamais ajoutées deux fois.
- Les marges ne sont ni facturées ni débitées d’un forfait.
- Dimanche : seule la plage convenue (créneau + marges) est ouverte, jamais toute la journée.

### Capacité

- Formulaire public : « Nombre total de personnes présentes, vous compris » (exemple : 1 formatrice + 4 apprenantes = 5). Le champ existait sous l’intitulé « Nombre total de personnes », sans préciser si le professionnel était inclus : les demandes existantes sont signalées, jamais réinterprétées.
- Sessions : nouveau champ « intervenant·e·s » ; places apprenant + intervenant·e·s ≤ 5. Le nombre d’apprenants n’est pas déduit automatiquement de 5.
- Fiches publiques de production (« 1 praticienne + 1 cliente », « + 3 clients », « + 4 clients ») : **non modifiées** avant déploiement autorisé. Le champ `spaces.capacity` alimente fiches, réservation, méta-descriptions et FAQ structurée : il sera aligné sur `spaceCapacityText` (« 5 personnes au total (professionnel·le et intervenant·e·s compris) ») par le même script. Formation avec un intervenant : 4 places apprenants au plus.

### Aucune dérogation par motif

| Situation | Confirmer · proposer · déplacer | Qui |
|---|---|---|
| Règles complètes, dans les plages (marges comprises), délai respecté | Oui | Planning, direction ; l’accueil propose seulement (D5) |
| Dimanche sur rendez-vous | Oui, avec accord daté, canal et plage convenue couvrant créneau + marges | Planning, direction ; l’accueil propose |
| Règles incomplètes, hors plages, délai non respecté, début non aligné | **Non** (409/400 ; « Confirmer » désactivé) | Personne, direction comprise |
| Session de formation hors règles | **Non** : le motif de dérogation de plage n’a plus d’effet | Personne |

L’ancien réglage « Dérogation (non validée) » reste désactivé par défaut.

### Outils pour les six espaces réels (non exécutés en production)

- `script/apply-space-rules.ts` : simulation par défaut ; `SPACE_RULES_APPLY=1 SPACE_RULES_EDITOR=<id direction>` applique la proposition (tracée comme une modification de règles). Refus en production sans `SPACE_RULES_PRODUCTION=confirmé`. Saisie manuelle équivalente : **Espaces › Règles d’ouverture d’un espace** (pas de durée et pas de début désormais éditables).
- `script/planning-rules-report.ts` : rapport d’incompatibilités en lecture seule (occupations à venir hors 09:15–19:45, écarts de moins de 30 min, demandes ouvertes face aux règles, demandes au-delà de 5 personnes, sessions dépassant la capacité, réconciliation des forfaits, forfaits sans date d’achat validée). Aucune réservation n’est annulée ni déplacée.
- `script/rollback-rehearsal.sh` : répétition du retour arrière après écritures sur base jetable fictive (réseau Docker dédié).

### Qui confirme quoi

| Étape | Qui |
|---|---|
| Dépôt d’une demande | Client sur le site ; accueil, planning ou direction pour une saisie |
| Prise en charge, réponse, proposition | Accueil, planning, direction |
| Confirmation directe (tarif ou forfait) | Responsable planning ou direction |
| Acceptation d’une proposition | Le client, dans les 72 h |
| Déplacer maintenant (accord daté) | Responsable planning ou direction |
| Annulation d’une réservation confirmée | Responsable planning ou direction ; le client pour un ancien créneau de forfait non commencé |
| Correction de crédit après le début d’un créneau | Direction seulement, motif obligatoire |
| Date d’achat validée d’un forfait | Direction seulement |

### D4 · Modèles d’e-mail dédiés

| Cas | Objet |
|---|---|
| Rappel 48 h · initiale | « Rappel : une proposition de créneau attend votre réponse » |
| Rappel 48 h · déplacement | « Rappel : une proposition de déplacement attend votre réponse » |
| Expiration 72 h · initiale | « Votre proposition de créneau a expiré » |
| Expiration 72 h · déplacement | « Proposition de déplacement expirée : votre réservation est maintenue » (aucune mention d’annulation) |

## Forfaits (D6/D7) : règles proposées appliquées en préproduction

| Sujet | Règle |
|---|---|
| Offres | 10, 30, 60 et 90 h, prix inchangés. Vente en ligne fermée (paiements désactivés). |
| Unité | Temps client en minutes, affiché en heures (« 2 h 30 »). Marges jamais débitées. Durées : 60 min minimum puis pas de 30. |
| Solde (source unique) | Crédit − heures des anciens créneaux confirmés − minutes des réservations du planning rattachées actives (`server/planning/balance.ts`). Utilisé par Mon compte, la réservation suivante et le registre. Le registre `credit_movements` trace sans jamais être additionné. |
| Rattachement au planning | À la confirmation d’une demande d’un client au compte rattaché, le planning ou la direction choisit « Régler avec un forfait » : débit à la confirmation, solde vérifié sous verrou, aucun montant. |
| Déplacement | Même durée : aucun mouvement. Plus long : seule la différence est débitée, solde vérifié (sinon refus, réservation conservée). Plus court : différence restituée. Exemple : 2 h → 2 h 30 = 30 min. |
| Annulation avant le début | Restitution de la consommation, une seule fois (double clic, rejeu). Rien pour un créneau jamais débité ou déjà annulé. |
| Après le début | Le client ne peut plus annuler pour récupérer ses heures ; le planning non plus. Correction explicite de la **direction**, motif obligatoire, tracée (`correction`). |
| Validité | 12 mois calendaires depuis la **date d’achat validée**, enregistrée par la direction (pièce justificative). Refusée avant la date d’entrée en vigueur (`FORFAIT_VALIDITY_FROM`) : aucune expiration rétroactive. Sans date fiable : aucune échéance, dossier signalé. À l’échéance : heures restantes visibles, indisponibles pour une nouvelle réservation ; réservations confirmées conservées. |
| Avis J-30 / J-7 | Un avis par forfait et par échéance, capturés dans Mailpit en préproduction (`FORFAIT_EXPIRY_NOTICES=enabled`). Aucun envoi ni minuteur en production. |
| Production | 1 forfait (30 h, annulé, payé), sans date de paiement enregistrée ; son créneau resté « confirmé » est déjà traité comme historique non bloquant. |

## Décisions validées le 30/11/2026 (préparation du déploiement)

| Sujet | Décision | Où |
|---|---|---|
| Location à l’heure | Aucune offre horaire publiée ; le 18 € en base n’est pas utilisé ; règlement par forfait ou montant convenu D3 (planning, direction, accord daté, tracé) | `hourlyOffer: false` (`shared/agenda.ts`) ; contrôle serveur « Règles proposées » |
| Validité des forfaits | 12 mois calendaires depuis l’achat validé, pour les achats à partir du déploiement ; entrée en vigueur = date réelle du déploiement (Europe/Paris), `FORFAIT_VALIDITY_FROM` fixée à ce moment ; jamais 2025-01-01 en production | `server/planning/credit.ts`, `balance.ts` ; plan §4 |
| Anciens forfaits | Aucune date inventée, aucune expiration rétroactive ; le forfait annulé reste annulé | aucune donnée modifiée |
| Après l’échéance | Réservations confirmées et débitées conservées même après l’échéance ; aucune nouvelle consommation ; heures et historique consultables | `useForfait`, `adjustForfaitUse`, Mon compte |
| Créneau commencé | Pas d’annulation client avec restitution ; correction de la direction seulement (motif, auteur, date, mouvement) ; aucun remboursement | `cancelForfaitSlot`, `correctForfaitUse` |
| Dimanche | Formations désactivées ; locations sur rendez-vous (accord daté, canal, plage couvrant les marges) | `sessions.ts`, `dossiers.ts` |
| Demi-journée | 4 h consécutives, sans plage imposée | `proposedSpaceRules` |
| Capacité | 5 personnes au total pour les six espaces | `proposedSpaceRules`, `spaceCapacityText` |

Seule question restante sans effet sur le lancement : aucun canal ne vend aujourd’hui de forfait (paiements en ligne désactivés) ; une date d’achat validée s’enregistre par l’API direction (`PUT /api/team/planning/forfaits/:id/purchase-date`), sans écran dédié.

## Lot 2 · extensions (non livrées)

1. **Glisser-déposer** dans la grille (préremplit « Déplacer »).
2. **Exports** CSV (réservations, demandes) : colonnes et destinataires à définir ; masquage des montants respecté.
3. **Indicateurs financiers** (direction) : dépend du suivi d’encaissement.

## Vérification

- `npm run planning:check` : PostgreSQL jetable (conteneur si `initdb` est absent), identités synthétiques distinctes, aucun SMTP.
- Recette navigateur : `bash script/verify-support-isolated.sh --planning-demo <port> <fichier>` lance un aperçu isolé avec le jeu fictif, puis `node script/browser-planning.mjs http://127.0.0.1:<port> <fichier> <captures>`.
- Jeu fictif : `script/seed-planning-demo.ts` (base jetable, base de démonstration `mbl_demo` ou base de recette ; `PLANNING_DEMO_RESET=1` retire seulement les données fictives).
- Préproduction partageable : `mbl_demo` (données et comptes fictifs uniquement), sélectionnée par `/opt/maisonbeauxlieux/env/preprod-demo.env` ; sans ce fichier, la préproduction revient sur `mbl_recette`. Tous les e-mails partent vers Mailpit (`SMTP_HOST` imposé).

## Migration

- `migrations/planning/0000_planning_accueil.sql` : quatre tables additives (`planning_roles`, `planning_settings`, `planning_decisions`, `planning_alerts`).
- `migrations/credit/0000_forfait_credit.sql` : `credit_movements`, `credit_uses`, `credit_validity`, `credit_notices` (module jamais appliqué en production : migration unique, additive).
- `migrations/agenda/0001_session_staff.sql` : colonne facultative `agenda_sessions.staff` (seule modification d’une table existante, additive et nulle par défaut).
- Règles d’espace : champs JSON facultatifs `startStep`, `hourlyOffer`, `rates[].step` (aucune migration).

Plan de déploiement et de retour arrière : `docs/deploiement-planning.md` (à relire, non exécuté).
