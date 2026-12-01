import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

const PROTECTED_WORKSPACE_PREFIXES = ['/workspace', '/master-resume', '/match', '/studio', '/tracker', '/cover-letter', '/privacy'];
const REDIRECT_IF_AUTHED_PAGES = ['/login', '/signup'];

function addSecurityHeaders(res: NextResponse): NextResponse {
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('X-Frame-Options', 'DENY');
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  return res;
}

export async function refreshSupabaseProxySession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });

  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();

  if (!url || !anonKey || !/^https?:\/\//i.test(url)) {
    return addSecurityHeaders(response);
  }

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, {
            ...options,
            sameSite: options?.sameSite ?? 'lax',
            secure: process.env.NODE_ENV === 'production' ? true : options?.secure,
          })
        );
        Object.entries(headers).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });

  // Optimistic session check for redirects; real authorization is re-verified in DAL & Route Handlers
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const isProtected = PROTECTED_WORKSPACE_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  const isRedirectAuthedPage = REDIRECT_IF_AUTHED_PAGES.some((prefix) => pathname.startsWith(prefix));

  if (isProtected && !user) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = '/login';
    redirectUrl.searchParams.set('next', pathname);
    return addSecurityHeaders(NextResponse.redirect(redirectUrl));
  }

  const reqPath = request.nextUrl.pathname;
  const searchType = request.nextUrl.searchParams.get('type');
  const hasCodeParam = request.nextUrl.searchParams.has('code');
  const hasTokenHash = request.nextUrl.searchParams.has('token_hash');
  if (
    (hasCodeParam || hasTokenHash) &&
    (reqPath === '/' || reqPath === '/login' || reqPath === '/signup')
  ) {
    const destUrl = request.nextUrl.clone();
    if (hasTokenHash && searchType === 'recovery') {
      destUrl.pathname = '/reset-password';
    } else if (hasTokenHash && searchType === 'signup') {
      destUrl.pathname = '/confirm-email';
    } else {
      destUrl.pathname = '/auth/callback';
    }
    return addSecurityHeaders(NextResponse.redirect(destUrl));
  }

  if (isRedirectAuthedPage && user && user.email_confirmed_at) {
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (!aal || aal.nextLevel !== 'aal2' || aal.currentLevel === 'aal2') {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = '/workspace';
      return addSecurityHeaders(NextResponse.redirect(redirectUrl));
    }
  }

  return addSecurityHeaders(response);
}
