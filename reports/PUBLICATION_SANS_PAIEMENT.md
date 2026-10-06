# Publication temporaire sans paiement — 6 octobre 2026

Le propriétaire a choisi de publier le catalogue et les corrections SEO/GEO sans attendre la connexion Stripe Live.

## Comportement
- Le catalogue, les prix, les programmes, le contact, le CMS et les historiques restent conservés.
- Les actions d’achat, de réservation et d’inscription payante dirigent vers Contact.
- Les anciennes URL de réservation/paiement restent non indexables et affichent une information de suspension, pas un formulaire ou une fausse confirmation.
- La création de nouvelles réservations payantes et les API de paiement/webhook répondent 503 avec `ONLINE_PAYMENTS_DISABLED`, avant appel Stripe ou écriture de données.
- L’initialisation Stripe, ses migrations, sa synchronisation et la création de webhooks ne sont plus exécutées au démarrage dans ce mode.
- Les créneaux consommant un forfait déjà payé et les opérations de gestion des historiques ne sont pas supprimés.
- Les FAQ visibles et leur JSON-LD indiquent la suspension du parcours de réservation en ligne.

## Étape à effectuer par le propriétaire
Dans Replit → Integrations → Stripe → Manage, retirer/déconnecter Stripe de ce projet, puis republier. Ne pas supprimer le compte Stripe ni les données de la base. L’intégration reste attachée tant que cette action n’a pas été effectuée ; les seuls changements de code ne suffisent pas à supprimer l’exigence Stripe Live de l’écran de publication.

## Réactivation
Reconnecter Stripe Live, vérifier les montants côté serveur, les signatures et confirmations, les acomptes/soldes et l’absence de secours vers une connexion test en production. Tester avec des données autorisées avant de réactiver les paiements. La configuration de suspension est partagée entre le serveur, le rendu SSR et le navigateur.

## Contrôles
`npm run check`, `npm run build`, `npm run seo:check`, `npm run seo:browser`.
Les résultats HTTP et navigateur sont enregistrés dans `reports/seo-inventory.json` et `reports/browser-checks.json`. Aucun paiement ni réservation réelle n’est créé par ces vérifications.

Résultat : compilation TypeScript et build réussis, 461 contrôles HTTP/SSR sur 24 pages publiques et 37 liens/assets. Le navigateur vérifie l’hydratation, la navigation vers Contact depuis une fiche formation, l’absence de formulaires/paiement sur les trois anciennes URL de réservation/paiement, les FAQ, le formulaire Contact vide et les quatre principales pages en mobile. Les écrans de compte connectés et les droits des anciens forfaits n’ont pas été vérifiés visuellement.
