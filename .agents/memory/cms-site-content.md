---
name: CMS site_content
description: Architecture du CMS intégré — table DB, hook React, API routes, onglet admin
---

# Table site_content

Créée via `runMigrations()` dans `server/seed.ts` (CREATE TABLE IF NOT EXISTS + unique index).
Structure : section TEXT, key TEXT, value TEXT, label TEXT, updated_at TIMESTAMPTZ.

# Seed par défaut

`seedSiteContent()` dans `server/seed.ts` — appelée dans les deux branches (needsReseed=true et false).
Insère 41 enregistrements couvrant : accueil (hero, welcome, features×6, founder, cta), contact (address, phone, email, hours), images (8 clés vides → fallback sur fichiers statiques).

# Hook frontend

`client/src/lib/site-content.tsx` — `useSiteContent()` retourne `c(section, key, fallback)` et `img(key, staticPath)`.
queryKey `["/api/content"]`, staleTime 5 min.

# API routes

- GET /api/content — public, retourne tous les enregistrements
- PUT /api/admin/content — admin only, upsert texte
- POST /api/admin/upload-image — admin only, image base64 max 5 Mo
- DELETE /api/admin/upload-image/:key — admin only, vide la valeur → retour fichier statique

# Onglet admin

`client/src/components/admin-content-tab.tsx` — 3 sous-onglets : Textes / Coordonnées / Images.
Champ `FieldEditor` : dirty local state (null=propre), bouton Enregistrer visible seulement si modifié.
`ImageUploader` : FileReader → base64 → POST /api/admin/upload-image ; bouton "Restaurer défaut" → DELETE.

**Why:** Permettre au client de modifier textes/images sans accès Replit ni code. Images stockées en base64 comme les documents (même pattern).

**How to apply:** Tout nouveau texte hardcodé dans home.tsx/footer.tsx/contact.tsx doit passer par `c("section", "key", fallback)` + une entrée dans seedSiteContent() + un FieldEditor dans admin-content-tab.tsx.
