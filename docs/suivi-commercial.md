# Suivi commercial

Administration › Suivi commercial. Tables additives `commercial_*` (`migrations/commercial/0000_commercial.sql`), à appliquer **avant** l'image : l'envoi d'une demande et les indicateurs les lisent.

| Écran | Accès |
|---|---|
| Prospects à suivre | direction, responsable planning, accueil (nom abrégé, sans coordonnées) |
| Tableau de bord | direction ; responsable planning sans aucun montant |
| Heures offertes | direction ; responsable planning sans attribution ni retrait |

- **À répondre** : le dernier message vient du demandeur. **À relancer** : date choisie atteinte, ou 3 jours sans nouvelle après un contact. Aucun envoi automatique.
- Contact : réponse dans la messagerie, relance notée (hors note interne) ou décision sur le dossier.
- Provenance : question facultative des formulaires ou saisie de l'équipe. Aucun paramètre publicitaire ni cookie.
- Chiffres : `docs/indicateurs-commerciaux.md`. Une location couverte par des heures offertes compte comme réservation, jamais comme chiffre d'affaires ni reste à régler.
- Heures offertes : registre distinct des packs. Conditions lues dans l'offre 2027 (formations, dates d'inscription, CPF exclu si non autorisé), puis figées à l'attribution. Une attribution par inscription, faite par la direction après contrôle du financement.
- Utilisation : location confirmée de la même personne, après la fin de la formation et dans le délai, solde vérifié sous verrou, dispense de règlement existante. La durée est relue sur la réservation : une annulation rend les heures.
- Tests : `npm run commercial:check` (suivi commercial et e-learning).
