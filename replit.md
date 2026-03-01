# Maison Nass Coworking

## Project Overview
A premium web application for Maison Nass Coworking — a beauty/aesthetics coworking space in Vendeville, near Lille, France. The platform supports space rental, professional training enrollment, and complete admin management.

## Tech Stack
- **Frontend**: React 18 + TypeScript + Tailwind CSS + shadcn/ui + wouter (routing)
- **Backend**: Express.js + TypeScript
- **Database**: PostgreSQL with Drizzle ORM
- **Auth**: Session-based (express-session)
- **State**: TanStack Query v5
- **Forms**: react-hook-form + zod

## Architecture
- `client/src/pages/` — All page components (home, espaces, formations, tarifs, contact, etc.)
- `client/src/components/` — Shared components (navbar, footer, ui/)
- `client/src/lib/` — Auth context, query client utilities
- `server/` — Express server, routes, storage layer, database connection, seed
- `shared/schema.ts` — Drizzle schema + Zod validation types

## Key Features
- **Public pages**: Home, Spaces listing/detail, Trainings listing/detail, Pricing, About, Contact form
- **Auth**: Login/Register with session-based authentication
- **Booking**: Multi-step reservation flow for spaces (hourly/half-day/full-day) and training sessions
- **Client dashboard**: View bookings, cancel pending reservations
- **Admin dashboard**: Overview stats, manage bookings/spaces/trainings/sessions/users/messages

## Database Schema
- `users` — firstName, lastName, email, password, role (admin/client), phone
- `spaces` — name, slug, description, surface, capacity, pricing, equipment, usageTypes
- `trainings` — title, slug, description, duration, audience, program, price
- `training_sessions` — trainingId, startDate, endDate, capacity, remainingSeats, status
- `bookings` — userId, spaceId/trainingSessionId, bookingType, date, times, amount, status
- `contact_messages` — name, email, phone, subject, message

## Demo Accounts
- **Admin**: admin@maisonnass.fr / Admin123!
- **Client 1**: sophie@example.com / Client123!
- **Client 2**: lea@example.com / Client123!

## Design
Premium aesthetic with warm beige/terracotta palette. Playfair Display for headings, Plus Jakarta Sans for body text. French language throughout.
