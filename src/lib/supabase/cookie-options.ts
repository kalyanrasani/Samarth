import type { CookieOptions } from '@supabase/ssr';

export const SESSION_MARKER_COOKIE = 'samarth_session_ephemeral';

/**
 * Converts any Supabase auth cookie option into a strict browser-session-only
 * cookie (no Max-Age, no Expires) unless it is explicitly clearing a cookie (maxAge === 0).
 * This ensures closing the browser wipes session cookies and prompts re-login on reopen.
 */
export function toSessionOnlyCookieOptions(
  options?: CookieOptions,
  value?: string,
): CookieOptions {
  const isDeleting =
    value === '' ||
    options?.maxAge === 0 ||
    (options?.expires instanceof Date && options.expires.getTime() <= 0);

  if (isDeleting) {
    return {
      path: '/',
      sameSite: 'lax',
      ...options,
      maxAge: 0,
    };
  }

  const next: CookieOptions = {
    path: '/',
    sameSite: 'lax',
    ...options,
  };
  delete next.maxAge;
  delete next.expires;
  return next;
}

export function buildBrowserSessionCookieString(
  name: string,
  value: string,
  options?: CookieOptions,
): string {
  const normalized = toSessionOnlyCookieOptions(options, value);
  const parts = [`${encodeURIComponent(name)}=${encodeURIComponent(value)}`];
  parts.push(`Path=${normalized.path || '/'}`);

  if (normalized.domain) {
    parts.push(`Domain=${normalized.domain}`);
  }

  const sameSite =
    typeof normalized.sameSite === 'string'
      ? normalized.sameSite.charAt(0).toUpperCase() + normalized.sameSite.slice(1)
      : normalized.sameSite === false
        ? ''
        : 'Lax';
  if (sameSite) {
    parts.push(`SameSite=${sameSite}`);
  }

  if (normalized.maxAge === 0) {
    parts.push('Max-Age=0');
  }

  if (
    normalized.secure ||
    (typeof window !== 'undefined' && window.location.protocol === 'https:')
  ) {
    parts.push('Secure');
  }

  return parts.join('; ');
}

export function markBrowserEphemeralSession(): void {
  if (typeof document === 'undefined') return;
  const secureAttr =
    typeof window !== 'undefined' && window.location.protocol === 'https:'
      ? '; Secure'
      : '';
  document.cookie = `${SESSION_MARKER_COOKIE}=1; Path=/; SameSite=Lax${secureAttr}`;
}

export function clearBrowserEphemeralSession(): void {
  if (typeof document === 'undefined') return;
  const secureAttr =
    typeof window !== 'undefined' && window.location.protocol === 'https:'
      ? '; Secure'
      : '';
  document.cookie = `${SESSION_MARKER_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secureAttr}`;
}
