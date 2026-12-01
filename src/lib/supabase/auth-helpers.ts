import type { User } from '@supabase/supabase-js';

export function sanitizeNextPath(rawNext: string | null): string {
  if (!rawNext) return '/workspace';
  if (!rawNext.startsWith('/') || rawNext.startsWith('//')) {
    return '/workspace';
  }
  return rawNext;
}

export function decodeJwtAmr(accessToken?: string): string[] {
  if (!accessToken) return [];
  const parts = accessToken.split('.');
  if (parts.length < 2) return [];
  try {
    const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padLength = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLength);
    const decoded = Buffer.from(padded, 'base64').toString('utf8');
    const payload = JSON.parse(decoded) as {
      amr?: Array<{ method?: string } | string>;
    };
    if (!Array.isArray(payload.amr)) return [];
    return payload.amr
      .map((entry) => (typeof entry === 'string' ? entry : entry?.method || ''))
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function isLikelyRecoverySession(
  user: Pick<User, 'recovery_sent_at'> | null,
  accessToken?: string,
  intentCookie?: string,
  nowMs = Date.now(),
): boolean {
  const amr = decodeJwtAmr(accessToken);
  if (amr.includes('recovery')) return true;

  if (!user?.recovery_sent_at) {
    return intentCookie === 'recovery';
  }

  const sentMs = Date.parse(user.recovery_sent_at);
  if (Number.isNaN(sentMs)) {
    return intentCookie === 'recovery';
  }

  // exchangeCodeForSession updates user.last_sign_in_at to now, so never compare
  // recovery_sent_at against last_sign_in_at. Use recovery window + OTP/intent signals instead.
  const withinTwoHours = nowMs - sentMs < 2 * 60 * 60 * 1000 && sentMs <= nowMs + 60_000;
  if (!withinTwoHours) return false;

  if (intentCookie === 'recovery') return true;
  if (intentCookie === 'login' || intentCookie === 'signup') return false;

  const isPasswordOrOAuth = amr.some(
    (m) => m === 'password' || m === 'oauth' || m.startsWith('sso'),
  );
  if (isPasswordOrOAuth) return false;

  const withinFreshRecoveryWindow = nowMs - sentMs < 20 * 60 * 1000;
  return amr.includes('otp') || amr.includes('pkce') || withinFreshRecoveryWindow;
}
