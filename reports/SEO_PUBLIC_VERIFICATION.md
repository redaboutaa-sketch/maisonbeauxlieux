# Vérification du SEO publié — 6 octobre 2026

Domaine réellement contrôlé : https://maisonbeauxlieux.com/

Contrôle HTTP terminé à 16:00 UTC (18:00 à Paris), complété par les tests navigateur sur ce même domaine et une capture de la page Espaces. Aucune modification du code de l’application ni des données de production ; aucun paiement, réservation ou message Contact créé.

## Résultat sur le domaine principal

622 vérifications HTTP/HTML réussies :

- 24 pages publiques du sitemap : 7 pages générales, 6 espaces et 11 formations.
- HTTP 200, contenu rendu dans le HTML initial, un H1 par page.
- Titres et descriptions distincts ; URLs canoniques propres sur le domaine principal.
- Pages publiques en `index, follow`, sans en-tête HTTP `noindex`.
- Sitemap XML accessible, sans doublon ni page privée.
- robots.txt réel avec déclaration du sitemap et groupes Googlebot, Bingbot et OAI-SearchBot.
- JSON-LD analysable, identifiants uniques ; questions/réponses FAQ balisées présentes dans le contenu visible. Ce contrôle n’est pas une validation d’éligibilité aux résultats enrichis Google.
- Balises de partage présentes ; 40 liens/images/assets internes accessibles.
- Toutes les pages publiques accessibles depuis l’accueil en deux clics au maximum.
- Sept écrans privés/non commerciaux avec `noindex` HTTP et HTML.
- Pages inexistantes : vraie réponse HTTP 404. Slash final : redirection permanente.
- Contenu Formation accessible à une requête avec User-Agent Googlebot.
- Ressources de découverte GEO `/llms.txt` et `/mcp-context.json` accessibles.

Les tests navigateur sur le domaine publié passent : hydratation, navigation et changement des métadonnées, FAQ, redirection des demandes de formation vers Contact, suspension des trois anciennes URL de réservation/paiement, validation locale du formulaire Contact vide et affichage des pages accueil/espaces/formations/contact en 390 × 844 sans débordement horizontal. Aucun avertissement de clés dupliquées/hooks, aucune exception ou erreur d’hydratation relevée. Les résultats sont dans `reports/browser-checks.json`, dont `origin` identifie le domaine public.

La version sans paiement est active : `/api/payments/publishable-key` répond 503 avec `ONLINE_PAYMENTS_DISABLED`. HTTP sur le domaine principal redirige en 301 vers HTTPS.

## Points restants

1. **La variante www ne fonctionne pas.** `www.maisonbeauxlieux.com` est introuvable en DNS : requêtes HTTP/HTTPS en `ENOTFOUND`, réponses Google DNS et Cloudflare DNS en statut 3 (`NXDOMAIN`). Cela ne bloque pas l’indexabilité du domaine principal, mais les liens utilisant www échouent. Rétablir le DNS et un parcours HTTPS avec redirection permanente vers le domaine principal.
2. **Certains titres de formations sont longs.** Exemples : Réhaussement/Browlift/Restructuration/Teinture, 103 caractères ; Lissage/Botox et Hydra Face/Peeling/Nano Needling, 85 caractères chacun. Ils risquent une troncature dans les résultats ; ce n’est pas un blocage d’indexation.
3. **Indexation réelle non confirmée.** L’accessibilité technique ne prouve pas que Google a déjà indexé les 24 pages. Soumettre/contrôler https://maisonbeauxlieux.com/sitemap.xml dans Google Search Console et inspecter les URLs principales. Aucun accès Search Console, contrôle de positions, données CrUX ou mesure des Core Web Vitals réels utilisé pour cette vérification.
