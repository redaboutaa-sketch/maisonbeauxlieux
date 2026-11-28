Modification de /opt/traefik/docker-compose.yml (appliquée le 2026-11-28 avec accord ; sauvegarde : docker-compose.yml.bak-20261128) :

    command:
      + - "--providers.file.directory=/dynamic"
      + - "--providers.file.watch=true"
    volumes:
      + - /opt/traefik/dynamic:/dynamic:ro
      + - /opt/maisonbeauxlieux/secrets/acme/config/live/maisonbeauxlieux.com:/certs/live/maisonbeauxlieux.com:ro
      + - /opt/maisonbeauxlieux/secrets/acme/config/archive/maisonbeauxlieux.com:/certs/archive/maisonbeauxlieux.com:ro

Les liens live/*.pem de certbot sont relatifs (../../archive/...) : live/ et archive/
doivent être montés côte à côte sous /certs.
