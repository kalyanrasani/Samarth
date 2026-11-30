-- Samarth Database Schema, RLS Policies & Private Storage Buckets
-- Run cleanly in Supabase SQL Editor. Zero hardcoded database URLs required by the app.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ── Helper Triggers ──────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_ownership_change()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Ownership field user_id is immutable';
  END IF;
  RETURN NEW;
END;
$$;

-- ── 1. Profiles ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  encrypted_payload jsonb,
  avatar_asset_path text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT USING (auth.uid() = id);
CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
CREATE POLICY "profiles_delete_own" ON public.profiles
  FOR DELETE USING (auth.uid() = id);

-- ── 2. User Privacy & Workspace Settings ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.user_settings (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  theme text NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light')),
  privacy_mode text NOT NULL DEFAULT 'standard_encrypted' CHECK (privacy_mode IN ('standard_encrypted', 'private_client_locked')),
  allow_ai_processing boolean NOT NULL DEFAULT true,
  allow_temporary_doc_processing boolean NOT NULL DEFAULT true,
  delete_uploads_after_parse boolean NOT NULL DEFAULT false,
  consent_version text NOT NULL DEFAULT 'v1',
  consented_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER user_settings_updated_at
  BEFORE UPDATE ON public.user_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "user_settings_select_own" ON public.user_settings
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "user_settings_insert_own" ON public.user_settings
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "user_settings_update_own" ON public.user_settings
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "user_settings_delete_own" ON public.user_settings
  FOR DELETE USING (auth.uid() = user_id);

-- ── 3. Consent Records (Append-only history) ─────────────────────────────────
CREATE TABLE IF NOT EXISTS public.consent_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  consent_type text NOT NULL,
  consent_version text NOT NULL,
  granted boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_consent_records_user ON public.consent_records(user_id, created_at DESC);

ALTER TABLE public.consent_records ENABLE ROW LEVEL SECURITY;

CREATE POLICY "consent_select_own" ON public.consent_records
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "consent_insert_own" ON public.consent_records
  FOR INSERT WITH CHECK (auth.uid() = user_id);

-- ── 4. Encrypted Data Encryption Keys (Wrapped DEK metadata ONLY — NO raw keys) ──
CREATE TABLE IF NOT EXISTS public.encrypted_data_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  key_version integer NOT NULL,
  kek_id text NOT NULL,
  wrapped_dek jsonb NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  rotated_at timestamptz,
  UNIQUE(user_id, key_version)
);

CREATE INDEX IF NOT EXISTS idx_edk_user_active ON public.encrypted_data_keys(user_id, is_active);

CREATE TRIGGER edk_immutable_owner
  BEFORE UPDATE ON public.encrypted_data_keys
  FOR EACH ROW EXECUTE FUNCTION public.prevent_ownership_change();

ALTER TABLE public.encrypted_data_keys ENABLE ROW LEVEL SECURITY;

CREATE POLICY "edk_select_own" ON public.encrypted_data_keys
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "edk_insert_own" ON public.encrypted_data_keys
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "edk_update_own" ON public.encrypted_data_keys
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- ── 5. Master Resumes ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.master_resumes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'Master Resume',
  encrypted_payload jsonb NOT NULL,
  layout_config jsonb NOT NULL,
  soft_deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER master_resumes_updated_at
  BEFORE UPDATE ON public.master_resumes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER master_resumes_immutable_owner
  BEFORE UPDATE ON public.master_resumes
  FOR EACH ROW EXECUTE FUNCTION public.prevent_ownership_change();

ALTER TABLE public.master_resumes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "master_resumes_select_own" ON public.master_resumes
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "master_resumes_insert_own" ON public.master_resumes
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "master_resumes_update_own" ON public.master_resumes
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "master_resumes_delete_own" ON public.master_resumes
  FOR DELETE USING (auth.uid() = user_id);

-- ── 6. Resume Version History ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.resume_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  master_resume_id uuid NOT NULL REFERENCES public.master_resumes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  version_number integer NOT NULL,
  source text NOT NULL CHECK (source IN ('manual_edit', 'upload_import', 'promoted_from_jd', 'restore')),
  summary_note text NOT NULL DEFAULT '',
  encrypted_payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE(master_resume_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_resume_versions_user ON public.resume_versions(user_id, created_at DESC);

ALTER TABLE public.resume_versions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "resume_versions_select_own" ON public.resume_versions
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "resume_versions_insert_own" ON public.resume_versions
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "resume_versions_delete_own" ON public.resume_versions
  FOR DELETE USING (auth.uid() = user_id);

-- ── 7. Uploaded Document Assets Metadata ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.document_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  bucket_id text NOT NULL,
  storage_path text NOT NULL,
  sha256 text NOT NULL,
  mime_type text NOT NULL,
  byte_size integer NOT NULL CHECK (byte_size > 0),
  is_client_encrypted boolean NOT NULL DEFAULT false,
  delete_after_parse boolean NOT NULL DEFAULT false,
  soft_deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_document_assets_user ON public.document_assets(user_id, created_at DESC);

ALTER TABLE public.document_assets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "document_assets_select_own" ON public.document_assets
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "document_assets_insert_own" ON public.document_assets
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "document_assets_update_own" ON public.document_assets
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "document_assets_delete_own" ON public.document_assets
  FOR DELETE USING (auth.uid() = user_id);

-- ── 8. Job Applications Tracker ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.job_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  company text NOT NULL,
  job_title text NOT NULL,
  location text NOT NULL DEFAULT '',
  job_url text NOT NULL DEFAULT '',
  overall_match_score integer NOT NULL DEFAULT 0 CHECK (overall_match_score >= 0 AND overall_match_score <= 100),
  status text NOT NULL DEFAULT 'saved' CHECK (status IN ('saved', 'applied', 'interviewing', 'offer', 'rejected', 'withdrawn')),
  applied_at timestamptz,
  template_config jsonb NOT NULL,
  encrypted_payload jsonb NOT NULL,
  soft_deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_job_apps_user_status ON public.job_applications(user_id, status, updated_at DESC);

CREATE TRIGGER job_applications_updated_at
  BEFORE UPDATE ON public.job_applications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER job_applications_immutable_owner
  BEFORE UPDATE ON public.job_applications
  FOR EACH ROW EXECUTE FUNCTION public.prevent_ownership_change();

ALTER TABLE public.job_applications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "job_apps_select_own" ON public.job_applications
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "job_apps_insert_own" ON public.job_applications
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "job_apps_update_own" ON public.job_applications
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "job_apps_delete_own" ON public.job_applications
  FOR DELETE USING (auth.uid() = user_id);

-- ── 9. Application Interview Rounds ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.application_rounds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.job_applications(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  round_number integer NOT NULL CHECK (round_number >= 1),
  round_name text NOT NULL,
  status text NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'completed', 'cleared', 'not_cleared')),
  completed_at timestamptz,
  encrypted_notes jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_app_rounds_app ON public.application_rounds(application_id, round_number ASC);
CREATE INDEX IF NOT EXISTS idx_app_rounds_user ON public.application_rounds(user_id);

CREATE TRIGGER application_rounds_updated_at
  BEFORE UPDATE ON public.application_rounds
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER application_rounds_immutable_owner
  BEFORE UPDATE ON public.application_rounds
  FOR EACH ROW EXECUTE FUNCTION public.prevent_ownership_change();

ALTER TABLE public.application_rounds ENABLE ROW LEVEL SECURITY;

CREATE POLICY "app_rounds_select_own" ON public.application_rounds
  FOR SELECT USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.job_applications a
      WHERE a.id = application_id AND a.user_id = auth.uid()
    )
  );
CREATE POLICY "app_rounds_insert_own" ON public.application_rounds
  FOR INSERT WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.job_applications a
      WHERE a.id = application_id AND a.user_id = auth.uid()
    )
  );
CREATE POLICY "app_rounds_update_own" ON public.application_rounds
  FOR UPDATE USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.job_applications a
      WHERE a.id = application_id AND a.user_id = auth.uid()
    )
  ) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "app_rounds_delete_own" ON public.application_rounds
  FOR DELETE USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.job_applications a
      WHERE a.id = application_id AND a.user_id = auth.uid()
    )
  );

-- ── 10. Immutable Security Audit Logs ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action text NOT NULL,
  resource_type text NOT NULL,
  resource_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_user ON public.audit_logs(user_id, created_at DESC);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Users can read and append audit entries; users cannot update or delete audit logs.
CREATE POLICY "audit_select_own" ON public.audit_logs
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "audit_insert_own" ON public.audit_logs
  FOR INSERT WITH CHECK (auth.uid() = user_id);

-- ── 11. AI Usage Telemetry (No sensitive resume/JD text) ─────────────────────
CREATE TABLE IF NOT EXISTS public.ai_usage_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action text NOT NULL,
  status text NOT NULL,
  latency_ms integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_user_time ON public.ai_usage_logs(user_id, created_at DESC);

ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ai_usage_select_own" ON public.ai_usage_logs
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "ai_usage_insert_own" ON public.ai_usage_logs
  FOR INSERT WITH CHECK (auth.uid() = user_id);

-- ── 12. Private Storage Buckets & Folder Ownership Policies ──────────────────
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('samarth-avatars', 'samarth-avatars', false),
  ('samarth-documents', 'samarth-documents', false)
ON CONFLICT (id) DO UPDATE SET public = false;

CREATE POLICY "storage_select_own_folder" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id IN ('samarth-avatars', 'samarth-documents')
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "storage_insert_own_folder" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id IN ('samarth-avatars', 'samarth-documents')
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "storage_update_own_folder" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id IN ('samarth-avatars', 'samarth-documents')
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "storage_delete_own_folder" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id IN ('samarth-avatars', 'samarth-documents')
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ── 13. Self-Service Account Purge Function ──────────────────────────────────
-- Allows authenticated user to permanently purge all workspace data + auth record cleanly
CREATE OR REPLACE FUNCTION public.purge_current_user_account()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  target_uid uuid := auth.uid();
BEGIN
  IF target_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  DELETE FROM public.application_rounds WHERE user_id = target_uid;
  DELETE FROM public.job_applications WHERE user_id = target_uid;
  DELETE FROM public.resume_versions WHERE user_id = target_uid;
  DELETE FROM public.master_resumes WHERE user_id = target_uid;
  DELETE FROM public.document_assets WHERE user_id = target_uid;
  DELETE FROM public.encrypted_data_keys WHERE user_id = target_uid;
  DELETE FROM public.consent_records WHERE user_id = target_uid;
  DELETE FROM public.ai_usage_logs WHERE user_id = target_uid;
  DELETE FROM public.audit_logs WHERE user_id = target_uid;
  DELETE FROM public.user_settings WHERE user_id = target_uid;
  DELETE FROM public.profiles WHERE id = target_uid;
  DELETE FROM auth.users WHERE id = target_uid;
END;
$$;
