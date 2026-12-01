'use client';

import { createBrowserClient, type CookieOptions } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { buildBrowserSessionCookieString } from '@/lib/supabase/cookie-options';

let browserClient: SupabaseClient | null = null;

function readDocumentCookies(): { name: string; value: string }[] {
  if (typeof document === 'undefined' || !document.cookie) return [];
  return document.cookie
    .split(';')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const idx = entry.indexOf('=');
      if (idx <= 0) return { name: decodeURIComponent(entry), value: '' };
      return {
        name: decodeURIComponent(entry.slice(0, idx)),
        value: decodeURIComponent(entry.slice(idx + 1)),
      };
    });
}

function writeDocumentCookies(
  cookiesToSet: { name: string; value: string; options?: CookieOptions }[],
): void {
  if (typeof document === 'undefined') return;
  for (const { name, value, options } of cookiesToSet) {
    document.cookie = buildBrowserSessionCookieString(name, value, options);
  }
}

export function isSupabaseBrowserConfigured(): boolean {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const key = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  return Boolean(url && key && /^https?:\/\//i.test(url));
}

export function createSupabaseBrowserClient(): SupabaseClient {
  if (browserClient) return browserClient;

  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const key = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();

  if (!url || !key) {
    throw new Error('Supabase client environment variables are not configured.');
  }

  browserClient = createBrowserClient(url, key, {
    cookies: {
      getAll: () => readDocumentCookies(),
      setAll: (cookiesToSet) => writeDocumentCookies(cookiesToSet),
    },
  });
  return browserClient;
}
