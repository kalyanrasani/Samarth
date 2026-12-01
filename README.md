# Samarth

Privacy-first career workspace built with Next.js App Router, Three.js WebGL shaders, Supabase Authentication + Row Level Security, Gemini 4 Hydrogen AI processing, and application-level AES-256-GCM envelope encryption.

## Features

- **Capabilities Hub & Original Resume Archive**: Import existing PDF or DOCX resumes cleanly into structured Capabilities with automatic version snapshots and restore controls. A private copy of each uploaded resume can be previewed inline or removed at any time (unless auto-delete after parse is enabled in Privacy Controls).
- **Compare (Role Alignment Analysis)**: Measure JD vs. Capabilities alignment across role fit, keyword coverage, categorized skills (Technical, Functional, Interpersonal), and cited evidence with explicit per-bullet promotion controls.
- **Sharpen Studio & Format-Fit A4 Layouts**:
  - **1-Page Resume Formats**: `Executive Classic`, `Minimal Modern`, `Tech Grid`, `Academic Two-Column`, `Corporate Clean`, `Product Impact`, and `Startup Bold` automatically adjust typography and vertical rhythm so content fits cleanly onto 1 page.
  - **2-Page CV Format**: `Specialist CV` preserves multi-page 2-page CV pacing while splitting long sections (including individual `Core Skills` groups) across page breaks without awkward empty half-pages.
  - Pure-RGB print stylesheets with isolated multi-page vector PDF / Print export and drag-and-drop section ordering.
- **Application Tracker & Prep**: Track submitted/saved roles, pipeline stage transitions, notes, interview rounds, tailored cover letters, and interview prep.
- **Security, Privacy & Superadmin Oversight**:
  - Password + TOTP MFA authentication, session-scoped login cookies (`samarth_session_active`), device revocation, encryption key rotation, JSON export, and self-service account deletion.
  - Every user's profile, primary resume, and tracked applications remain **AES-256-GCM encrypted** with per-user data encryption keys wrapped by `SAMARTH_MASTER_KEK_V1`.
  - Optional server-side Superadmin oversight (`SAMARTH_SUPERADMIN_EMAILS` + `SUPABASE_SERVICE_ROLE_KEY`) lets designated owner accounts view user directory status while records stay encrypted, and explicitly inspect decrypted records on demand with immutable `superadmin_inspected_user` audit logging.

## Setup & Deployment

1. **Supabase Setup**: Follow [`supabase/README.md`](./supabase/README.md) to execute [`supabase/migrations/001_initial_schema.sql`](./supabase/migrations/001_initial_schema.sql) and configure Authentication + Redirect URLs.
2. **Environment Configuration**:
   - **Windows Quick Setup (Encrypted Local Secrets)**: Double-click [`connect_supabase.bat`](./connect_supabase.bat) (or run `set_api_key.bat`) to save your Supabase URL, Anon Key, 32-byte `SAMARTH_MASTER_KEK_V1_ENC`, Gemini API Key (`GEMINI_API_KEY_ENC`), optional `SUPABASE_SERVICE_ROLE_KEY_ENC`, and optional `SAMARTH_SUPERADMIN_EMAILS` using Windows DPAPI encryption in `.env.local` (never commit `.env.local`).
   - **Manual Setup**: Copy [`.env.example`](./.env.example) to `.env.local` and fill in your credentials.
3. **Run Locally**:
   - Double-click [`start_server.bat`](./start_server.bat), or run:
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
5. **Deploy to Vercel**:
   - Import the repository into Vercel.
   - Add Secret Environment Variables:
     - `NEXT_PUBLIC_SUPABASE_URL` & `NEXT_PUBLIC_SUPABASE_ANON_KEY`
     - `GEMINI_API_KEY` (uses `gemini-4-hydrogen` by default)
     - `SAMARTH_MASTER_KEK_V1` (32-byte Base64/hex key — keep backed up safely) & `SAMARTH_MASTER_KEK_ID=kek-v1`
     - *(Optional Superadmin)* `SAMARTH_SUPERADMIN_EMAILS` and `SUPABASE_SERVICE_ROLE_KEY`
