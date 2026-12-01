import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getSupabasePublicEnv } from '@/lib/security/env';
import { getServerServiceRoleKey } from '@/lib/key-vault';

export async function createSupabaseAdminClient(): Promise<SupabaseClient> {
  const { url, configured } = getSupabasePublicEnv();
  if (!configured) {
    throw new Error('SUPABASE_NOT_CONFIGURED: Missing NEXT_PUBLIC_SUPABASE_URL.');
  }

  const serviceRoleKey = await getServerServiceRoleKey();
  if (!serviceRoleKey) {
    throw new Error(
      'ADMIN_SERVICE_KEY_MISSING: Set SUPABASE_SERVICE_ROLE_KEY (or encrypted SUPABASE_SERVICE_ROLE_KEY_ENC locally) to enable Superadmin account management.'
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
