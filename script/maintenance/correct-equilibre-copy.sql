-- À appliquer uniquement sur la base publiée après vérification de la fiche
-- et sauvegarde du texte précédent. L’aperçu contient déjà une copie correcte.
-- Relancer la requête ne modifie pas les descriptions corrigées ou réécrites.
UPDATE spaces
SET description = 'L’Espace Équilibre' || substring(description FROM char_length('L’Espace Essentiel') + 1)
WHERE slug = 'espace-equilibre'
  AND starts_with(description, 'L’Espace Essentiel est un lieu dédié aux professionnels des soins du visage et du corps, pensé pour conjuguer confort, bien-être et fonctionnalité.')
RETURNING slug;
