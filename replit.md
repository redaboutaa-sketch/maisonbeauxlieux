# Maison Beauxlieux

## Project Overview
A premium web application for Maison Beauxlieux — a beauty/aesthetics coworking space at 21 Rue de Faches, 59175 Vendeville, near Lille, France. The platform supports space rental, professional training enrollment, and complete admin management.

## Tech Stack
- **Frontend**: React 18 + TypeScript + Tailwind CSS + shadcn/ui + wouter (routing)
- **Backend**: Express.js + TypeScript
- **Database**: PostgreSQL with Drizzle ORM
- **Auth**: Session-based (express-session)
- **State**: TanStack Query v5
- **Forms**: react-hook-form + zod
- **Payments**: Stripe (stripe@20.0.0 + stripe-replit-sync@1.0.0, Replit connector)

## Architecture
- `client/src/pages/` — All page components (home, espaces, formations, tarifs, contact, etc.)
- `client/src/components/` — Shared components (navbar, footer, ui/)
- `client/src/lib/` — Auth context, query client utilities
- `server/` — Express server, routes, storage layer, database connection, seed
- `shared/schema.ts` — Drizzle schema + Zod validation types
- `client/public/images/` — Generated beauty/spa images for hero sections and backgrounds

## Key Features
- **Public pages**: Home, Spaces listing/detail, Trainings listing/detail, Pricing, About, Contact form
- **Auth**: Login/Register with session-based authentication
- **Booking**: Multi-step reservation flow for spaces and training sessions → redirect to `/paiement` after booking
- **Payments**: Stripe Checkout integration on `/paiement` (full payment or 20% deposit) + verification on `/paiement-succes`; deposit completion from success page or mon-compte
- **Client dashboard** (`/mon-compte`): Stats summary (spend, upcoming, hours), upcoming/history tabs, formation tracking, profile editing, print/PDF export, document upload (Dossier administratif — PDF/JPG/PNG/DOCX up to 5 MB, stored as base64 in PostgreSQL), contractual document signature status + signing modal
- **Contractual signing flow** (`signing-modal.tsx`): 4-step modal (Informations → Contrat 21 articles → Règlement intérieur 15 articles → Signature électronique). Required once per user before booking a space. Signature stored in `signatures` table with IP, date, denomination, SIRET, statut juridique.
- **Admin dashboard** (`/admin`): Enhanced stats + alerts, enriched bookings table (client+space/formation names), sessions with participant lists, cancellation stats, full booking management (confirm/cancel any), Signatures tab showing all signed documents with user/pro info

## Database Schema
- `users` — firstName, lastName, email, password, role (admin/client), phone
- `signatures` — userId (UNIQUE), denomination, statutJuridique, siret, adressePro, signatoryName, contractSignedAt, rulesSignedAt, ipAddress
- `documents` — userId, originalName, fileSize, mimeType, fileData (base64 data URL), label, createdAt
- `spaces` — name, slug, description, surface, capacity, pricing, equipment, usageTypes
- `trainings` — title, slug, description, duration, audience, program, price
- `training_sessions` — trainingId, startDate, endDate, capacity, remainingSeats, status
- `bookings` — userId, spaceId/trainingSessionId, bookingType, date, times, amount, status
- `contact_messages` — name, email, phone, subject, message

## Accès et données
Le démarrage ne réinitialise ni ne peuple automatiquement les données métier. Aucun compte d'exemple n'est créé. Voir `docs/messagerie.md` pour l'accès administrateur et le traitement des anciens comptes d'amorçage.

## Contact (Real)
- **Adresse**: 21 Rue de Faches, 59175 VENDEVILLE
- **Téléphone**: 03.20.16.09.15
- **Email**: maison.beauxlieux@gmail.com

## Pricing (Real)
### Espaces - Prestations
- ½ journée: 35€ | Journée: 60€
- Forfait 10h: 180€ | Forfait 30h: 450€ | Forfait 60h: 780€ | Forfait 90h: 1 080€
### Espaces - Formations
- ½ journée: 90€ | Journée: 180€/j | 2j: 170€/j | 5j: 130€/j | 7j: 120€/j

## Design (Maison Lecomte-style template)
- **Template**: Inspired by maison-lecomte.com — luxury, immersive, photography-driven design
- **Navbar**: Fixed position, transparent over hero images on homepage, transitions to solid white on scroll. Uses `no-default-hover-elevate` for custom hover styles in transparent mode.
- **Hero sections**: Full-width/full-height background images with dark overlay and centered white text on all major pages
- **Typography**: Playfair Display (serif) for headings, Plus Jakarta Sans for body. Uppercase tracking-wide for section headers and button labels.
- **Color scheme**: White backgrounds for content sections, `#f9f6f2` warm off-white for alternating sections, `#2c2c2c` dark charcoal for footer. Primary color (terracotta) for accents.
- **Text colors**: `#2c2c2c` for headings, `#666` for body text, `#888` for secondary text
- **Images**: Generated beauty/spa images stored in `client/public/images/` — used for hero sections, section backgrounds, and space cards
- **Layout**: Alternating full-width image sections between white content sections, creating an immersive scrolling experience
- **Language**: French throughout
- **Pages with hero images**: /, /espaces, /espaces/:slug, /formations, /formations/:slug, /tarifs, /a-propos, /contact (no pt-20 padding)
- **Pages without hero images**: /connexion, /reservation, /mon-compte, /admin (get pt-20 padding for fixed navbar clearance)
