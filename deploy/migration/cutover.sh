#!/usr/bin/env bash
# Bascule Replit -> VPS, par phases. Chaque phase exige un accord explicite.
#   freeze   : base Replit en lecture seule (+ coupure des connexions existantes), relevé de la dernière demande
#   final    : sauvegarde finale, restauration dans mbl_prod, contrôles 60 tables + dernière demande
#   expose   : démarre mbl-app-prod derrière Traefik pour maisonbeauxlieux.com / www
#   unfreeze : RETOUR ARRIÈRE — rouvre les écritures sur Replit (seulement si le VPS n'a reçu aucune écriture)
set -euo pipefail
ROOT=/opt/maisonbeauxlieux; URLF=${URLF:-$ROOT/secrets/replit-prod.url}; URL=$(tr -d '\r\n' < "$URLF")
STATE=${STATE:-$ROOT/backups}
DC="docker compose -f $ROOT/repo/deploy/compose.yml --env-file $ROOT/env/compose.env --profile prod"
export PGSSLMODE=${PGSSLMODE:-require} PGCONNECT_TIMEOUT=15 PGAPPNAME=mbl-cutover
R(){ PGOPTIONS="-c default_transaction_read_only=on" psql "$URL" -XAtq -v ON_ERROR_STOP=1 -c "$1"; }
case "${1:-}" in
freeze)
  date -u +%FT%TZ > $STATE/freeze-start.txt
  T0=$(psql "$URL" -XAtq -v ON_ERROR_STOP=1 -c "DO \$\$BEGIN EXECUTE format('ALTER DATABASE %I SET default_transaction_read_only = on', current_database()); END\$\$" -c "SELECT now()" | tail -1) \
    || { echo "GEL IMPOSSIBLE (ALTER DATABASE refusé) : rien n'a changé"; exit 10; }
  psql "$URL" -XAtq -v ON_ERROR_STOP=1 -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid()" >/dev/null \
    || { echo "COUPURE DES CONNEXIONS IMPOSSIBLE : réouverture"; "$0" unfreeze; exit 11; }
  sleep 1
  LEFT=$(psql "$URL" -XAtq -c "SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() AND backend_type='client backend' AND backend_start < '$T0'")
  [ "$LEFT" = 0 ] || { echo "$LEFT connexion(s) antérieure(s) toujours ouvertes : réouverture"; "$0" unfreeze; exit 12; }
  [ "$(psql "$URL" -XAtq -c 'SHOW default_transaction_read_only')" = on ] || { echo "nouvelle connexion non gelée : réouverture"; "$0" unfreeze; exit 13; }
  if psql "$URL" -XAtq -v ON_ERROR_STOP=1 -c "UPDATE app_content_updates SET id = id WHERE false" >/dev/null 2>&1; then
    echo "ÉCRITURE ENCORE ACCEPTÉE : réouverture"; "$0" unfreeze; exit 14; fi
  echo "Gel effectif : écriture refusée sur une nouvelle connexion"
  R "SELECT reference, created_at FROM support_threads ORDER BY created_at DESC LIMIT 1" > $STATE/last-request.txt
  echo "dernière demande : $(cut -c1-7 $STATE/last-request.txt)…" ;;
final)
  # Reprise possible sur une sauvegarde finale déjà faite : cutover.sh final <dossier>
  if [ -n "${2:-}" ]; then D=$(realpath "$2"); else OUTS=$($ROOT/repo/deploy/migration/snapshot.sh final); D=${OUTS%%$'\n'*}; fi
  [ -s "$D/prod.dump" ] && [ -s "$D/counts.tsv" ] || { echo "Sauvegarde finale introuvable : $D"; exit 1; }
  $DC stop app-prod >/dev/null 2>&1 || true
  docker exec mbl-db psql -U mbl_admin -d postgres -qc "DROP DATABASE IF EXISTS mbl_prod_rehearsal" -c "ALTER DATABASE mbl_prod RENAME TO mbl_prod_rehearsal" 2>/dev/null || true
  $ROOT/repo/deploy/migration/restore-verify.sh "$D" mbl_prod
  N=$(grep -c ' identique$' "$D/compare-mbl_prod.txt"); T=$(wc -l < "$D/compare-mbl_prod.txt")
  REF=$(cut -f1 -d'|' $ROOT/backups/last-request.txt | cut -f1)
  F=$(docker exec mbl-db psql -U mbl_admin -XAtq -d mbl_prod -c "SELECT count(*) FROM support_threads WHERE reference='$REF'")
  echo "tables identiques $N/$T ; dernière demande présente : $F"
  [ "$N" = "$T" ] && [ "$F" = 1 ] && echo "CONTRÔLES OK" || { echo "CONTRÔLES EN ÉCHEC : lancer « cutover.sh unfreeze »"; exit 1; } ;;
expose)
  sed -i 's/^MBL_PROD_TRAEFIK=.*/MBL_PROD_TRAEFIK=true/' $ROOT/env/compose.env
  $DC up -d app-prod ;;
unfreeze)
  PGOPTIONS="-c default_transaction_read_only=off" psql "$URL" -XAtq -v ON_ERROR_STOP=1 -c "DO \$\$BEGIN EXECUTE format('ALTER DATABASE %I RESET default_transaction_read_only', current_database()); END\$\$"
  # les connexions ouvertes pendant le gel restent en lecture seule : les couper (le pool de l'app se reconnecte)
  psql "$URL" -XAtq -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() AND backend_type='client backend'" >/dev/null || true
  psql "$URL" -XAtq -v ON_ERROR_STOP=1 -c "UPDATE app_content_updates SET id = id WHERE false" >/dev/null \
    || { echo "RÉOUVERTURE NON CONFIRMÉE : écriture toujours refusée"; exit 20; }
  echo "Replit rouvert : écriture acceptée sur une nouvelle connexion" ;;
*) echo "usage: $0 freeze|final|expose|unfreeze"; exit 2 ;;
esac
