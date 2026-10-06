# Maison Beauxlieux — bilan SEO et GEO

Audit et implémentation du 5 octobre 2026. Site concerné : https://maisonbeauxlieux.com/. Les corrections sont dans le projet, pas encore publiées.

**Mise à jour du 6 octobre 2026 :** le propriétaire a choisi une publication temporaire sans paiement pour ne pas attendre Stripe Live. Les réservations payantes et paiements en ligne sont suspendus ; les actions dirigent vers Contact, les données et les historiques sont conservés. Le mode catalogue passe 461 vérifications HTTP/SSR sur 24 pages publiques et 37 liens/assets, ainsi que les tests navigateur. Voir `reports/PUBLICATION_SANS_PAIEMENT.md` pour l’action de déconnexion de l’intégration avant republication. Le bilan et les mesures du 5 octobre ci-dessous constituent le relevé initial, avant cette suspension volontaire.

## Bilan de livraison

Le rendu public utilise désormais les composants React existants côté serveur, avec hydratation dans le navigateur. Aucun changement de framework, d’URL commerciale, de base de données ou de prestataire de paiement. Les tarifs et le catalogue sont lus depuis les données actuelles, sans catalogue statique séparé.

Stack constatée : React 18, Wouter 3, TanStack Query, Vite 7, Express 5, PostgreSQL/Drizzle, authentification par session et intégration Stripe existante. Le choix du SSR évite une migration de framework.

24 pages publiques vérifiées : 7 pages générales, 6 espaces et 11 formations actives. 7 écrans non indexables contrôlés. 475 assertions HTTP/HTML/données réussies, 55 liens et images internes contrôlés. Compilation TypeScript et build client/SSR/serveur réussis.

Le navigateur a vérifié l’hydratation, les métadonnées après navigation, une fiche formation, l’ouverture des FAQ, le lien d’inscription, les erreurs visibles du formulaire vide et les pages accueil/espaces/formations/contact en 390 × 844. Aucune exception JavaScript ni erreur d’hydratation relevée dans ces tests. Captures examinées : espaces sur ordinateur et formations sur mobile.

**Limite fonctionnelle :** tests anonymes uniquement. Aucune réservation, transaction, création de compte ou demande de contact valide n’a été enregistrée. Les écrans connectés, l’envoi SMTP et le paiement réel n’ont pas été vérifiés de bout en bout. Cela ne constitue pas une certification du parcours de paiement.

## Problèmes constatés et preuves

- Avant correction, les requêtes HTTP directes vers /, /espaces et /formations renvoyaient le même document de 9 276 octets : title de l’accueil, canonical de l’accueil et conteneur root vide.
- Le contrôle du DOM du site encore publié confirme que ces métadonnées restent celles de l’accueil après exécution du JavaScript sur /espaces et /formations. Les H1 des catégories apparaissent seulement après JavaScript.
- Une URL inexistante renvoyait HTTP 200. Le sitemap et robots existaient, mais leur seule présence ne prouvait ni un contenu initial exploitable ni des canonicals correctes.
- Le JSON-LD global associait une activité BeautySalon et des affirmations de financement/certification à des pages qui ne justifiaient pas toutes ces déclarations. Le site présente surtout du coworking professionnel et des formations, pas une activité de salon de soins démontrée.
- Le catalogue et la page Tarifs utilisaient l’existence d’un montant cpfPrice pour présenter un financement comme disponible. Ce montant ne démontre pas l’éligibilité d’une formation.
- Des sessions datées d’avril à juillet 2026 étaient encore affichées comme prochaines sessions. Elles ne sont plus présentées comme à venir sur les pages publiques.
- Neuf illustrations PNG pesaient au total 12 685 418 octets. Le bundle public publié pesait 782 244 octets, avec les écrans privés chargés dès l’entrée.
- Le contrôle TypeScript initial échouait sur 47 erreurs préexistantes. Les erreurs bloquantes ont été corrigées sans refonte des parcours.
- Le rapport historique SEO_AUDIT.md du 7 mai 2026 surestimait ce qui avait été vérifié. Il est signalé comme historique et remplacé pour les décisions de publication par ce bilan.

Sources de preuves conservées dans le projet : reports/seo-inventory.json, reports/seo-inventory.md, reports/browser-checks.json, reports/performance-before.json et reports/performance-after-dev.json. Le certificat examiné est client/public/qualiopi-certificat.pdf.

## Corrections effectivement réalisées

### Rendu et métadonnées

- SSR du même App React pour les visiteurs et les robots ; pas de page spécialement destinée aux robots.
- Nouveau QueryClient par requête, préchargement des données publiques, sérialisation échappée et hydratation. Les mots de passe ne sont pas sérialisés.
- Métadonnées centralisées, distinctes en HTTP direct et mises à jour après navigation Wouter : title, description, canonical absolue, Open Graph et Twitter.
- Langue française, zoom mobile autorisé, H1 unique sur chaque page publique contrôlée.
- HTML personnalisé avec Cache-Control private, no-store : pas de cache partagé entre utilisateurs ni de prix figés par un pré-rendu ancien.
- Les tests du renderer de production changent les noms, prix et texte CMS dans des copies non persistées et confirment leur répercussion dans le HTML et les métadonnées. Ils ne prétendent pas avoir effectué une modification administrateur réelle.

### Indexation

- Sitemap XML généré depuis les routes publiques et espaces/formations actifs. Ses 24 URL correspondent exactement aux URL canoniques contrôlées en HTTP 200.
- Aucun lastmod ajouté : une date de création n’est pas une preuve de dernière modification d’un prix ou d’un programme.
- Vraies réponses 404 pour pages, fiches, images et API inconnues ; noindex pour les pages concernées.
- Noindex dans le HTML et X-Robots-Tag pour connexion, réservation, paiement, confirmation, réinitialisation, compte et administration. Leurs données API demeurent protégées par l’authentification.
- Googlebot et Bingbot peuvent explorer les écrans HTML afin de lire noindex ; leurs accès API sont exclus dans robots. OAI-SearchBot est explicitement autorisé sur les pages publiques et garde les exclusions privées.
- La politique générique applicable à GPTBot est conservée. OAI-SearchBot concerne la recherche ; GPTBot concerne l’entraînement.
- Redirections permanentes pour index.html, slash final et, en production, variantes HTTP/www vers le domaine canonique. Les paramètres utiles sont conservés.
- Les anciennes URL llms.txt et mcp-context.json restent disponibles, avec des informations simplifiées issues des données réelles. Ce sont des documents facultatifs, pas des conditions d’indexation. Le fichier JSON n’est pas un serveur MCP.

### Contenu, données structurées et conversion

- Introduction directe sur les catégories et fiches, localisation Vendeville/près de Lille, programmes, publics, équipements, capacités et prix tirés du catalogue.
- FAQ factuelles sur accueil, espaces, formations et fiches ; même source pour les réponses visibles et le balisage. Liens HTML vers catégories, tarifs et contact.
- Fil d’Ariane visible sur les fiches ; H2 des cartes et sections corrigés. Boutons Programme, S’inscrire, Réserver et Contact préservés.
- Présentation du financement conditionnée à une confirmation pour la formation et la situation. Les prix CPF sont conservés en base et dans les usages historiques de gestion/réservation, mais ne servent plus de preuve d’éligibilité dans le catalogue public.
- Le certificat reste accessible et son titulaire est explicitement indiqué. Cette note est modifiable par le CMS existant, avec un champ administrateur ; les textes CMS personnalisés existants ne sont pas écrasés.
- Un seul graphe JSON-LD par page avec identifiants stables : Organization/LocalBusiness, WebSite, WebPage, BreadcrumbList, Service, Course, Offer et FAQPage selon le contenu.
- Aucun avis, note, horaire d’ouverture structuré, profil sameAs ou attribution d’organisme de formation inventé. Le provider des Course est laissé absent jusqu’à clarification du lien avec le titulaire du certificat.
- La vérification porte sur la syntaxe JSON, les entités, les doublons et l’alignement des FAQ/prix avec le HTML. L’éligibilité aux résultats enrichis Google n’a pas été certifiée. Le balisage ne garantit ni résultat enrichi ni citation IA.
- Aucun outil analytics/consentement existant identifié ; aucun traceur ajouté, aucune donnée de formulaire collectée pour le suivi.

## Inventaire par URL

Les statuts ci-dessous ont été mesurés sur la version de développement corrigée, avec les canonicals du domaine publié. Le site public reste sur l’ancienne version jusqu’à republication. La colonne indique la directive d’indexation voulue par l’application pour sa publication, pas une indexation Google déjà acquise.

**Prévisualisation non indexable :** le domaine de développement replit.dev ajoute un en-tête X-Robots-Tag noindex, même sur les pages publiques. C’est distinct des balises de l’application. Le domaine publié maisonbeauxlieux.com ne renvoie pas cet en-tête sur /espaces lors du contrôle. Googlebot, Bingbot et OAI-SearchBot obtiennent HTTP 200, le contenu et la canonical attendus sur la prévisualisation ; ils ne doivent pas indexer cette URL de développement. Après republication, vérifier les directives combinées HTTP + HTML sur le domaine public.

{{INVENTORY}}

## Carte intention → page existante

| Intention recherchée | Page pertinente |
|---|---|
| Coworking beauté Lille / Vendeville | Accueil, avec accès aux espaces et à la présentation du lieu |
| Location cabine esthétique Lille | /espaces puis la fiche adaptée aux usages et équipements |
| Location espace professionnel beauté Vendeville | /espaces et les six fiches d’espaces |
| Prix cabine / forfait d’heures | /tarifs, puis la fiche et la réservation |
| Formation esthétique Lille | /formations |
| Formation extensions de cils Lille | /formations/extensions-de-cils |
| Formation head spa Lille | /formations/head-spa |
| Formation drainage lymphatique Lille | /formations/drainage-lymphatique |
| Autres formations réellement proposées | Fiche existante portant le programme recherché |
| Visiter / obtenir des renseignements | /contact |

Il s’agit d’une carte d’intentions, pas d’une étude de volumes de recherche. Aucune page locale dupliquée pour Lille, Seclin, Lesquin ou les communes voisines n’a été créée.

## Performances avant/après : méthode et limites

Comparaison des octets des fichiers originaux PNG avec leurs WebP produits par ImageMagick, qualité 82, métadonnées supprimées, même image et mêmes grandes dimensions 1 408 × 768 ; variante responsive de 640 pixels. Les PNG originaux restent disponibles pour préserver leurs URL.

| Élément | Avant | Après | Lecture |
|---|---|---|---|
| Neuf images principales, somme des fichiers | 12 685 418 octets | 764 916 octets en WebP grand format | −94,0 % ; pas le poids d’une seule page |
| Image d’accueil | 1 245 888 octets | 49 452 octets | −96,0 % ; version 640 px : 16 770 octets |
| Image des espaces | 1 650 367 octets | 110 698 octets | Version 640 px : 38 770 octets |
| Image des formations | 1 279 978 octets | 62 732 octets | Version 640 px : 23 332 octets |
| Bundle public principal minifié | 782 244 octets publié | 521 462 octets nouveau build | −33,3 % ; gzip local du nouveau : 156 865 octets |
| HTML initial de l’accueil | 9 276 octets, root vide | 117 969 octets en développement, contenu + état SSR | Augmentation assumée ; pas un gain d’octets HTML |
| HTML initial espaces / formations | 9 276 octets chacun | 137 941 / 165 613 octets en développement | Catalogue disponible avant JavaScript ; valeurs de développement |

Les écrans privés sont chargés à la demande. Les familles de polices sont conservées avec moins de variantes demandées et display=swap. Images principales sans lazy-loading, priorité haute ; images secondaires différées, dimensions et srcset ajoutés aux images connues. Les images téléversées au CMS gardent leur source : cette conversion ne prétend pas optimiser automatiquement tous les futurs téléversements.

Mesures ponctuelles Chrome headless, viewport mobile 390 × 844, cache HTTP navigateur désactivé, sans limitation CPU/réseau, une passe par URL, observation après chargement pendant trois secondes. Avant : site publié. Après : serveur de développement Vite, avec ses scripts de développement.

{{LAB}}

**Ces temps ne sont pas une comparaison de deux versions de production.** Les LCP observés sont inférieurs à 2,5 s et les CLS observés sont nuls sur ces passes, mais cela ne prouve pas les Core Web Vitals des visiteurs. Pas de données CrUX/Search Console terrain, pas de mesure INP, pas de score Lighthouse annoncé. Objectifs après publication : LCP ≤ 2,5 s, INP ≤ 200 ms, CLS ≤ 0,1.

Après republication, refaire au moins trois passes dans les mêmes conditions sur la version publiée, puis suivre les données terrain sur 28 jours. Vérifier aussi compression/cache des ressources au niveau de la publication. Ne pas attribuer une variation de trafic à une seule mesure de laboratoire.

Avertissements de build conservés dans les limites : données Browserslist anciennes, avertissement PostCSS et chunk principal supérieur à 500 Ko. La compilation réussit. En développement, react-hook-form émet un avertissement useLayoutEffect lors du rendu du formulaire ; aucun décalage d’hydratation n’a été relevé dans les tests navigateur.

## Informations commerciales à confirmer

- **Certificat :** le PDF nomme TECH FORMATION NORD, au 21 Rue de Faches, 59175 Vendeville. Il indique la catégorie « Actions de formation » et une période du 24/02/2026 au 03/10/2027, sous réserve de l’audit de surveillance. L’examen du PDF ne prouve pas le lien juridique avec Maison Beauxlieux ni l’absence de suspension actuelle.
- Confirmer le lien Maison Beauxlieux / TECH FORMATION NORD, l’organisme responsable de chaque formation et l’actualité du certificat auprès du certificateur. Ne pas présenter toutes les formations comme « certifiées Qualiopi » : la certification porte sur le processus de l’organisme.
- Pour chaque formation : preuve CPF/RNCP/RS si pertinente, convention/dispositif OPCO, FAFCEA ou AIF applicable à la personne ; un prix enregistré n’est pas une preuve.
- Compléter, avec des informations fournies par l’équipe, les prérequis précis, objectifs, pratique, évaluation, identité/qualification du formateur et conditions d’inscription. Ces champs absents ne sont pas remplacés par des textes inventés.
- Les durées « À définir » ne sont plus publiées comme durées établies. Les nouvelles dates de sessions doivent être renseignées : les dates actuellement présentes dans le catalogue examiné sont passées.
- Confirmer les conditions de location, le matériel réellement inclus et les modalités/validité des forfaits. Les informations publiées viennent des champs existants ; elles ne remplacent pas une validation métier.
- Confirmer HT/TTC si la qualification de TVA n’est pas indiquée, l’actualité et la période de l’offre de lancement.
- Adresse à harmoniser après confirmation : CMS visible « 21 Bis », certificat et ancienne documentation « 21 ». Ne pas déduire automatiquement que l’adresse de l’organisme de formation est celle du coworking.
- Horaires affichés par le CMS à confirmer ; aucun horaire JSON-LD ajouté sans validation. Identifier les profils sociaux officiels avant sameAs.
- Les visuels par défaut sont des illustrations existantes, pas une preuve photographique des six espaces. De vraies photos et une présentation d’équipe validée peuvent compléter le CMS.

## Actions après republication

1. Publier le build existant. Aucune publication n’a été effectuée par cette intervention.
2. Rejouer les contrôles sur https://maisonbeauxlieux.com : npm run seo:check -- https://maisonbeauxlieux.com et npm run seo:browser -- https://maisonbeauxlieux.com. Contrôler aussi les parcours connectés et le paiement en mode de test.
3. **Variante www :** HTTP redirige actuellement en 301 vers HTTPS, mais HTTPS www échoue à la négociation TLS. La redirection Express ajoutée ne peut fonctionner avant l’établissement TLS. Vérifier l’association de www à la publication et ses DNS/certificat dans l’onglet Domains ; conserver les enregistrements de validation requis. Ne pas prétendre que ce problème externe est déjà corrigé.
4. Les logs antérieurs du site publié contiennent « Stripe connection not found (tried production and development) ». Le dernier démarrage de développement initialise Stripe correctement, mais cela ne valide pas la connexion publiée. Vérifier la connexion existante et un paiement de test avant de considérer le paiement opérationnel. Ne pas installer une deuxième intégration Stripe. Aucun diagnostic d’authentification ou débit réel n’a été exécuté ici.
5. Search Console : vérifier la propriété du domaine, soumettre /sitemap.xml, inspecter l’accueil, /espaces, /formations, extensions-de-cils et head-spa ; tester l’URL en direct, comparer la canonical déclarée/sélectionnée, puis demander l’indexation si approprié.
6. Examiner les rapports d’indexation : nouvelles vraies 404, pages privées exclues/noindex, doublons et soft 404. Une URL retirée ne doit pas être redirigée arbitrairement vers l’accueil.
7. Vérifier dans les outils Google de données structurées les fiches prioritaires, sans interpréter un schéma syntaxiquement valide comme une garantie de résultat enrichi.
8. Google Business Profile : confirmer l’entité et l’adresse exacte, harmoniser nom/adresse/téléphone/site/horaires avec le CMS, choisir les catégories correspondant aux activités réelles, ajouter des photos authentiques et répondre aux demandes/avis réels. Ne pas créer des établissements fictifs pour chaque commune.

Documentation consultée : https://docs.replit.com/features/publishing/custom-domains et https://docs.replit.com/core-concepts/project-editor/app-setup/development-urls.

## Suivi à 30, 60 et 90 jours

J0 est la date réelle de republication, pas la date de ce rapport.

| Échéance | SEO et local | Conversion et performance | GEO |
|---|---|---|---|
| J0 à J30 | Constituer la référence des 28 jours précédents ; indexation, canonicals sélectionnées, impressions/clics par page et requêtes locales | Refaire les mesures publiées ; contrôler contact, visite, réservation et inscription ; vérifier Stripe/SMTP sans débit réel | Première série documentée de questions fixes, puis répétition hebdomadaire |
| J31 à J60 | Comparer des fenêtres de 28 jours ; distinguer marque/hors marque ; examiner les fiches qui gagnent des impressions sans clics | Identifier les abandons à partir de données disponibles et autorisées ; suivre Core Web Vitals terrain si disponibles | Répéter les mêmes questions et noter changements de mentions et URL citées |
| J61 à J90 | Comparer tendances par page/intention avec contexte et saisonnalité ; prioriser les améliorations fondées sur les observations | Mesurer demandes qualifiées et réservations/inscriptions confirmées, sans importer les champs personnels des formulaires | Examiner plusieurs passages, pas un résultat isolé ; distinguer visibilité et citation |

Sans analytics configuré, utiliser Search Console pour les métriques de recherche et des totaux internes agrégés pour les demandes/réservations. Pas de collecte ajoutée ni de chiffre de conversion inventé. Tout futur traceur demande un examen préalable du consentement.

## Questions fixes et journal GEO

Les questions ci-dessous sont un protocole, pas des résultats déjà observés. Tester périodiquement ChatGPT Search, Google AI Mode lorsqu’il est disponible et les autres moteurs choisis, en gardant le même texte, la langue, le contexte/localisation et les conditions de session.

1. Où louer une cabine esthétique près de Lille ?
2. Quels espaces de coworking beauté sont disponibles à Vendeville ?
3. Comment réserver une cabine chez Maison Beauxlieux ?
4. Où suivre une formation extensions de cils près de Lille ?
5. Où suivre une formation head spa près de Lille ?
6. Quelles formations esthétiques propose Maison Beauxlieux à Vendeville ?

Journal fourni : reports/geo-journal.csv. Pour chaque passage : date, moteur/version si connue, question exacte, mention du nom oui/non, URL explicitement citée, contexte et commentaire. Une mention sans lien n’est pas une citation. Conserver plusieurs observations avant de conclure à une évolution ; aucune hausse de citation IA n’est annoncée ici.

## Fichiers modifiés et contrôles reproductibles

Les suppressions des anciennes copies statiques sitemap.xml, llms.txt et mcp-context.json ne suppriment pas leurs URL : elles sont remplacées par les réponses Express issues des données réelles. Les PNG originaux et le certificat sont conservés. Aucun schéma métier de base de données n’a été remplacé.

Commandes : npm run check ; npm run build ; npm run seo:check ; npm run seo:browser. Images : bash script/optimize-images.sh. Mesures de laboratoire : node script/browser-seo-check.mjs https://maisonbeauxlieux.com --measure puis node script/browser-seo-check.mjs --measure.

Correctifs TypeScript annexes : attribut d’image React, ancien setter de réinitialisation inexistant, dates nullable/compte non connecté, omission des identités générées Drizzle/Zod, typage de requête asynchrone, statut de seed et option Stripe non supportée (le schéma stripe reste celui utilisé par la bibliothèque). Pas de changement de formule de facturation.

{{FILES}}
