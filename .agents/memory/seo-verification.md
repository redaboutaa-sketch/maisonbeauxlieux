---
name: Indexation et prévisualisation
description: Interpréter correctement les mesures SEO faites dans l’environnement de développement
---

Vérifier ensemble les balises HTML et les en-têtes HTTP, sur le domaine réellement publié, avant de conclure à l’indexabilité effective.

**Why:** La prévisualisation ajoutait un X-Robots-Tag noindex alors que les pages publiques de l’application déclaraient index. Cet en-tête n’était pas présent sur le domaine publié examiné.

**How to apply:** Identifier clairement les mesures de développement et les directives voulues après publication. Ne pas chercher à rendre le domaine de test indexable ; rejouer les contrôles sur le domaine public. Vérifier aussi le contenu CMS des deux environnements : le texte d’Équilibre était déjà correct en aperçu, mais pas dans la base publiée. Ne pas conclure qu’une republication du code copie un texte de développement.

L’inventaire SEO inspecte aussi le HTML compilé. Le lancer après la compilation, jamais en parallèle : le dossier de sortie disparaît temporairement pendant le build.
