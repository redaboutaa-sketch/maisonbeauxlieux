# Photos individuelles des espaces

## Cause
`spaces.image_url` existait mais n’était **ni modifiable** dans l’administration (la mise à jour d’un espace l’ignorait) **ni renseigné** (vide pour les 6 espaces).
`spaceImage()` retombait donc, pour tous les espaces, sur le même visuel statique `/images/section-cabin.png`.
Les images de « Contenu du site » (`site_content`, section `images`) sont des visuels de pages, sans lien avec les espaces.

## Mécanisme
- **Photo individuelle.** `spaces.image_url` reçoit `/media/espaces/<uuid>.<jpg|png|webp>`. Le fichier est enregistré dans `media_space_photos`, en base : c’est le stockage durable du projet, comme les images du contenu du site, et il survit aux redéploiements.
- **Un envoi = un enregistrement.** Chaque envoi crée un nouvel enregistrement, avec un identifiant unique et une empreinte SHA-256 ; aucun fichier n’est écrasé.
- **Écriture atomique.** Le fichier et la référence sont écrits dans **la même transaction** : un échec n’enregistre rien et conserve l’ancienne photo, sans fichier orphelin.
- **Repli (règle commune, `shared/seo.ts` : `spaceImage`).** On utilise la photo individuelle si elle existe, sinon le visuel de repli existant. La même règle sert au site, au référencement (og:image), à l’API, à l’application coworking et à l’aperçu de l’administration.
- **Texte alternatif.** Colonne facultative `spaces.image_alt`. À défaut, le texte construit avec le nom de l’espace est utilisé (`spaceImageAlt`).
- **Contrôles serveur.** Réservé à la direction (`users.role = admin`). Le contenu est vérifié par les premiers octets (JPEG, PNG, WebP), avec une taille de 5 Mo au plus.
- **Diffusion.** `GET /media/espaces/:fichier` répond avec le type réel, `nosniff` et un cache immuable. Une nouvelle photo a une nouvelle adresse : aucun vidage de cache n’est nécessaire. Cette adresse est aussi servie sur l’hôte de l’application.
- **Retrait.** Seul l’espace concerné revient au repli. Le fichier est conservé (historique, retour arrière).

Routes ajoutées :
- `POST /api/admin/spaces/:id/photo`
- `DELETE /api/admin/spaces/:id/photo`
- `PUT /api/admin/spaces/:id/photo-alt`
- `GET /media/espaces/:fichier`

## Où modifier
Administration › Plus › Contenu du site, à deux endroits :
- onglet **Images**, rubrique **Photos des espaces** ;
- onglet **Espaces**, en tête de la fiche de chaque espace.

## Migration (additive, aucune donnée existante modifiée)
```sh
for f in media/0000_space_photos media/0001_space_image_alt; do
  sed 's/--> statement-breakpoint//' migrations/$f.sql | docker exec -i mbl-db psql -U mbl_admin -d mbl_prod -v ON_ERROR_STOP=1 --single-transaction
done
```
Ordre : la migration **avant** l’image (la nouvelle version lit `image_alt`).
Retour arrière : image précédente. L’ancienne version ignore la table et la colonne. Les espaces ayant une photo continueraient à l’afficher, car `image_url` était déjà lu ; seule l’adresse `/media` deviendrait introuvable. Il faut donc retirer les photos avant de revenir en arrière, ou accepter des images absentes. Ne jamais restaurer une sauvegarde par-dessus la production.

## Recette
- `npm run photos:check` : 9 groupes.
- `script/browser-space-photos.mjs` : 10 contrôles, envoi réel dans l’administration puis affichage sur le site et dans l’application.
