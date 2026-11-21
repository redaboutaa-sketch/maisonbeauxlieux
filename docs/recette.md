# Recette de la prévisualisation Maison Beauxlieux

Les essais avec écritures utilisent une base PostgreSQL temporaire et des personnes synthétiques. La file d’envoi utilise un simulateur. Les contrôles sur le site public sont anonymes et en lecture seule.

## Résultats par critère

| N° | Contrôle | Vérification |
|---:|---|---|
| 1 | Formation, variante, session et fil unique | Tests agenda : devis/variante, même référence au rejeu, une seule demande créée ; fiche et formulaire contrôlés au navigateur. |
| 2 | Intérêt pour les dates sans inscription | Cas sans session dans les tests agenda et indicateurs ; conversion et comptage distincts. |
| 3 | Panne e-mail et reprise | Tests messagerie : enregistrement conservé, relances sans doublon et état incertain signalé. Remise SMTP réelle non testée. |
| 4 | Réponse humaine privée | Tests messagerie : réponse visible par le titulaire, accès direct refusé à un autre compte et notes hors du fil client. |
| 5 | Jeton expiré, invalidé ou inconnu | Tests messagerie et avis : expiration, révocation et usage unique ; texte de renouvellement sans révélation d’un dossier. |
| 6 | Dernière place concurrente | Tests agenda : inscription en attente sans consommation, une seule confirmation concurrente. |
| 7 | Annulation et capacité | Tests agenda : annulation libératrice et capacité inférieure aux confirmations refusée. |
| 8 | Location préremplie et tarif justifié | Fiche et formulaire contrôlés au navigateur ; tests agenda des heures, règles de tarif et contre-propositions. |
| 9 | Locations simultanées | Tests agenda : deux demandes en attente, un seul conflit confirmé. |
| 10 | Salle partagée | Tests agenda : occupation liée à la formation et refus d’un déplacement conflictuel. |
| 11 | Marges, multijour et changement d’heure | Tests agenda des marges, créneaux adjacents, intervalles discontinus et heures ambiguës. |
| 12 | Horaires inconnus et fermetures | Tests agenda : pas de garantie sans règles, fermeture et capacité vérifiées à la confirmation. |
| 13 | Avis vérifié et modéré, quelle que soit la note | Tests vérifiés au navigateur : invitation privée, note basse, autorisation, modération, rendu public ; retrait et rôles côté serveur. |
| 14 | Refus, retrait et confidentialité | Tests navigateur et transport synthétique : pas de transmission sans accord, refus persistant, retrait accessible, données privées refusées, contact disponible malgré le refus. Propriété GA4 réelle non testée. |
| 15 | Conversion réellement enregistrée, une fois | Tests du serveur : ticket signé uniquement après création, vérifié pour contact, inscriptions, intérêt et location. Rejeu ignoré par la création et refusé par la mesure. Aucun comptage navigateur des décisions administratives. |
| 16 | Cohérence des prix et archive | SEO et catalogue actif comparés. En base isolée, désactiver une formation/un espace les retire des API publiques sans perdre les références, statuts ni agrégats historiques. |
| 17 | Rendu, canonique, sitemap et zones privées | 569 assertions, 27 URL publiques, 104 liens et médias vérifiés dans l’aperçu lors de la recette. `CourseInstance` testé sur une session validée synthétique ; les fiches sans session n’en inventent pas. Vérification indépendante du domaine publié en lecture. |
| 18 | Autorisations directes | Tests des mutations de l’agenda, des tarifs, des avis, de l’attribution des rôles et de l’export ; l’export et le tableau agrégé sont réservés à l’administration. |
| 19 | Mobile et clavier | Dix parcours publics sans débordement à 360, 390, 768 et 1440 px ; navigation clavier par lien d’évitement, calendrier en liste, contrôle mobile de l’onglet Indicateurs et de l’export. Ce contrôle n’est pas un audit WCAG exhaustif. |
| 20 | Aucun effet réel externe | Paiements désactivés, aucune publication, aucune création de compte Google, aucun envoi à un prospect, aucune date ou invitation synthétique dans la base du site. |

## Mesures et limites

- **Site public** : accueil, sitemap et robots répondent `200`. `/calendrier` et `/temoignages` répondent encore `404` sur la version publiée ; ils sont accessibles dans la version de prévisualisation. La fiche Équilibre a encore un ancien texte côté production, à corriger séparément. Ces constats ne démontrent pas l’indexation Google.
- **Réseau** : quatre écrans rejoués anonymement dans le navigateur sur les deux versions (accueil, formations, espaces, contact). Aucune requête GA4, GTM ou autre balise d’audience observée, y compris au niveau du navigateur. Les seules requêtes externes observées correspondaient aux polices Google Fonts (`fonts.googleapis.com` et `fonts.gstatic.com`). Un clic volontaire vers Google Maps ouvre un site séparé ; aucune carte n’est intégrée.
- **Performance** : un relevé de laboratoire à 390 px, cache désactivé et débit non simulé, a observé un LCP de 6,96 s sur l’accueil lors d’un premier rendu Vite (TTFB 4,89 s), 0,80 s sur Espaces et 0,74 s sur Formations ; CLS relevé à 0 sur les trois. Ce n’est ni une mesure en production ni un résultat typique ou garanti. Aucun INP, résultat CrUX ou score de classement n’a été mesuré.
- **Non activés** : transport SMTP réel, invitations réelles, propriété GA4 et vérification/Search Console. L’aperçu ne contient pas de nouvelle session validée et ne peut pas démontrer la disponibilité réelle d’une salle.

## Rejouer

```sh
npm run check
npm run build
npm run support:check
npm run agenda:check
npm run reviews:check -- --browser-reviews
npm run indicators:check -- --browser
npm run seo:check
npm run seo:browser -- --responsive
npm run seo:browser -- --audit-network
npm run seo:browser -- --measure
```

Il n’y a pas de commande de lint dédiée dans ce projet. Les mesures du navigateur et inventaires peuvent être régénérés localement dans `reports/`. Les commandes fonctionnelles utilisent uniquement leur environnement isolé.
