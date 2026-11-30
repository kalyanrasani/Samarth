# Samarth

Privacy-first career workspace built with Next.js App Router, Three.js WebGL shaders, Supabase Authentication + Row Level Security, and application-level AES-256-GCM envelope encryption.

## Features

- **Canonical Master Resume**: Keep one source of truth with version snapshots and restore controls. Role-tailored drafts branch separately without overwriting your Master record.
- **Role Alignment Comparison**: Measure JD vs. Resume alignment across role fit, keyword coverage, categorized skills (Technical, Functional, Interpersonal), and cited evidence with explicit per-bullet promotion controls.
- **Studio & Multi-Page PDF / Print**: Interactive section ordering, undo/redo, 8 pure-RGB printable resume layouts, isolated vector print sheets, and clean multi-page PDF export.
- **Applications & Interview Rounds Tracker**: Track saved/submitted roles, pipeline stage transitions, notes, and completed/cleared interview rounds.
- **Account & Security Controls**: Email verification, optional TOTP MFA, device session revocation, encryption key rotation, JSON account export, and self-service account deletion.

## Setup & Deployment

1. **Supabase Setup**: Follow [`supabase/README.md`](./supabase/README.md) to execute [`supabase/migrations/001_initial_schema.sql`](./supabase/migrations/001_initial_schema.sql) and configure Authentication + Redirect URLs.
2. **Environment Configuration**: Copy `.env.example` to `.env.local` (never commit `.env.local`) and populate Supabase, AI key, and `SAMARTH_MASTER_KEK_V1`.
3. **Run Locally**:
   ```bash
   npm install
   npm run dev
   ```
4. **Verify Quality & Security**:
   ```bash
   npm run lint
   npm run typecheck
   npm test
   npm run build
   ```
5. **Deploy to Vercel**: Import the GitHub repository into Vercel and add all environment secrets listed in `.env.example`.
