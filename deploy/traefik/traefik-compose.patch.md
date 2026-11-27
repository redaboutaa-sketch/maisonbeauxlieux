Modification proposée de /opt/traefik/docker-compose.yml (NON appliquée — redémarre le Traefik partagé, ~5 s pour tous les sites) :

    command:
      + - "--providers.file.directory=/dynamic"
      + - "--providers.file.watch=true"
    volumes:
      + - /opt/traefik/dynamic:/dynamic:ro
      + - /opt/maisonbeauxlieux/secrets/acme/config/live/maisonbeauxlieux.com:/certs/maisonbeauxlieux.com:ro
      + - /opt/maisonbeauxlieux/secrets/acme/config/archive/maisonbeauxlieux.com:/certs/archive/maisonbeauxlieux.com:ro
