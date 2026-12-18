# Instructions pour App Review et risques de refus

Pas de soumission à App Review à ce stade : cette page prépare la future soumission.

## Notes pour la revue (à coller dans App Store Connect)
> Maison Beaux Lieux loue des espaces physiques (cabines et salles) à Vendeville, France. Les demandes de réservation sont étudiées par notre équipe ; aucune n'est confirmée automatiquement.
> Le paiement concerne uniquement des services physiques (location d'espaces, packs d'heures d'utilisation de ces espaces). Il se fait avec Stripe Checkout, conformément à la règle 3.1.3(e), sans achat intégré. La page Stripe s'ouvre dans Safari ; merci de ne pas finaliser de paiement.
> La suppression du compte est disponible dans Compte › Supprimer mon compte (mot de passe requis, suppression immédiate).
> Les demandes envoyées depuis le compte de démonstration seront refusées par l'équipe après la revue.

## Compte de démonstration
- À créer **en production**, sur accord de la direction, sans aucune donnée réelle.
- Identifiant et mot de passe saisis **directement** dans App Store Connect › App Review Information, jamais dans le dépôt ni dans un échange écrit.
- Contact de revue : **[À FOURNIR]** nom, téléphone et e-mail de la personne joignable.

## Risques de refus identifiés
| Règle | Risque | Niveau | Mesure |
|---|---|---|---|
| 4.2 Fonctionnalité minimale | App perçue comme un site emballé | Faible | Interface native embarquée (pas de `server.url`), compte, réservation, suivi, paiement, packs, messagerie, ajout à l'agenda, mode hors connexion signalé |
| 2.1 Complétude | Pas de compte de démonstration, ou démo sans réservation confirmée visible | **Élevé tant que le compte n'existe pas** | Créer le compte et une réservation fictive confirmée, non payée |
| 3.1.1 / 3.1.3(e) | Paiement externe contesté | Faible | Services physiques consommés hors de l'app ; notes de revue explicites |
| 5.1.1(v) | Suppression de compte | Faible | Suppression effective dans l'app |
| 5.1.1(i) | Politique de confidentialité | Faible | Lien dans l'app et sur la fiche |
| 2.3.8 | Nom incohérent | Moyen | Nom « Maison Beaux Lieux » partout dans iOS ; libellé Android et quelques contenus éditables du site encore en « Beauxlieux » |
| 1.5 / DSA | Coordonnées du développeur et statut professionnel | **Bloquant pour l'UE** | Informations juridiques à fournir (voir [dsa.md](dsa.md)) |
| 2.1 | Liens universels (retour de paiement) non fonctionnels | Moyen | Le fichier `apple-app-site-association` doit être publié en production (voir docs/ios/github-actions.md § Liens universels) ; le schéma `maisonbeauxlieux://` sert de secours |
