import 'server-only';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export class AuthRequiredError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(code: string, message: string, status = 401) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export interface AuthenticatedContext {
  supabase: SupabaseClient;
  user: User;
  userId: string;
}

/**
 * Enforces verified Supabase user authentication close to the Data Access Layer.
 * Never trusts client-provided userId values.
 */
export async function requireAuthenticatedContext(): Promise<AuthenticatedContext> {
  let supabase: SupabaseClient;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    throw new AuthRequiredError(
      'SUPABASE_NOT_CONFIGURED',
      'Authentication backend is not configured yet.',
      503
    );
  }

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    throw new AuthRequiredError('UNAUTHORIZED', 'Please sign in to access your workspace.', 401);
  }

  if (!user.email_confirmed_at) {
    throw new AuthRequiredError(
      'EMAIL_UNVERIFIED',
      'Please verify your email address before accessing protected workspace features.',
      403
    );
  }

  // If user has enrolled TOTP MFA, ensure the current session reached aal2 assurance
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
    throw new AuthRequiredError(
      'MFA_REQUIRED',
      'Two-factor authentication verification is required for this session.',
      403
    );
  }

  return {
    supabase,
    user,
    userId: user.id,
  };
}

/**
 * Verifies user consent & privacy mode allow server-side AI processing before contacting Gemini.
 */
export async function assertAiProcessingAllowed(
  supabase: SupabaseClient,
  userId: string,
  explicitConsentForLockedDoc = false
): Promise<void> {
  const { data } = await supabase
    .from('user_settings')
    .select('allow_ai_processing, privacy_mode')
    .eq('user_id', userId)
    .maybeSingle();

  if (data && data.allow_ai_processing === false) {
    throw new AuthRequiredError(
      'AI_DISABLED_BY_PRIVACY',
      'AI processing is disabled in your Privacy Center settings. Enable consent to analyze documents.',
      403
    );
  }

  if (data && data.privacy_mode === 'private_client_locked' && !explicitConsentForLockedDoc) {
    throw new AuthRequiredError(
      'PRIVATE_MODE_LOCKED',
      'Private Document Mode is active. Explicitly authorize sharing decrypted content for this AI scan.',
      403
    );
  }
}
