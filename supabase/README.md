# Samarth Supabase & Vercel Deployment Guide

## 1. Supabase Schema & RLS Setup
1. Create a Supabase project (EU or US region close to your Vercel deployment).
2. Open **SQL Editor** and run the full contents of [`supabase/migrations/001_initial_schema.sql`](./migrations/001_initial_schema.sql).
   - Creates `profiles`, `user_settings`, `consent_records`, `encrypted_data_keys`, `master_resumes`, `resume_versions`, `document_assets`, `job_applications`, `application_rounds`, `audit_logs`, `ai_usage_logs`.
   - Enables Row Level Security (`auth.uid() = user_id`), ownership immutability triggers, private Storage buckets (`samarth-avatars`, `samarth-documents`), and `purge_current_user_account()`.

## 2. Supabase Auth & Email Settings
- Under **Authentication -> Providers -> Email**:
  - Enable **Confirm email** (verification required before workspace entry).
- Under **Authentication -> Multi-factor (MFA)**:
  - Enable **TOTP Authenticator Apps**.
- Under **Authentication -> URL Configuration**:
  - Set **Site URL** to `https://samarth-vault.vercel.app` (without trailing slash) — NOT `/login` or `/signup`.
  - Under **Redirect URLs**, add:
    - `https://samarth-vault.vercel.app/**`
    - `https://samarth-vault.vercel.app/auth/callback`
    - `https://samarth-vault.vercel.app/reset-password`
    - `https://samarth-vault.vercel.app/confirm-email`
    - `http://localhost:3000/**` (for local development)
- Optional (only if you enable a free Custom SMTP provider like Resend or Brevo to unlock **Authentication -> Email Templates**):
  - Paste [`supabase/email-templates/confirm-signup.html`](./email-templates/confirm-signup.html) into **Confirm signup** (routes directly to `/confirm-email?token_hash={{ .TokenHash }}&type=signup`).
  - Paste [`supabase/email-templates/reset-password.html`](./email-templates/reset-password.html) into **Reset Password** (routes directly to `/reset-password?token_hash={{ .TokenHash }}&type=recovery` so users land directly on the password-change page in any browser).
  - Paste [`supabase/email-templates/magic-link.html`](./email-templates/magic-link.html) into **Magic Link**.

## 3. Vercel Environment Variables
Add these secrets inside **Vercel -> Project Settings -> Environment Variables**:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `GEMINI_API_KEY`
- `SAMARTH_MASTER_KEK_V1` (generate a fresh 32-byte base64 key: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`)
- `SAMARTH_MASTER_KEK_ID` = `kek-v1`
