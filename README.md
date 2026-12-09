# TokenDesk — Token Booking App (Frontend)

Production Next.js (App Router), TypeScript, Tailwind CSS, and Supabase SSR frontend for outpatient clinic token booking, onboarding approvals, and live queue orchestration.

## Implemented Modules & Routes

| # | Module | Route |
|---|--------|-------|
| 1 | Landing Page & Live Queue Preview | `/` |
| 2 | Clinic Registration (Login-First Onboarding) | `/register-clinic` |
| 3 | Login / OTP Verification (Supabase Phone OTP) | `/login` |
| 4 | Clinic Admin Dashboard & Live Queue Desk | `/dashboard` |
| 5 | Doctor Management UI | `/dashboard/doctors` |
| 6 | Doctor Session Configuration UI | `/dashboard/sessions` |
| 7 | Patient Token Booking Flow (4-Step + Digital Pass) | `/book` |
| 8 | Patient Token Status / Live Queue Board | `/status` |
| 9 | Patient Bookings History | `/bookings` |
| 10 | Clinic Application Status & OTP Activation | `/clinic-status` |
| 11 | Super Admin Governance Console | `/super-admin` |

## Tech Stack

- **Next.js 16 (App Router)** + **React 19** + **TypeScript**
- **Tailwind CSS v4**
- **Supabase SSR (`@supabase/ssr` + `@supabase/supabase-js`)**
- **Lucide React** icons

## Production Backend & Auth Architecture

- **Backend Origin**: `https://token-backend-gamma.vercel.app`
- **Same-Origin BFF Proxy**: All frontend API calls target relative `/api/*` paths, which Next.js rewrites server-side to `${TOKEN_BACKEND_URL}/api/*` (configured in `next.config.ts`, defaulting to `https://token-backend-gamma.vercel.app`). This eliminates browser CORS issues and ensures same-origin Supabase SSR cookies and `Authorization: Bearer <access_token>` headers reach the backend reliably.
- **Session Handling**: Both the frontend and `https://token-backend-gamma.vercel.app` must use the **same Supabase project** (`NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`). `src/proxy.ts` refreshes auth claims on requests and protects `/dashboard` and `/super-admin`.

## Production Environment Variables (Vercel & `.env.local`)

Copy `.env.example` to `.env.local` (or set in Vercel Project Settings → Environment Variables):

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key_here
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-public-key
NEXT_PUBLIC_USE_MOCK_DATA=false
TOKEN_BACKEND_URL=https://token-backend-gamma.vercel.app
NEXT_PUBLIC_BACKEND_URL=https://token-backend-gamma.vercel.app
```

## Local Development

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).
