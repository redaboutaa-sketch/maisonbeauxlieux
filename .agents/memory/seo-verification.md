---
name: Indexation et prévisualisation
description: Interpréter correctement les mesures SEO faites dans l’environnement de développement
---

Vérifier ensemble les balises HTML et les en-têtes HTTP, sur le domaine réellement publié, avant de conclure à l’indexabilité effective.

**Why:** La prévisualisation ajoutait un X-Robots-Tag noindex alors que les pages publiques de l’application déclaraient index. Cet en-tête n’était pas présent sur le domaine publié examiné.

**How to apply:** Identifier clairement les mesures de développement et les directives voulues après publication. Ne pas chercher à rendre le domaine de test indexable ; rejouer les contrôles sur le domaine public.
