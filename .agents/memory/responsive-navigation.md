---
name: Vérifier la navigation responsive
description: Contrôler le rognage de l’en-tête et les interactions du menu avant livraison
---

Contrôler les éléments de l’en-tête fixe eux-mêmes, en particulier aux points de bascule entre navigation complète et compacte. Sur les tailles intermédiaires, garder les actions principales accessibles sans imposer la pleine navigation.

**Why:** Un bouton de réservation était visiblement coupé même lorsqu’une vérification de la largeur du document seule ne signalait pas le défaut. Élargir les libellés de l’en-tête peut le reproduire.

**How to apply:** Mesurer les limites des liens après chargement des polices. Tester le menu sur une fenêtre courte, sa fermeture au clavier et le retour du focus. Utiliser un vrai appui et relâchement pour les contrôles natifs.
