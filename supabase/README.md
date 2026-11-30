# Samarth Supabase & Vercel Deployment Guide

## 1. Supabase Schema & RLS Setup
1. Create a Supabase project (EU or US region close to your Vercel deployment).
2. Open **SQL Editor** and run the full contents of [`supabase/migrations/001_initial_schema.sql`](./migrations/001_initial_schema.sql).
   - Creates `profiles`, `user_settings`, `consent_records`, `encrypted_data_keys`, `master_resumes`, `resume_versions`, `document_assets`, `job_applications`, `application_rounds`, `audit_logs`, `ai_usage_logs`.
   - Enables Row Level Security (`auth.uid() = user_id`), ownership immutability triggers, private Storage buckets (`samarth-avatars`, `samarth-documents`), and `purge_current_user_account()`.

## 2. Supabase Auth Settings
- Under **Authentication -> Providers -> Email**:
  - Enable **Confirm email** (verification required before workspace entry).
- Under **Authentication -> Multi-factor (MFA)**:
  - Enable **TOTP Authenticator Apps**.
- Under **Authentication -> URL Configuration**:
  - Set Site URL to your production Vercel URL (`https://your-app.vercel.app`) and add Redirect URL `https://your-app.vercel.app/auth/callback` (and `http://localhost:3000/auth/callback` for local development).
- Optional: Enable Google OAuth under Providers if you want Google sign-in active.

## 3. Vercel Environment Variables
Add these secrets inside **Vercel -> Project Settings -> Environment Variables**:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `GEMINI_API_KEY`
- `SAMARTH_MASTER_KEK_V1` (generate a fresh 32-byte base64 key: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`)
- `SAMARTH_MASTER_KEK_ID` = `kek-v1`
