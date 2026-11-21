---
name: Mesure facultative et résultats métier
description: Convention de mesure, confidentialité et lecture du taux de confirmation
---

Les consultations consenties et les résultats métier sont deux périmètres différents. La source métier est le dossier existant et son historique, jamais une visite de l’administrateur. Les conversions web doivent correspondre à une écriture persistée et être distinctes pour l’intérêt et l’inscription.

**Why:** Le cahier des charges refuse le double comptage entre demande et premier message, les booléens d’interface comme preuve d’une confirmation et les taux mêlant toutes les demandes aux seules visites consenties.

**How to apply:** Ne pas transmettre l’URL réelle ni identifiant de dossier au fournisseur de mesure. Tester le refus et le retrait en navigateur et le transport dans un environnement isolé. Afficher la cohorte par date de réception séparément des transitions survenues pendant la période.
