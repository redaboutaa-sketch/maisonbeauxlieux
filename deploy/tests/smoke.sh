#!/usr/bin/env bash
# Parcours synthétique : accueil → compte → admin → contact → dossier → réponse → e-mail capturé.
# Usage : smoke.sh <base_url> <db_name>   (identifiants lus dans /opt/maisonbeauxlieux/{env,secrets})
set -euo pipefail
U=$1; DB=$2; ROOT=/opt/maisonbeauxlieux
B=$(sed -n 's/^Mot de passe : //p' $ROOT/secrets/preprod-basic-auth.txt)
J=$(mktemp -d); trap 'rm -rf $J' EXIT
TAG="test-$(date +%s)"; EMAIL="synthetique+$TAG@example.test"; PW=$(openssl rand -hex 12)
c(){ curl -s -u "recette:$B" -b $J/ck -c $J/ck -H 'Content-Type: application/json' -H "Origin: $U" -H 'X-Site-Request: 1' "$@"; }
ok(){ echo "OK  $*"; }; ko(){ echo "ÉCHEC $*"; exit 1; }
[ "$(curl -s -o /dev/null -w '%{http_code}' $U/)" = 401 ] && ok "accès sans mot de passe refusé (401)"
h=$(c -o $J/home -w '%{http_code}' $U/); grep -q "Maison" $J/home && [ $h = 200 ] && ok "accueil 200"
c -o /dev/null -w '' -X POST $U/api/auth/register -d "{\"firstName\":\"Test\",\"lastName\":\"Synthetique\",\"email\":\"$EMAIL\",\"password\":\"$PW\"}"
docker exec mbl-db psql -U mbl_admin -d $DB -qAtc "update users set role='admin' where email='$EMAIL'" >/dev/null
c -X POST $U/api/auth/logout -o /dev/null
c -X POST $U/api/auth/login -d "{\"email\":\"$EMAIL\",\"password\":\"$PW\"}" -o /dev/null
c $U/api/auth/me | grep -q '"role":"admin"' && ok "connexion administrateur synthétique ($EMAIL)" || ko "connexion admin"
KEY=$(cat /proc/sys/kernel/random/uuid)
c -X POST $U/api/contact -d "{\"key\":\"$KEY\",\"name\":\"TEST SYNTHETIQUE\",\"email\":\"client+$TAG@example.test\",\"category\":\"formation\",\"subject\":\"[TEST SYNTHÉTIQUE] $TAG\",\"message\":\"Demande synthétique de recette VPS, à ignorer.\"}" > $J/contact
REF=$(grep -oE 'MB-[A-F0-9]{16}' $J/contact | head -1); [ -n "$REF" ] && ok "formulaire contact → référence $REF" || { cat $J/contact; ko contact; }
c -X POST $U/api/team/support/search -d "{\"q\":\"$REF\"}" > $J/list
TID=$(grep -oE '"id":"[0-9a-f-]{36}"' $J/list | head -1 | cut -d'"' -f4); [ -n "$TID" ] && ok "dossier visible dans l'administration ($TID)" || { head -c 400 $J/list; ko search; }
c $U/api/team/support/threads/$TID | grep -q "Demande synthétique" && ok "détail du dossier lisible"
c -X POST $U/api/team/support/threads/$TID/reply -d "{\"key\":\"$(cat /proc/sys/kernel/random/uuid)\",\"message\":\"Réponse synthétique\"}" -o /dev/null -w 'reply %{http_code}\n'
c -X POST $U/api/auth/forgot-password -d "{\"email\":\"$EMAIL\"}" -o /dev/null -w 'forgot %{http_code}\n'
echo "TAG=$TAG REF=$REF THREAD=$TID"
