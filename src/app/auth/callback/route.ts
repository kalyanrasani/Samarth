import { NextRequest, NextResponse } from 'next/server';
import type { EmailOtpType, User } from '@supabase/supabase-js';
import { createSupabaseServerClient } from '@/lib/supabase/server';

function sanitizeNextPath(nextParam: string | null): string {
  if (!nextParam) return '/workspace';
  if (nextParam.startsWith('/') && !nextParam.startsWith('//') && !nextParam.includes('\\')) {
    return nextParam;
  }
  return '/workspace';
}

function decodeJwtAmr(accessToken?: string): string[] {
  if (!accessToken) return [];
  try {
    const part = accessToken.split('.')[1];
    if (!part) return [];
    const json = JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as {
      amr?: Array<string | { method?: string }>;
    };
    if (!Array.isArray(json.amr)) return [];
    return json.amr
      .map((entry) => (typeof entry === 'string' ? entry : entry?.method || ''))
      .filter(Boolean);
  } catch {
    return [];
  }
}

function isLikelyRecoverySession(user: User | null, accessToken?: string): boolean {
  const amr = decodeJwtAmr(accessToken);
  if (amr.includes('recovery')) return true;
  if (!user?.recovery_sent_at) return false;

  const sentMs = Date.parse(user.recovery_sent_at);
  if (Number.isNaN(sentMs)) return false;

  // Recovery links expire within ~1-2h and recovery_sent_at stays >= prior sign-in timestamp
  const withinWindow = Date.now() - sentMs < 2 * 60 * 60 * 1000;
  const lastSignInMs = user.last_sign_in_at ? Date.parse(user.last_sign_in_at) : 0;
  return withinWindow && sentMs >= lastSignInMs - 10_000;
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const otpType = searchParams.get('type') as EmailOtpType | null;
  const nextPath = sanitizeNextPath(searchParams.get('next'));
  const intentCookie = request.cookies.get('samarth_auth_intent')?.value;

  try {
    const supabase = await createSupabaseServerClient();

    if (code) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error && data.session) {
        const isRecovery =
          otpType === 'recovery' ||
          intentCookie === 'recovery' ||
          nextPath.startsWith('/reset-password') ||
          isLikelyRecoverySession(data.user, data.session.access_token);

        const target = isRecovery ? `${origin}/reset-password?mode=update` : `${origin}${nextPath}`;
        const res = NextResponse.redirect(target);
        if (intentCookie) {
          res.cookies.delete('samarth_auth_intent');
        }
        return res;
      }

      // Cross-browser/email-app PKCE links confirm server-side before redirect, so guide user gently to sign in
      if (intentCookie === 'recovery' || otpType === 'recovery') {
        const res = NextResponse.redirect(
          `${origin}/reset-password?error=${encodeURIComponent(
            'Open the password reset link in the same browser where you requested it, or request a fresh reset link.'
          )}`
        );
        res.cookies.delete('samarth_auth_intent');
        return res;
      }

      return NextResponse.redirect(`${origin}/login?verified=1`);
    }

    if (tokenHash && otpType) {
      const { error } = await supabase.auth.verifyOtp({
        type: otpType,
        token_hash: tokenHash,
      });
      if (!error) {
        if (otpType === 'recovery') {
          return NextResponse.redirect(`${origin}/reset-password?mode=update`);
        }
        return NextResponse.redirect(`${origin}${nextPath}`);
      }
      return NextResponse.redirect(
        `${origin}/login?error=${encodeURIComponent('Verification link expired or invalid. Sign in or request a new link.')}`
      );
    }

    return NextResponse.redirect(`${origin}/login`);
  } catch {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent('Workspace authentication service is not configured yet.')}`
    );
  }
}
