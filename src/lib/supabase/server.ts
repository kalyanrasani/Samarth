import 'server-only';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabasePublicEnv } from '@/lib/security/env';
import { toSessionOnlyCookieOptions } from '@/lib/supabase/cookie-options';

export async function createSupabaseServerClient(): Promise<SupabaseClient> {
  const { url, anonKey, configured } = getSupabasePublicEnv();
  if (!configured) {
    throw new Error('SUPABASE_NOT_CONFIGURED: Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY.');
  }

  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, toSessionOnlyCookieOptions(options, value));
          });
        } catch {
          // Called inside a Server Component where setting cookies is handled by Proxy
        }
      },
    },
  });
}
