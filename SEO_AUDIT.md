# SEO Audit — Maison Beauxlieux
> **Historique, remplacé le 05/10/2026.** Ce document du 07/05/2026 n’établit pas que le HTML initial, les canonicals ou l’indexation étaient corrects. Consulter le bilan testé dans `reports/maison-beauxlieux-seo-geo.html`, sa source `reports/SEO_GEO_REPORT.md` et l’inventaire `reports/seo-inventory.md`. Ne pas reprendre les anciennes affirmations de financement/certification comme preuves.

Réalisé le : 07/05/2026

## Résumé des éléments vérifiés

### Fichiers de crawl et indexabilité
| Fichier | Statut | Notes |
|---|---|---|
| `/robots.txt` | ✅ Créé | Googlebot autorisé, pages privées exclues, Sitemap déclaré |
| `/sitemap.xml` | ✅ Créé | 24 URLs, toutes en https://maisonbeauxlieux.com |
| `/llms.txt` | ✅ Présent | Description structurée pour agents IA |
| `/mcp-context.json` | ✅ Créé | JSON valide, services, localisation, consignes IA |

### Balises SEO dans `index.html`
| Élément | Statut | Valeur |
|---|---|---|
| `<title>` | ✅ | Maison Beauxlieux | Coworking Beauté & Formations Esthétique — Vendeville |
| `<meta description>` | ✅ | 160 caractères, mots-clés locaux inclus |
| `<meta robots>` | ✅ | index, follow |
| `<link canonical>` | ✅ | https://maisonbeauxlieux.com/ |
| `lang="fr"` | ✅ | Présent sur `<html>` |
| `viewport` | ✅ | width=device-width, initial-scale=1.0 |
| Open Graph (`og:*`) | ✅ | type, url, title, description, image, locale |
| Twitter Card | ✅ | summary_large_image, title, description, image |

### Données structurées JSON-LD
| Schema | Statut | Notes |
|---|---|---|
| `BeautySalon` | ✅ Ajouté | Nom, adresse, téléphone, email, zone géographique, offres |
| `Organization` | ✅ Ajouté | Logo, contactPoint, adresse |
| `WebSite` | ✅ Ajouté | Nom, URL, description, langue |
| `FAQPage` | ✅ Ajouté | 5 questions/réponses SEO local |
| `BreadcrumbList` | ⚠️ Non implémenté | Recommandé pour les pages produits (espaces, formations) |
| `Course` | ⚠️ Non implémenté | Pourrait être ajouté sur les pages formations individuelles |

### Optimisation des images
| Page | Hero (fetchpriority) | Images secondaires (lazy) | Alt text |
|---|---|---|---|
| `/` (home.tsx) | ✅ fetchpriority="high" | ✅ loading="lazy" | ✅ Descriptif et local |
| `/espaces` | ✅ fetchpriority="high" | ✅ loading="lazy" sur les cartes | ✅ Descriptif |
| `/formations` | ✅ fetchpriority="high" | ✅ loading="lazy" | ✅ Descriptif |
| `/a-propos` | ✅ fetchpriority="high" | ✅ loading="lazy" | ✅ Descriptif |
| `/contact` | ✅ fetchpriority="high" | — | ✅ Descriptif |
| `/tarifs` | — | — | ✅ Descriptif |
| `/espaces/:slug` | — | — | ✅ Dynamique + local |
| `/formations/:slug` | — | — | ✅ Dynamique + local |

### SEO local — mots-clés couverts
- ✅ Vendeville
- ✅ Lille / métropole lilloise
- ✅ Seclin, Lesquin, Faches-Thumesnil, Wattignies
- ✅ coworking beauté / espace beauté professionnel
- ✅ location cabine esthétique
- ✅ formations beauté professionnelles
- ✅ certifiées Qualiopi
- ✅ CPF / OPCO / FAFCEA / AIF

### Contenu existant vérifié
- ✅ Description claire de l'activité (page d'accueil et à-propos)
- ✅ Adresse complète mentionnée dans le texte et en JSON-LD
- ✅ Téléphone et email présents
- ✅ Services listés (espaces + formations)
- ✅ FAQ SEO locale (5 questions) avec schema FAQPage
- ✅ Liens internes entre pages

---

## Problèmes trouvés et corrections appliquées

1. **robots.txt absent** → Créé avec exclusion des pages privées
2. **sitemap.xml absent** → Créé avec 24 URLs publiques en https
3. **mcp-context.json absent** → Créé pour compatibilité IA
4. **Canonical manquant** → Ajouté dans index.html
5. **Twitter Card absente** → Ajoutée
6. **og:url et og:image absents** → Ajoutés avec l'image hero
7. **JSON-LD absent** → Ajouté (BeautySalon + Organization + WebSite + FAQPage)
8. **Alt text des images trop génériques** → Enrichis avec mots-clés locaux sur toutes les pages
9. **Lazy loading absent** → Ajouté sur toutes les images non-hero
10. **fetchpriority absent sur les hero LCP** → Ajouté (attribut HTML natif)
11. **Title trop court / sans mots-clés locaux** → Enrichi avec Vendeville, coworking, formations

---

## Points restant à compléter manuellement

### Informations manquantes sur le site (ne pas inventer)
- **Horaires d'ouverture** : non disponibles sur le site → à ajouter si connus (important pour le SEO local)
- **Réseaux sociaux** : aucun lien trouvé → à ajouter dans `sameAs` du JSON-LD si Instagram/Facebook existent
- **SIREN/SIRET public** : non disponible → facultatif
- **Logo haute résolution** : seul le favicon.png est disponible → idéalement un logo SVG ou PNG 512x512

### Données structurées avancées (optionnel)
- `BreadcrumbList` sur les pages espaces/:slug et formations/:slug
- `Course` schema sur les pages de détail formation
- `Event` schema sur les sessions de formation (dates)

---

## Recommandations Google Search Console (post-déploiement)

1. **Soumettre le sitemap** : dans GSC → Sitemaps → `https://maisonbeauxlieux.com/sitemap.xml`
2. **Demander l'indexation** de la page d'accueil et des pages principales
3. **Vérifier les Core Web Vitals** : LCP, INP, CLS via le rapport GSC
4. **Surveiller les erreurs d'exploration** : pages 404, redirections cassées
5. **Vérifier les données structurées** : outil de test Rich Results → https://search.google.com/test/rich-results

## Recommandations Google Business Profile

1. **Créer ou réclamer la fiche** Google Business Profile pour "Maison Beauxlieux"
2. **Renseigner** : adresse exacte, numéro de téléphone, catégorie (Institut de beauté / Centre de formation)
3. **Ajouter des photos** de l'espace
4. **Lier le site web** : https://maisonbeauxlieux.com
5. **Encourager les avis** clients
6. **Publier des posts** réguliers (nouvelles formations, offres)

---

## URLs à tester après déploiement

| URL | Objectif |
|---|---|
| `https://maisonbeauxlieux.com/robots.txt` | Vérifier que le fichier est servi |
| `https://maisonbeauxlieux.com/sitemap.xml` | Vérifier le XML et les URLs |
| `https://maisonbeauxlieux.com/llms.txt` | Vérifier la lisibilité |
| `https://maisonbeauxlieux.com/mcp-context.json` | Vérifier le JSON valide |
| https://search.google.com/test/rich-results | Tester les données structurées |
| https://developers.facebook.com/tools/debug/ | Tester l'Open Graph |
| https://cards-dev.twitter.com/validator | Tester la Twitter Card |
| https://pagespeed.web.dev/ | Vérifier LCP, CLS, INP |

---

## Fichiers modifiés

| Fichier | Modification |
|---|---|
| `client/index.html` | Title, meta description, canonical, OG, Twitter Card, JSON-LD |
| `client/public/robots.txt` | Créé |
| `client/public/sitemap.xml` | Créé |
| `client/public/llms.txt` | Mis à jour (existait déjà) |
| `client/public/mcp-context.json` | Créé |
| `client/src/pages/home.tsx` | Alt text, lazy loading, fetchpriority |
| `client/src/pages/espaces.tsx` | Alt text, lazy loading, fetchpriority |
| `client/src/pages/formations.tsx` | Alt text, lazy loading, fetchpriority |
| `client/src/pages/a-propos.tsx` | Alt text, lazy loading, fetchpriority |
| `client/src/pages/contact.tsx` | Alt text, fetchpriority |
| `client/src/pages/tarifs.tsx` | Alt text |
| `client/src/pages/space-detail.tsx` | Alt text dynamique + local |
| `client/src/pages/training-detail.tsx` | Alt text dynamique + local |
