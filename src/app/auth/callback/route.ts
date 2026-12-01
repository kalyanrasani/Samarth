import { NextRequest, NextResponse } from 'next/server';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import type { EmailOtpType, User } from '@supabase/supabase-js';
import {
  isLikelyRecoverySession,
  sanitizeNextPath,
} from '@/lib/supabase/auth-helpers';
import {
  SESSION_MARKER_COOKIE,
  toSessionOnlyCookieOptions,
} from '@/lib/supabase/cookie-options';

function redirectWithCookies(
  targetUrl: string,
  cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>,
  markEphemeral = false,
): NextResponse {
  const response = NextResponse.redirect(targetUrl);
  for (const { name, value, options } of cookiesToSet) {
    response.cookies.set(name, value, toSessionOnlyCookieOptions(options, value));
  }
  if (markEphemeral) {
    response.cookies.set(SESSION_MARKER_COOKIE, '1', {
      path: '/',
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
    });
  }
  response.cookies.set('samarth_auth_intent', '', { path: '/', maxAge: 0 });
  return response;
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const origin = url.origin;
  const code = url.searchParams.get('code');
  const tokenHash = url.searchParams.get('token_hash');
  const otpType = url.searchParams.get('type') as EmailOtpType | null;
  const nextPath = sanitizeNextPath(url.searchParams.get('next'));
  const errorDesc = url.searchParams.get('error_description') || url.searchParams.get('error');
  const intentCookie = request.cookies.get('samarth_auth_intent')?.value;

  const isRecoveryIntent =
    otpType === 'recovery' ||
    intentCookie === 'recovery' ||
    nextPath.startsWith('/reset-password');

  if (errorDesc) {
    const dest = isRecoveryIntent ? '/reset-password' : '/login';
    return redirectWithCookies(
      `${origin}${dest}?error=${encodeURIComponent(errorDesc)}`,
      [],
    );
  }

  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const supabaseAnonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  if (!supabaseUrl || !supabaseAnonKey) {
    return redirectWithCookies(
      `${origin}/login?error=${encodeURIComponent('Authentication service is not configured.')}`,
      [],
    );
  }

  const cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }> = [];
  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(items) {
        for (const item of items) {
          cookiesToSet.push(item);
        }
      },
    },
  });

  let activeUser: User | null = null;
  let activeAccessToken: string | undefined;
  let pkceRedirectType: string | null = null;

  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      const lowerMsg = error.message.toLowerCase();
      if (lowerMsg.includes('code verifier') || lowerMsg.includes('code_verifier')) {
        if (isRecoveryIntent) {
          return redirectWithCookies(
            `${origin}/reset-password?error=${encodeURIComponent('Open the reset link in the same browser you requested it in, or request a fresh link below.')}`,
            cookiesToSet,
          );
        }
        return redirectWithCookies(`${origin}/login?verified=1`, cookiesToSet);
      }
      const dest = isRecoveryIntent ? '/reset-password' : '/login';
      return redirectWithCookies(
        `${origin}${dest}?error=${encodeURIComponent(error.message)}`,
        cookiesToSet,
      );
    }
    activeUser = data.user ?? data.session?.user ?? null;
    activeAccessToken = data.session?.access_token;
    pkceRedirectType =
      (data as { redirectType?: string | null }).redirectType ?? null;
  } else if (tokenHash && otpType) {
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: otpType,
    });
    if (error) {
      const dest = otpType === 'recovery' || isRecoveryIntent ? '/reset-password' : '/login';
      return redirectWithCookies(
        `${origin}${dest}?error=${encodeURIComponent(error.message)}`,
        cookiesToSet,
      );
    }
    activeUser = data.user ?? data.session?.user ?? null;
    activeAccessToken = data.session?.access_token;
  } else {
    const fallbackDest = isRecoveryIntent ? '/reset-password?mode=update' : '/login';
    return redirectWithCookies(`${origin}${fallbackDest}`, cookiesToSet);
  }

  if (!activeUser) {
    const { data: userRes } = await supabase.auth.getUser();
    activeUser = userRes.user ?? null;
  }

  if (!activeAccessToken) {
    const { data: sessionRes } = await supabase.auth.getSession();
    activeAccessToken = sessionRes.session?.access_token;
  }

  if (
    otpType === 'recovery' ||
    pkceRedirectType === 'recovery' ||
    nextPath.startsWith('/reset-password') ||
    isLikelyRecoverySession(activeUser, activeAccessToken, intentCookie)
  ) {
    return redirectWithCookies(`${origin}/reset-password?mode=update`, cookiesToSet, true);
  }

  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
    return redirectWithCookies(`${origin}/login?mfa=required`, cookiesToSet, true);
  }

  if (otpType === 'signup' || intentCookie === 'signup') {
    const target = nextPath === '/workspace' ? '/workspace?confirmed=1' : nextPath;
    return redirectWithCookies(`${origin}${target}`, cookiesToSet, true);
  }

  return redirectWithCookies(`${origin}${nextPath}`, cookiesToSet, true);
}
