---
name: Sécurité des demandes et des e-mails
description: Contraintes de livraison, de rapprochement client et de migration à conserver dans les prochaines étapes.
---

Ne jamais rattacher une demande publique à un compte uniquement parce que l’e-mail correspond. Exiger une preuve de contrôle de la boîte, même lorsque le compte existait avant la demande. Ne pas transformer une remise SMTP incertaine en relance automatique.

**Why:** l’inscription publique ne prouve pas le contrôle de l’adresse et SMTP ne garantit pas une remise exactement une fois après une coupure en cours d’envoi. Une relance à l’aveugle risque d’envoyer deux notifications ; un rapprochement par adresse seule risque de donner accès au message d’un tiers.

**How to apply:** réutiliser le même mécanisme de rattachement et les événements d’envoi idempotents pour les formulaires de réservation et les invitations. Traiter séparément l’échec SMTP confirmé et l’issue incertaine.

Ne pas lancer une synchronisation Drizzle de l’application avec un schéma partiel : un filtre de tables ne protège pas les types enum et les séquences des autres tables.

**Why:** cette commande peut tenter de supprimer des objets hors périmètre même quand aucun changement destructeur n’est attendu.

**How to apply:** garder la génération SQL limitée au module et appliquer uniquement les instructions additives contrôlées en développement ; utiliser la publication gérée pour le schéma de production. Ne jamais restaurer l’ancien amorçage destructeur comme moyen de récupération.
