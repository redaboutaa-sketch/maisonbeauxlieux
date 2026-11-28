# Roadmap SEO/GEO — maisonbeauxlieux.com

Ordre : exploration/indexation, puis classement/conversion, puis le reste. Données Search Console : 30/10 → 26/11/2026
(74 clics, 599 impressions, CTR 12,4 %, position moyenne 10,1 ; 1 sitemap lu le 26/11/2026, 27 URL, 0 erreur).

| # | Priorité | Preuve | Statut |
|---|---|---|---|
| 1 | Les fiches espaces et formations ne sont pas connues de Google | Inspection 28/11 : /espaces/espace-prestige, /formations/extensions-de-cils, /formations/head-spa « Google ne reconnaît pas cette URL », alors que /, /espaces, /formations, /tarifs, /contact sont indexées. L'accueil ne contient aucun lien vers une fiche (0 lien `/espaces/*` ou `/formations/*` dans le HTML) ; les fiches sont à 2 clics, liées seulement depuis les catégories. | À faire : liens HTML depuis l'accueil vers les fiches, puis inspection et demande d'indexation manuelle dans Search Console (action humaine) |
| 2 | `www.maisonbeauxlieux.com` n'existe pas en DNS | NXDOMAIN (28/11/2026) ; contrôle quotidien `maisonbeauxlieux:redir:www` | Décision propriétaire : enregistrement DNS + certificat + 301 vers l'apex (routage VPS partagé, pas un agent) |
| 3 | H1 de l'accueil « Centre de Formation » alors que les requêtes et les clics portent sur le coworking / la location de cabine | Titre « Coworking beauté et formations près de Lille » ; /espaces 331 impr. ; H1 = texte CMS `accueil.hero_title` | Proposition au propriétaire (texte CMS, pas de modification du code) |
| 4 | /espaces : 331 impressions, CTR 6,3 % ; « cabine de soin lille » 29 impr. en position 8,2 sans clic | Search Console 30/10 → 26/11 | À faire après #1 : vérifier que le titre / la description de /espaces servent « cabine de soin / cabine esthétique à louer » |
| 5 | Titres de fiches formations longs (jusqu'à 103 caractères) | `reports/SEO_PUBLIC_VERIFICATION.md` | À faire, sans changer les noms de formation en base |
| 6 | Informations commerciales à confirmer (adresse 21 / 21 Bis, certificat, financements, horaires) | `kb/brand-ssot.md` | Décision propriétaire |

Déjà fait (ne pas refaire) : SSR, canonicals, vraies 404, noindex des écrans privés, sitemap généré, JSON-LD sans
affirmations non prouvées, images WebP (`reports/SEO_GEO_REPORT.md`, 05/10/2026).
