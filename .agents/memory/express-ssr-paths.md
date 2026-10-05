---
name: Chemins Express et SSR
description: Piège de classement des pages dans les middlewares montés
---

Dans un fallback SSR monté avec Express, classifier la page à partir de l’URL originale de la requête, en retirant seulement la query string, et non à partir du chemin relatif au montage.

**Why:** Le montage wildcard amputait le chemin et faisait servir les métadonnées de l’accueil à d’autres pages, malgré un DOM corrigé ensuite côté client. Le contrôle HTTP direct a détecté le problème.

**How to apply:** Toute modification du pipeline de rendu doit être vérifiée sur le HTML initial de plusieurs URL, pas seulement sur leur titre après hydratation.
