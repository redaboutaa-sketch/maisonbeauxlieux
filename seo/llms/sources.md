# Sources de `/llms.txt` — maisonbeauxlieux.com

Vérification du **2026-12-15** sur la production (image `maisonbeauxlieux:0012041`). Les 15 URL retenues répondent
200 en HTTPS sans redirection, sans authentification ni cookie, avec `index, follow` et une canonique égale à
elle-même. L'exemple https://cables-solaires.com/llms.txt a répondu 403 depuis le serveur : format repris de
https://llmstxt.org/.

## Affirmations

| Affirmation du fichier | Source publique |
|---|---|
| Lieu situé à Vendeville, près de Lille | `/`, `/a-propos`, `/contact` |
| Location d'espaces équipés aux professionnels de la beauté et du bien-être | `/espaces`, `/a-propos` |
| Formations esthétiques | `/formations`, `/a-propos` |
| Tarifs, équipements, usages publiés sur les fiches | `/espaces/<slug>` (sections Équipements, Usages, Tarifs), `/tarifs` |
| Demande soumise à la confirmation de l'équipe | fiche espace (« Demande soumise à la confirmation de l'équipe ») ; fiche formation (« Demander une inscription ») |
| Certificat Qualiopi affiché : titulaire TECH FORMATION NORD, actions de formation | pied de page de toutes les pages ; `seo/kb/brand-ssot.md` |
| Un financement n'est pas automatique | `/formations` (encadré « Projet de financement »), fiche formation |
| Noms et adresses des six fiches espaces | H1 de chaque fiche, relevé ci-dessous |

Fiches espaces relevées (slug → nom affiché) : `espace-equilibre` → Espace Essentiel ; `espace-essentiel` → Espace
Equilibre ; `espace-eclat` → Espace Éclat ; `espace-elegance` → Espace Elégance ; `espace-signature` → Espace
Prestige ; `espace-prestige` → Espace Signature.

## Écarts constatés, omis du fichier (à clarifier par le propriétaire)

- **Noms et slugs croisés** : quatre fiches ont un slug qui porte le nom d'un autre espace (ci-dessus). Les slugs ne
  sont pas modifiés ; le fichier associe le nom affiché à l'URL réelle.
- **Textes de fiche incohérents avec le nom** : la fiche « Espace Signature » décrit « L'Espace Prestige est notre
  espace phare » ; la carte « Espace Equilibre » de `/espaces` commence par « L'Espace Essentiel est un lieu… ».
  Textes du CMS, non modifiés.
- **Tarifs** : les fiches et `/tarifs` affichent des montants « TTC ». Une correction distinguant des tarifs
  horaires HT est en préparation ailleurs ; aucun montant ni régime de taxe n'est écrit dans le fichier.
- **Adresse** : « 21 Bis Rue de Faches » ici, « 21 rue de Faches » sur techformanord.fr : non recopiée.
- **Nom** : « Maison Beauxlieux » partout, « Maison Beaux Lieux » dans le titre de `/calendrier` et les sessions.
- **`/offre-lancement`** : répond 200 `index, follow` mais n'est plus dans le sitemap (offre masquée) ; l'ancien
  `llms.txt` la listait encore. Retirée.
- **Horaires** : publiés dans le pied de page, à confirmer (`seo/kb/brand-ssot.md`) : non recopiés.
- Périmètre du certificat par formation et éligibilité aux financements : non prouvés, non affirmés.
- `/LLMS.TXT` répond comme `/llms.txt` (routes Express insensibles à la casse, comportement antérieur) : aucune
  variante n'est créée.
