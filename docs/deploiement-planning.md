# Lot de déploiement unique · planning d’accueil, règles d’espace, forfaits

**Statut : prêt à relire, non exécuté.** Ce plan est conçu pour être autorisé en une seule fois. Une fois autorisé, chaque commande listée est couverte ; tout écart (résultat différent de l’attendu, opération destructive non prévue, changement hors périmètre) arrête l’exécution et est signalé avant de poursuivre.

Légende : **[lecture]** sans effet · **[écriture]** modifie la production · **[réel]** crée une vraie demande ou un vrai e-mail (aucune n’est prévue).

## 0. Références (vérifiées le 30/11/2026)

| Élément | Valeur |
|---|---|
| Branche / PR | `feature/planning-accueil`, PR #2 (brouillon) → `vps-migration` |
| Tête de branche | voir `git rev-parse --short origin/feature/planning-accueil` au moment de l’autorisation (dernière vérifiée : rapport de livraison) |
| Base distante | `origin/vps-migration` = `b2eb802` ; fusion en avance rapide possible (base commune = tête distante) |
| Commits de base inclus | `d1972ea`, `151e5e1` (sauvegarde quotidienne, redirection www préparée non activée) : présents sur `vps-migration` **local** (`/opt/maisonbeauxlieux/repo`), jamais poussés ; ils entrent avec la PR |
| Production | image `maisonbeauxlieux:b602403` ; les 9 commits `b602403..b2eb802` ne touchent que `deploy/`, `Dockerfile`, `.env.example` (aucun code applicatif) |
| Image à déployer | construite depuis le commit fusionné : `maisonbeauxlieux:<sha fusionné>` (label `org.opencontainers.image.revision`). Le code applicatif doit être identique à l’image recettée en préproduction : `git diff --stat <image préprod> <sha fusionné> -- server client shared package.json package-lock.json` doit être vide |
| Contrôles | `planning:check` 25/25, `agenda`/`support`/`reviews`/`indicators` OK, `tsc` et build OK, navigateur 75–76/76 (isolé et préproduction), répétition du retour arrière (base jetable) |

## 1. Préparation (veille ou jour J)

1. **[lecture]** Fusionner la PR (accord final), construire l’image, mettre `/opt/maisonbeauxlieux/repo` sur le commit fusionné (`git pull --ff-only`) : la sauvegarde planifiée exécute ses scripts depuis ce dépôt ; `deploy/compose.yml` n’y change que le service de préproduction.
2. **[lecture]** Simulation des règles et rapport, base de production en lecture seule (`PGOPTIONS=-c default_transaction_read_only=on`, seule variable `DATABASE_URL` de `env/prod.env`) :
   ```sh
   docker run --rm --network maisonbeauxlieux_internal --env-file <fichier temporaire : DATABASE_URL + PGOPTIONS> -e NODE_ENV=development \
     -v /opt/maisonbeauxlieux/repo:/app:ro -w /app node:22-bookworm-slim ./node_modules/.bin/tsx script/apply-space-rules.ts
   … script/planning-rules-report.ts
   ```
   Attendu : six lignes « règles à créer », correspondance `10=espace-equilibre … 15=espace-prestige` acceptée ; rapport sans occupation incompatible. Demandes ouvertes non conformes : signalées (au 30/11 : 2 sur créneaux passés, 2 à reproposer), jamais modifiées.
3. **[lecture]** Compte direction pour la trace : `select id from users where role = 'admin'` (au 30/11 : `8`).
4. **[lecture]** Comptes des futurs « responsable planning » et « accueil » : identités à fournir par la direction.

## 2. Sauvegarde et exploitabilité [écriture hors base]

```sh
bash /opt/maisonbeauxlieux/repo/deploy/backup/backup-prod.sh      # instantané cohérent, empreintes table par table
bash /opt/maisonbeauxlieux/repo/deploy/backup/restore-check.sh    # restauration dans mbl_restorecheck isolée, comparaison, suppression
```
Attendu : deux lignes `OK` ; « N tables identiques ». Les sauvegardes de migration (`backups/2026*`) ne sont pas touchées.

## 3. Migrations [écriture, additives]

| Fichier | Effet | Compatibilité avec `b602403` | Réversibilité |
|---|---|---|---|
| `migrations/planning/0000_planning_accueil.sql` | 4 tables `planning_*` | ignorées (prouvé : répétition) | conservées au retour arrière |
| `migrations/credit/0000_forfait_credit.sql` | 4 tables `credit_*` | ignorées ; **mais** les consommations qu’elles portent ne sont pas lues (voir §10) | conservées |
| `migrations/agenda/0001_session_staff.sql` | colonne nulle `agenda_sessions.staff` | sans effet (sélections explicites) | conservée |

```sh
cd /opt/maisonbeauxlieux/repo
for f in planning/0000_planning_accueil credit/0000_forfait_credit agenda/0001_session_staff; do
  sed 's/--> statement-breakpoint//' migrations/$f.sql | docker exec -i mbl-db psql -U mbl_admin -d mbl_prod -v ON_ERROR_STOP=1 --single-transaction
done
```
Contrôle **[lecture]** : `\dt planning_*`, `\dt credit_*`, `\d agenda_sessions`. Aucune instruction `DROP`/`ALTER ... TYPE` ; aucune donnée existante modifiée. Ordre imposé : migrations **avant** l’image (la nouvelle version lit ces tables).

## 4. Image et configuration [écriture]

1. Date d’entrée en vigueur de la validité des forfaits = jour réel du déploiement, Europe/Paris :
   ```sh
   echo "FORFAIT_VALIDITY_FROM=$(TZ=Europe/Paris date +%F)" >> /opt/maisonbeauxlieux/env/prod.env   # jamais 2025-01-01 (valeur de démonstration)
   ```
   Effet : seule la direction peut enregistrer une date d’achat validée, à partir de ce jour. Aucun forfait existant ne reçoit de date ; aucune échéance ne s’applique sans enregistrement.
2. Variables **absentes** (vérifier) : `PLANNING_PROPOSAL_DEADLINES`, `FORFAIT_EXPIRY_NOTICES`. Aucun minuteur nouveau ne démarre.
3. Changement d’image, puis **immédiatement** l’étape 5 (la nouvelle version refuse toute confirmation tant que les règles manquent ; fenêtre visée < 5 min, les demandes publiques restent reçues) :
   ```sh
   cd /opt/maisonbeauxlieux/repo && APP_TAG=<sha fusionné> docker compose -f deploy/compose.yml --env-file /opt/maisonbeauxlieux/env/compose.env up -d --no-deps app-prod
   docker exec mbl-app-prod sh -c 'echo $FORFAIT_VALIDITY_FROM ${PLANNING_PROPOSAL_DEADLINES:-absent} ${FORFAIT_EXPIRY_NOTICES:-absent}'
   ```
   Les règles ne sont **pas** appliquées avant le changement d’image : l’ancienne version calculerait un prix horaire de 18 € à partir de la règle « heure » (constaté : devis 2 h = 36,00 € en répétition).

## 5. Règles des six espaces et textes publics [écriture]

```sh
… -e SPACE_RULES_APPLY=1 -e SPACE_RULES_EDITOR=8 -e SPACE_RULES_PRODUCTION=confirmé … tsx script/apply-space-rules.ts
```
Tout ou rien, idempotent (une relance n’écrit rien), trace `agenda_events` (`policy`, `space_capacity_text`, ancienne valeur conservée). Capacité publique : « 5 personnes au total (professionnel·le et intervenant·e·s compris) », reprise par les fiches, la réservation, les méta-descriptions et la FAQ structurée. Texte Tarifs (« 12 mois calendaires à compter de leur achat validé ») livré avec l’image.

Puis rôles (direction, Plus › Équipe et accès) : « responsable planning » et « accueil » aux comptes désignés. Contrôle **[lecture]** : rapport relancé.

## 6. Contrôles de fonctionnement

**[lecture]** : `/`, `/espaces`, `/espaces/espace-essentiel`, `/tarifs`, `/connexion`, `/admin` en 200 ; capacité affichée ; devis publics (`POST /api/agenda/rental/quote`, sans écriture) : 09:15–10:15 accepté, 09:00–10:00 refusé (marges), demi-journée 4 h = prix catalogue, heure = aucun prix, 6 personnes refusé ; connexion direction ; planning (semaine, jour, mobile), fiche d’une demande, règles visibles ; compte accueil : pas de « Confirmer », montants masqués ; `GET /api/team/planning/forfaits?booking=10` : forfait annulé, solde inchangé.

**[réel] — non prévus** : déposer une demande, confirmer, proposer, annuler (créent des fils et des e-mails réels). À ne faire qu’avec un compte et une adresse internes désignés.

## 7. Activations différées (étape distincte, après vérifications)

| Activation | Vérifier avant | Commande |
|---|---|---|
| Rappels 48 h / expirations 72 h (D4) | `select thread_id, status, proposal from agenda_dossiers where proposal is not null` et date d’émission : toute proposition émise il y a plus de 48/72 h reçoit au premier passage un rappel ou une expiration réels ; destinataires = adresses réelles des demandes | `PLANNING_PROPOSAL_DEADLINES=enabled` dans `prod.env`, recréer `app-prod` |
| Avis J-30 / J-7 | `select * from credit_validity` : sans date enregistrée, aucun avis ; vérifier chaque échéance et l’adresse du titulaire | `FORFAIT_EXPIRY_NOTICES=enabled`, recréer `app-prod` |

Au 30/11 : aucune proposition en cours, aucune date de validité enregistrée.

## 8. Surveillance

40 requêtes publiques à 1 s pendant chaque recréation (200 attendu) ; journaux `docker logs mbl-app-prod` ; sauvegarde 03:15 et test de restauration du dimanche ; rapport en lecture seule le lendemain.

## 9. Retour arrière (répété sur base jetable, `script/rollback-rehearsal.sh`)

1. **[écriture]** Exporter puis retirer les règles des six espaces (sinon l’ancienne version publie un prix horaire et ignore les marges) :
   ```sh
   docker exec mbl-db psql -U mbl_admin -d mbl_prod -tAc "copy (select row_to_json(p) from agenda_policies p where space_id between 10 and 15) to stdout" > /opt/maisonbeauxlieux/backups/regles-avant-retour-$(date -u +%Y%m%dT%H%M%SZ).jsonl
   docker exec mbl-db psql -U mbl_admin -d mbl_prod -c "delete from agenda_policies where space_id between 10 and 15"
   ```
2. **[écriture]** `APP_TAG=b602403 … up -d --no-deps app-prod`. Tables, colonne et textes de capacité restent en place.
3. Limites constatées après écritures (répétition) :
   - Mon compte, ancienne version : les heures consommées par des réservations du planning ne sont pas déduites (solde affiché 5 h au lieu de 0 h). Elles ne sont pas consommables : l’ancienne version refuse toute création de créneau de forfait (503).
   - Une réservation réglée par forfait annulée ou déplacée par l’ancienne version garde sa consommation : signalée par le rapport au retour sur la nouvelle version, corrigée explicitement par la direction (tracée, une seule fois).
   - L’ancienne version accepte les dérogations par motif et l’annulation client d’un créneau commencé : consigne d’équipe pendant la période de retour.
4. Retour sur la nouvelle version : réappliquer les règles (idempotent), relancer le rapport (section « Réconciliation des forfaits »), traiter chaque écart.

Aucune restauration de sauvegarde sur la production, aucune suppression d’écriture client.
