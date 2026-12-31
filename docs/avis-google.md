# Avis Google

Administration › Plus › Visibilité et référencement › **Avis Google** (compte administrateur seulement).

## Fonctionnement

| Accès configuré | Avis affichés | Conservation | Coût |
|---|---|---|---|
| Aucun | Aucun : seulement les liens vers la fiche et le formulaire | – | 0 |
| Places API (New) | 5 au plus, choisis et classés par Google, avec la note et le total réels | Aucune (interdite par Google) : un appel par visite où le bloc approche de l'écran | 1 000 appels gratuits par mois ; le site s'arrête à 900 |
| Business Profile API | Les 12 plus récents, avec la note et le total réels | En mémoire seulement, relus toutes les 6 heures, 7 jours au plus | Aucun appel facturé |

- Business Profile est prioritaire si les deux accès existent. `GOOGLE_REVIEWS_SOURCE=places` ou `business` force le choix.
- Aucun avis n'est enregistré en base. Les tables `google_*` contiennent les réglages, les compteurs et l'historique des demandes.
- Aucun tri par note. Aucun balisage `Review` ou `AggregateRating`. Les avis concernent l'établissement, jamais une formation ou un espace.
- Les photos des auteurs passent par le site : l'adresse IP des visiteurs n'est pas transmise à Google.
- Panne, quota ou plafond : la page reste intacte et garde ses liens.

## Variables (serveur uniquement)

| Clé | Usage |
|---|---|
| `GOOGLE_PLACES_API_KEY` | Clé limitée à « Places API (New) » et à l'adresse IP du serveur |
| `GOOGLE_PLACES_MONTHLY_CAP` | 900 par défaut ; 1 000 au maximum, quelle que soit la valeur |
| `GOOGLE_BUSINESS_CREDENTIALS_FILE` | Fichier JSON monté dans le conteneur : `client_id`, `client_secret`, `refresh_token` |
| `GOOGLE_BUSINESS_LOCATION` | `accounts/…/locations/…` |
| `GOOGLE_REVIEWS_SOURCE=demo` | Exemples de mise en page ; refusés hors bases `mbl_demo` et `mbl_test` |
| `GOOGLE_REVIEW_REQUESTS_MODE=enabled` | Verrou serveur des demandes d'avis, en plus de l'activation dans l'administration |

## Demandes d'avis

Désactivées par défaut. Une demande par prestation terminée après l'activation, une par personne tous les 6 mois. Annulations exclues, lien de refus dans chaque e-mail. Si `REVIEW_INVITES_MODE=enabled`, les invitations du site remplacent la demande Google.

## Déploiement et retour arrière

1. Sauvegarde, puis migration **avant** l'image :
   `sed 's/--> statement-breakpoint//' migrations/google/0000_avis_google.sql | docker exec -i mbl-db psql -U mbl_admin -d <base> -v ON_ERROR_STOP=1 --single-transaction`
2. Image. Retour arrière : image précédente ; les tables `google_*` peuvent rester.

Recette : `npm run avis-google:check` (base jetable, Google simulé, aucun e-mail).

Règles : [Places, attribution et avis](https://developers.google.com/maps/documentation/places/web-service/policies), [usages permis dans l'EEE](https://cloud.google.com/terms/maps-platform/eea-places-api-permitted-uses), [Business Profile](https://developers.google.com/my-business/content/policies), [prix](https://developers.google.com/maps/billing-and-pricing/pricing).
