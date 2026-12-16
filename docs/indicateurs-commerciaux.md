# Indicateurs commerciaux

Ajoutés le 16/12/2026 au tableau de bord du planning, dans le bloc dépliable « Indicateurs commerciaux ».

**Accès** : direction uniquement (`teamAccess`). Responsable planning et accueil reçoivent un refus (403). Endpoint : `GET /api/team/planning/commercial?from=AAAA-MM-JJ&to=AAAA-MM-JJ`.

**Période** : jours calendaires de Paris, bornes incluses. Une valeur non calculable vaut `null` et s'affiche « — » : aucun chiffre n'est inventé.

| Indicateur | Règle |
|---|---|
| Prospects | Demandes reçues (`support_threads`) créées sur la période, par catégorie : formation, financement, location, visite, projet, autre |
| Taux de conversion | Parmi les demandes de location ou d'inscription créées sur la période, part de celles qui sont aujourd'hui confirmées ou réalisées |
| Inscriptions confirmées | Dossiers de formation confirmés ou réalisés dont la session commence sur la période |
| Remplissage des formations | Inscriptions confirmées ÷ capacité des sessions publiées commençant sur la période |
| Locations confirmées | Dossiers de location confirmés ou réalisés dont le créneau commence sur la période |
| CA formations / CA coworking (confirmé) | Somme des **montants validés TTC** des dossiers ci-dessus. C'est un chiffre d'affaires de réservations, pas un encaissement |
| Encaissé | Paiements en ligne réels (`livemode`, statut `succeeded`, nets des remboursements) payés sur la période, plus les règlements hors ligne non annulés reçus sur la période |
| Remboursements | Montants remboursés sur les paiements en ligne payés sur la période |
| Reste à régler | Pour les réservations confirmées de la période qui ne sont pas réglées par un forfait : montant validé moins les paiements reçus (en ligne nets, hors ligne), plancher à 0 |
| Packs | Packs payés sur la période et leurs heures ; heures de forfait consommées sur des créneaux de la période |

**Non calculé** : le taux d'occupation des espaces. Il faut d'abord valider ce qui compte comme heures disponibles (horaires d'ouverture, fermetures, rendez-vous).

**Non disponible** : le suivi des relances, des rendez-vous et des conversions venant du CRM externe. Il n'existe aucune intégration (voir `RAPPORT-CRM.md` de la refonte).
