# Fiche App Store — Maison Beaux Lieux (iOS)

Dossier de préparation de la fiche App Store Connect. Rien ici n'est publié automatiquement : chaque champ se saisit à la main dans App Store Connect, et la soumission App Review reste une décision humaine.

| Élément | Valeur |
|---|---|
| App | Maison Beaux Lieux · Bundle ID `com.maisonbeauxlieux.coworking` · Team ID `M3XYQ25XL6` (BEAVER DATA GROUP) |
| Version | 1.0 (build : numéro d'exécution du workflow + 100) |
| Appareils | iPhone uniquement, iOS 16 minimum |
| Prix | Gratuit, sans achat intégré |
| Distribution proposée | **France uniquement** pour la première version, **à confirmer par le titulaire du compte** |

## Contenu du dossier
| Fichier | Objet |
|---|---|
| [fiche-fr.md](fiche-fr.md) | Description, sous-titre, mots-clés, texte promotionnel, catégories, URL vérifiées |
| [revue-apple.md](revue-apple.md) | Instructions pour App Review, compte de démonstration, risques de refus |
| [confidentialite.md](confidentialite.md) | Checklist de confidentialité et inventaire des données personnelles |
| [classification-age.md](classification-age.md) | Questionnaire de classification par âge |
| [dsa.md](dsa.md) | Statut de professionnel (Digital Services Act, distribution dans l'UE) |
| [captures-iphone-6.3/](captures-iphone-6.3/) | **Captures à importer** (1206 × 2622, iPhone 6,3 pouces) : accueil, nos espaces, calendrier, réservation, paiement, espace personnel. `presentees/` (légende de la marque, recommandé) ou `brutes/` (plein cadre) |
| [captures-iphone-6.9/](captures-iphone-6.9/) | Premières captures publiques (1320 × 2868), remplacées par le jeu 6,3 pouces |

Chaîne de compilation et d'envoi TestFlight : [docs/ios/github-actions.md](../ios/github-actions.md).

## Captures
- Produites par `script/appstore-captures/capture.mjs` puis `compose.mjs`, à partir du bundle iOS réel (`npm run coworking:build` avec `VITE_API_ORIGIN`), rendu à 402 × 874 points × 3.
- Catalogue, photos, tarifs et disponibilités : lus en production en lecture seule (requêtes GET publiques). Toute requête d'écriture est bloquée.
- Écrans connectés : compte et réservation **fictifs** simulés dans le navigateur (« Camille Exemple », `example.com`, référence MB-EX0001). Aucun compte, aucune demande ni aucun paiement créé.
- Barre d'état iOS et zones de sécurité de l'iPhone reproduites ; l'écran de l'application n'est ni recadré ni déformé dans la version présentée.
- iPad : non concerné (`TARGETED_DEVICE_FAMILY = 1`, iPhone uniquement).
