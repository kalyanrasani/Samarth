import { NextRequest, NextResponse } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createSupabaseServerClient } from '@/lib/supabase/server';

function sanitizeNextPath(nextParam: string | null): string {
  if (!nextParam) return '/workspace';
  if (nextParam.startsWith('/') && !nextParam.startsWith('//') && !nextParam.includes('\\')) {
    return nextParam;
  }
  return '/workspace';
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const otpType = searchParams.get('type') as EmailOtpType | null;
  const nextPath = sanitizeNextPath(searchParams.get('next'));

  try {
    const supabase = await createSupabaseServerClient();

    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        return NextResponse.redirect(`${origin}${nextPath}`);
      }
      return NextResponse.redirect(
        `${origin}/login?error=${encodeURIComponent('Authentication link expired or invalid. Please try again.')}`
      );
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
        `${origin}/login?error=${encodeURIComponent('Verification link expired or invalid.')}`
      );
    }

    return NextResponse.redirect(`${origin}/login`);
  } catch {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent('Workspace authentication service is not configured yet.')}`
    );
  }
}
