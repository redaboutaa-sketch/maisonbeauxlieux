# seo/ — Maison Beauxlieux (maisonbeauxlieux.com)

Contexte et suivi SEO/GEO du site. À lire en entier avant toute intervention, humaine ou agent.

## Le site

- Domaine canonique : `https://maisonbeauxlieux.com` (sans www). `www.maisonbeauxlieux.com` n'existe pas en DNS
  (relevé du 28/11/2026).
- Activité publiée : coworking beauté (6 espaces à louer) et formations beauté / bien-être, à Vendeville près de Lille.
- Code : React 18 + Wouter rendu côté serveur (SSR) par Express, données PostgreSQL/Drizzle. Le sitemap, robots.txt,
  llms.txt et mcp-context.json sont générés par le serveur depuis les données réelles.
- Hébergement : VPS partagé (bascule depuis Replit le 28/11/2026, branche `vps-migration`). Le code publié est `main`
  (image `maisonbeauxlieux:b602403`).
- Search Console : propriété `sc-domain:maisonbeauxlieux.com`, lue en lecture seule par le runner tfn-seo.

## Documents existants (ne pas refaire)

- `reports/SEO_GEO_REPORT.md` : audit et corrections du 05/10/2026 (SSR, vraies 404, noindex privés, JSON-LD, images).
- `reports/SEO_PUBLIC_VERIFICATION.md` : vérification publiée du 06/10/2026 (622 contrôles).
- `reports/PUBLICATION_SANS_PAIEMENT.md` : paiement en ligne suspendu (`ONLINE_PAYMENTS_ENABLED=false`).
- `SEO_AUDIT.md` : HISTORIQUE, affirmations non fiables. Ne jamais le citer comme preuve.

## Règles

- Faits autorisés : uniquement `kb/brand-ssot.md` ou une source citée. Aucun financement (CPF, OPCO, FAFCEA, AIF),
  certification ou éligibilité affirmé pour une formation sans preuve écrite.
- Prix, programmes, durées, sessions et textes de l'accueil viennent de la base / du CMS administrateur : ne pas les
  recopier en dur dans le code ni écraser un texte CMS ; proposer la modification au propriétaire.
- Ne jamais toucher : `deploy/`, `Dockerfile`, `migrations/`, `drizzle*.config.ts`, l'authentification, les paiements
  Stripe, les documents et signatures des clients, l'espace `/admin` et `/mon-compte`.
- Écrans privés : 200 + `noindex` (HTML et X-Robots-Tag), hors sitemap ; leurs API répondent 401 sans session.
  Le contrôle quotidien le vérifie.
- Une intention = une destination (voir `carte-intentions.md`). Pas de pages locales dupliquées par commune.
- Validation avant commit : `npm run check` puis `npm run build`. `npm run seo:check` et `npm run seo:browser`
  visent un serveur lancé : un contrôle non joué est dit non joué.
- PR en brouillon vers `main`, jamais de fusion ni de déploiement par un agent.

## Fichiers

- `carte-intentions.md` : intention → page, et frontières avec les sites Tech Formation Nord.
- `kb/brand-ssot.md` : faits vérifiés et faits à confirmer.
- `roast-roadmap.md` : priorités ordonnées par impact, avec statut.
- `suivi.md` : journal daté.
