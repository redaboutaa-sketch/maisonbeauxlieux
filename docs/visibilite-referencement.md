# Visibilité et référencement

Administration › Plus › Visibilité et référencement (compte administrateur seulement).

| Rubrique | Rôle |
|---|---|
| Performances | Relevés Search Console : 7, 28, 90 jours, période précédente, pôles, objectifs, demandes reçues |
| Pages | Titre, description, introduction des pages de location, indexation, mots-clés suivis |
| Fiches formation | Informations pédagogiques validées, FAQ, programme PDF ; affichées après la case « Informations validées » |
| Articles | Conseils et actualités ; `/conseils` reste en noindex et hors menu sans article publié |
| Redirections | 301 internes ; une page active ne peut pas être redirigée |

## Données

Tables additives `seo_*` (`migrations/seo/0000_visibilite.sql`). Tables absentes ou illisibles : le site garde les textes du code.
Les prix ne sont jamais recopiés : ils viennent de `/api/tarifs`.

## Search Console

- Import : Performances › une seule période › Exporter › Télécharger en CSV, puis envoi du ZIP. La période est lue dans le graphique.
- Une même date présente dans deux relevés n'est comptée qu'une fois (le plus récent fait foi).
- La répartition par pôle est faite sur les pages, pas sur les requêtes.
- API facultative, lecture seule : `GSC_SERVICE_ACCOUNT_FILE` (chemin d'une clé montée dans le conteneur) et `GSC_SITE`
  (défaut `sc-domain:maisonbeauxlieux.com`). Le propriétaire doit d'abord autoriser ce compte de service.

## Déploiement

1. Sauvegarde, puis migration avant l'image :
   `sed 's/--> statement-breakpoint//' migrations/seo/0000_visibilite.sql | docker exec -i mbl-db psql -U mbl_admin -d <base> -v ON_ERROR_STOP=1 --single-transaction`
2. Image, puis contrôle : `npm run seo:check -- <origine>`.
3. Brouillons d'articles : `script/seed-articles.ts` (simulation par défaut).

Retour arrière : image précédente. Les tables `seo_*` peuvent rester en place.

## Contrôle

`npm run visibilite:check` (base jetable, aucun appel à Google).

## Suivi et assistants IA

Tables additives `geo_visits` (compteurs par jour, assistant et page, sans donnée personnelle) et `geo_citations` (relevés manuels) :
`migrations/geo/0000_assistants.sql`, à appliquer avant l'image, comme `migrations/seo/`. Retour arrière : image précédente, tables conservées.

Comparer deux versions sur la même base : `node script/compare-seo.mjs <avant> <après> <sortie.md>`.

## Formations en brouillon et parcours onglerie

- `migrations/seo/0001_materiel_formatrice.sql` : deux colonnes facultatives (matériel fourni, présentation de la formatrice), à appliquer avant l'image. Retour arrière : image précédente, colonnes conservées.
- Administration › Contenu du site › Formations : création d'un brouillon (`trainings.is_active = false`), publication refusée tant que description, durée, public, programme ou tarif manque ; retrait refusé si une session à venir est publiée.
- Parcours onglerie : `site_content` (`parcours` / `onglerie`), jamais servi par `/api/content`. `/formation-prothesiste-ongulaire-lille` renvoie vers les formations d'onglerie tant que le comparatif n'est pas publié. Un niveau lié à une formation reprend sa durée et son tarif.
