#!/usr/bin/env bash
# Hook certbot DNS-01 manuel : publie la valeur attendue puis attend sa visibilité sur les NS autoritaires (72 h max).
set -u
D=/opt/maisonbeauxlieux/secrets/acme
printf '_acme-challenge.%s\tTXT\t%s\n' "$CERTBOT_DOMAIN" "$CERTBOT_VALIDATION" >> "$D/txt-a-saisir.tsv"
for i in $(seq 1 4320); do
  ok=1; for ns in athena.dns-parking.com apollo.dns-parking.com; do
    dig +short TXT "_acme-challenge.$CERTBOT_DOMAIN" @"$ns" | tr -d '"' | grep -qxF "$CERTBOT_VALIDATION" || ok=0; done
  [ $ok = 1 ] && { echo "$(date -u +%FT%TZ) TXT visible" >> "$D/hook.log"; sleep 30; exit 0; }
  sleep 60
done
exit 1
