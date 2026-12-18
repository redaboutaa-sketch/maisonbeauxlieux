# Confidentialité : checklist et inventaire des données

## Checklist
| Point | État |
|---|---|
| Privacy Manifest `apps/coworking/ios/App/App/PrivacyInfo.xcprivacy` inclus dans l'app | ✅ (vérifié par `script/ios-preflight.mjs`) |
| `NSPrivacyTracking = false`, aucun domaine de suivi | ✅ |
| Aucun SDK publicitaire ni d'analyse dans l'application (Google Analytics existe seulement sur le site, avec consentement) | ✅ |
| App Tracking Transparency | Non requis (aucun suivi) |
| Permissions iOS (caméra, localisation, photos, contacts, notifications…) | Aucune demandée |
| Notifications push, achats intégrés | Non activés (aucun besoin métier validé) |
| Chiffrement | HTTPS système uniquement : `ITSAppUsesNonExemptEncryption = false` |
| Politique de confidentialité accessible dans l'app et en ligne | ✅ https://maisonbeauxlieux.com/confidentialite#application |
| Suppression du compte dans l'app | ✅ Compte › Supprimer mon compte |
| Cohérence avec le questionnaire App Store Connect ci-dessous | ✅ |

## Inventaire des données personnelles
| Catégorie Apple | Donnée | Collectée | Liée à l'identité | Suivi | Finalité | Où |
|---|---|---|---|---|---|---|
| Coordonnées | Nom | oui | oui | non | Fonctionnalité de l'app | compte, demandes |
| Coordonnées | Adresse e-mail | oui | oui | non | Fonctionnalité de l'app | compte (identifiant de connexion) |
| Coordonnées | Numéro de téléphone | oui | oui | non | Fonctionnalité de l'app | compte, demandes |
| Achats | Historique d'achats (réservations réglées, packs) | oui | oui | non | Fonctionnalité de l'app | paiements |
| Contenu utilisateur | Service client (messages à l'équipe) | oui | oui | non | Fonctionnalité de l'app | messagerie |
| Contenu utilisateur | Autre contenu (activité prévue, besoins) | oui | oui | non | Fonctionnalité de l'app | demandes |
| Identifiants | Identifiant utilisateur | oui | oui | non | Fonctionnalité de l'app | compte |
| Informations financières | Carte bancaire | **non** | — | — | — | saisie chez Stripe dans Safari, jamais reçue par l'app ni par le serveur |
| Localisation, contacts, photos, santé, historique de navigation, recherches, diagnostics, données d'usage | — | **non** | — | — | — | — |

Session : cookie httpOnly conservé dans le stockage natif de l'application (CapacitorCookies), jamais lisible par le code web embarqué. La déconnexion le supprime côté serveur.
