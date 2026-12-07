# TokenDesk — Token Booking App (Frontend)

Production-ready Next.js (App Router), TypeScript, Tailwind CSS, and Supabase JS Client frontend for outpatient clinic token booking and live queue orchestration.

## Implemented Modules & Routes

| # | Module | Route |
|---|--------|-------|
| 1 | Landing Page & Live Queue Preview | `/` |
| 2 | Clinic Registration (3-Step Wizard) | `/register-clinic` |
| 3 | Login / OTP Verification (Phone & Email) | `/login` |
| 4 | Clinic Admin Dashboard & Live Queue Desk | `/dashboard` |
| 5 | Doctor Management UI | `/dashboard/doctors` |
| 6 | Doctor Session Configuration UI | `/dashboard/sessions` |
| 7 | Patient Token Booking Flow (4-Step + Digital Pass) | `/book` |
| 8 | Patient Token Status / Live Queue Board | `/status` |

## Tech Stack

- **Next.js 16 (App Router)** + **React 19** + **TypeScript**
- **Tailwind CSS v4**
- **Supabase JS Client (`@supabase/supabase-js`)**
- **Lucide React** icons

## Local Development

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Supabase Integration Guide

The frontend is designed to run cleanly in interactive mock mode until all Supabase tables and RPCs are ready.

1. Copy `.env.example` to `.env.local` and set your project credentials:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-public-key
   NEXT_PUBLIC_USE_MOCK_DATA=false
   ```
2. Typed client initialization lives in `src/lib/supabase/client.ts`.
3. PostgreSQL table schemas (`profiles`, `clinics`, `doctors`, `doctor_sessions`, `tokens`) are defined in `src/types/database.ts`.
4. All query and mutation boundaries are isolated in `src/lib/services/dataService.ts`.
