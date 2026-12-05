-- Texte alternatif propre à la photo de chaque espace (colonne facultative, aucune donnée existante modifiée).
ALTER TABLE "spaces" ADD COLUMN IF NOT EXISTS "image_alt" text;
