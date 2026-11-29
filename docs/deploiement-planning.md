# Plan de déploiement · planning d’accueil, règles d’espace et forfaits

**Statut : à relire. Rien de ce document n’a été exécuté en production.** Chaque étape marquée « accord » attend un accord explicite de l’utilisateur ; aucune n’est implicite.

Production actuelle : image `maisonbeauxlieux:b602403`, base `mbl_prod`, aucune règle d’espace, aucun forfait actif (1 forfait annulé), aucune session de formation.

## 0. Préalables (accord)

1. Recette de la préproduction validée (`mbl_demo`, données fictives).
2. Fusion de la PR #2 dans `vps-migration`, puis image construite depuis le commit fusionné (étiquette = commit court).
3. Fenêtre de déploiement choisie ; Traefik, DNS et Stripe ne sont pas modifiés.
4. Décisions restantes tranchées ou explicitement reportées (voir `docs/planning.md`, « Points encore indécidables »).

## 1. Sauvegarde (avant toute écriture)

```sh
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
mkdir -p /opt/maisonbeauxlieux/backups/prod-pre-planning-$STAMP
docker exec mbl-db pg_dump -U mbl_admin -d mbl_prod -Fc -f /backups/prod-pre-planning-$STAMP/mbl_prod.dump
docker exec mbl-db pg_restore -l /backups/prod-pre-planning-$STAMP/mbl_prod.dump | grep -c "TABLE DATA"   # contrôle de lecture
```

Ne pas toucher aux sauvegardes de migration existantes.

## 2. Schéma (additif, accord)

Ordre, dans une transaction par fichier, sur `mbl_prod` (le script de développement refuse la production ; application manuelle relue) :

| Fichier | Effet |
|---|---|
| `migrations/planning/0000_planning_accueil.sql` | 4 tables `planning_*` |
| `migrations/credit/0000_forfait_credit.sql` | 4 tables `credit_*` |
| `migrations/agenda/0001_session_staff.sql` | colonne facultative `agenda_sessions.staff` |

```sh
for f in planning/0000_planning_accueil credit/0000_forfait_credit agenda/0001_session_staff; do
  sed 's/--> statement-breakpoint//' migrations/$f.sql | docker exec -i mbl-db psql -U mbl_admin -d mbl_prod -v ON_ERROR_STOP=1 --single-transaction
done
```

Contrôle : `\dt planning_*`, `\dt credit_*`, `\d agenda_sessions` (colonne `staff`, nulle).

## 3. Application (accord)

```sh
cd <dépôt fusionné> && APP_TAG=<commit> docker compose -f deploy/compose.yml --env-file /opt/maisonbeauxlieux/env/compose.env up -d --no-deps app-prod
```

Variables **non ajoutées** au premier déploiement : `PLANNING_PROPOSAL_DEADLINES`, `FORFAIT_EXPIRY_NOTICES`, `FORFAIT_VALIDITY_FROM`. Aucun minuteur ni envoi nouveau ne démarre.

Contrôles : page d’accueil, `/espaces`, `/tarifs`, `/connexion`, `/admin` en 200 ; journal sans erreur ; surveillance des 40 premières requêtes publiques.

## 4. Rôles (accord)

Direction : accorder nommément « responsable planning » et « accueil » (Plus › Équipe et accès) aux comptes vérifiés.

## 5. Règles des six espaces (accord séparé)

```sh
# Simulation (aucune écriture)
docker run --rm --network maisonbeauxlieux_internal --env-file <DATABASE_URL de production seule> -v <dépôt>:/app:ro -w /app node:22-bookworm-slim ./node_modules/.bin/tsx script/apply-space-rules.ts
# Rapport d'incompatibilités (lecture seule)
... -e PGOPTIONS="-c default_transaction_read_only=on" ... tsx script/planning-rules-report.ts
# Application, après accord : SPACE_RULES_APPLY=1 SPACE_RULES_EDITOR=<id direction> SPACE_RULES_PRODUCTION=confirmé
```

Chaque modification est tracée (`agenda_events`, champ `policy`, ancienne valeur conservée). Aucune réservation n’est annulée ni déplacée ; les cas du rapport sont traités un par un.

## 6. Textes publics de capacité (accord)

Remplacer, dans **Espaces**, « 1 praticienne + 1 cliente » / « + 3 clients » / « + 4 clients » par « 5 personnes au total (professionnel·le compris·e) ». La mention « valables 12 mois » de la page Tarifs reste à confirmer avec la règle de validité.

## 7. Activations différées (accord chacune)

| Variable | Effet | Prérequis |
|---|---|---|
| `PLANNING_PROPOSAL_DEADLINES=enabled` | Rappels 48 h et expirations 72 h (D4) | Relecture des modèles d’e-mail ; file SMTP de production opérationnelle |
| `FORFAIT_VALIDITY_FROM=<date>` | Enregistrement des dates d’achat validées (aucune antérieure à cette date) | Décision sur la date d’entrée en vigueur et sur la mention Tarifs |
| `FORFAIT_EXPIRY_NOTICES=enabled` | Avis J-30 / J-7 | La précédente ; vente de forfaits rouverte |

La vente en ligne et les paiements restent fermés (aucun changement Stripe).

## 8. Retour arrière

| Niveau | Action | Données |
|---|---|---|
| Application | `APP_TAG=b602403 docker compose … up -d --no-deps app-prod` | Les nouvelles tables et la colonne `staff` restent en place, ignorées par l’ancienne version |
| Règles d’espace | Supprimer les lignes `agenda_policies` des six espaces (ou restaurer la valeur précédente tracée dans `agenda_events`) | Aucune réservation touchée |
| Minuteurs | Retirer la variable, recréer le conteneur | Les traces restent |
| Schéma (dernier recours) | `pg_restore` de la sauvegarde de l’étape 1 | Perte des écritures postérieures : à n’utiliser qu’après accord |
