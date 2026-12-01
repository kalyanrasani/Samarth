import React from 'react';
import { render, screen } from '@testing-library/react';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LogOut } from 'lucide-react';
import { Button } from '@/components/ui/Primitives';

const mockExchangeCodeForSession = vi.fn();
const mockVerifyOtp = vi.fn();
const mockGetUser = vi.fn();
const mockGetSession = vi.fn();
const mockGetAal = vi.fn();

vi.mock('@supabase/ssr', () => ({
  createServerClient: vi.fn(
    (
      _url: string,
      _key: string,
      options: {
        cookies: {
          setAll: (items: Array<{ name: string; value: string; options: Record<string, unknown> }>) => void;
        };
      },
    ) => ({
      auth: {
        exchangeCodeForSession: async (code: string) => {
          const result = await mockExchangeCodeForSession(code);
          if (!result.error && result.data?.session) {
            options.cookies.setAll([
              {
                name: 'sb-test-auth-token',
                value: 'session-cookie-value',
                options: { path: '/', httpOnly: true, sameSite: 'lax' },
              },
            ]);
          }
          return result;
        },
        verifyOtp: async (params: { token_hash: string; type: string }) => {
          const result = await mockVerifyOtp(params);
          if (!result.error && result.data?.session) {
            options.cookies.setAll([
              {
                name: 'sb-test-auth-token',
                value: 'otp-session-cookie-value',
                options: { path: '/', httpOnly: true, sameSite: 'lax' },
              },
            ]);
          }
          return result;
        },
        getUser: mockGetUser,
        getSession: mockGetSession,
        mfa: {
          getAuthenticatorAssuranceLevel: mockGetAal,
        },
      },
    }),
  ),
}));

import { GET } from '@/app/auth/callback/route';
import { isLikelyRecoverySession } from '@/lib/supabase/auth-helpers';

function makeJwtWithAmr(amr: Array<{ method: string } | string>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub: 'user-1', amr })).toString('base64url');
  return `${header}.${payload}.sig`;
}

describe('Button layout and Supabase /auth/callback flows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-test-key';
    mockGetAal.mockResolvedValue({ data: { currentLevel: 'aal1', nextLevel: 'aal1' }, error: null });
  });

  it('keeps icon and label on one horizontal flex row inside Button children', () => {
    render(
      <Button>
        <LogOut data-testid="btn-icon" className="w-3.5 h-3.5" />
        Revoke Other Devices
      </Button>,
    );

    const button = screen.getByRole('button', { name: /revoke other devices/i });
    const icon = screen.getByTestId('btn-icon');
    const labelSpan = icon.parentElement;

    expect(button.className).toContain('inline-flex');
    expect(button.className).toContain('flex-row');
    expect(button.className).toContain('whitespace-nowrap');
    expect(labelSpan).not.toBeNull();
    expect(labelSpan?.className).toContain('inline-flex');
    expect(labelSpan?.className).toContain('flex-row');
    expect(labelSpan?.className).toContain('items-center');
    expect(labelSpan?.className).toContain('whitespace-nowrap');
  });

  it('detects password recovery even when clicked minutes after request and last_sign_in_at updated', () => {
    const now = Date.parse('2026-12-01T10:15:00.000Z');
    const fiveMinsAgo = new Date(now - 5 * 60 * 1000).toISOString();

    expect(
      isLikelyRecoverySession(
        { recovery_sent_at: fiveMinsAgo },
        makeJwtWithAmr([{ method: 'recovery' }]),
        undefined,
        now,
      ),
    ).toBe(true);

    expect(
      isLikelyRecoverySession(
        { recovery_sent_at: fiveMinsAgo },
        makeJwtWithAmr([{ method: 'otp' }]),
        undefined,
        now,
      ),
    ).toBe(true);

    // Explicit magic link login should NOT be hijacked by an earlier forgot-password email
    expect(
      isLikelyRecoverySession(
        { recovery_sent_at: fiveMinsAgo },
        makeJwtWithAmr([{ method: 'otp' }]),
        'login',
        now,
      ),
    ).toBe(false);

    // Recent recovery_sent_at without password/oauth AMR should still recover cleanly even with pkce/empty AMR
    expect(
      isLikelyRecoverySession(
        { recovery_sent_at: fiveMinsAgo },
        makeJwtWithAmr([]),
        undefined,
        now,
      ),
    ).toBe(true);

    expect(
      isLikelyRecoverySession(
        { recovery_sent_at: fiveMinsAgo },
        makeJwtWithAmr([{ method: 'password' }]),
        undefined,
        now,
      ),
    ).toBe(false);
  });

  it('routes /auth/callback recovery PKCE code (>10s old) to /reset-password?mode=update with session cookie', async () => {
    const recoverySentAt = new Date(Date.now() - 180_000).toISOString();
    const jwt = makeJwtWithAmr([{ method: 'otp' }]);

    mockExchangeCodeForSession.mockResolvedValue({
      data: {
        user: {
          id: 'u-recovery',
          recovery_sent_at: recoverySentAt,
          last_sign_in_at: new Date().toISOString(),
        },
        session: {
          access_token: jwt,
          user: { id: 'u-recovery', recovery_sent_at: recoverySentAt },
        },
      },
      error: null,
    });

    const req = new NextRequest('https://samarth.vercel.app/auth/callback?code=pkce-rec-123');
    const res = await GET(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://samarth.vercel.app/reset-password?mode=update');
    expect(res.cookies.get('sb-test-auth-token')?.value).toBe('session-cookie-value');
  });

  it('routes /auth/callback signup token_hash verification to /workspace?confirmed=1 with cookies attached', async () => {
    const jwt = makeJwtWithAmr([{ method: 'email' }]);

    mockVerifyOtp.mockResolvedValue({
      data: {
        user: { id: 'u-signup', email_confirmed_at: new Date().toISOString() },
        session: {
          access_token: jwt,
          user: { id: 'u-signup' },
        },
      },
      error: null,
    });

    const req = new NextRequest(
      'https://samarth.vercel.app/auth/callback?token_hash=hash_xyz&type=signup',
    );
    const res = await GET(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://samarth.vercel.app/workspace?confirmed=1');
    expect(res.cookies.get('sb-test-auth-token')?.value).toBe('otp-session-cookie-value');
  });

  it('redirects cross-browser signup confirmation (missing code_verifier) to /login?verified=1 cleanly', async () => {
    mockExchangeCodeForSession.mockResolvedValue({
      data: { user: null, session: null },
      error: { message: 'invalid request: both auth code and code verifier should be non-empty' },
    });

    const req = new NextRequest('https://samarth.vercel.app/auth/callback?code=pkce-signup-cross');
    const res = await GET(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://samarth.vercel.app/login?verified=1');
  });

  it('routes /auth/callback to /reset-password?mode=update when exchangeCodeForSession returns redirectType=recovery', async () => {
    const jwt = makeJwtWithAmr([{ method: 'email' }]);

    mockExchangeCodeForSession.mockResolvedValue({
      data: {
        user: { id: 'u-rec-type' },
        session: { access_token: jwt, user: { id: 'u-rec-type' } },
        redirectType: 'recovery',
      },
      error: null,
    });

    const req = new NextRequest('https://samarth.vercel.app/auth/callback?code=pkce-redirect-type');
    const res = await GET(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://samarth.vercel.app/reset-password?mode=update');
    expect(res.cookies.get('sb-test-auth-token')?.value).toBe('session-cookie-value');
  });

  it('preserves recovery destination on hash-only /auth/callback fallback when samarth_auth_intent=recovery cookie exists', async () => {
    const req = new NextRequest('https://samarth.vercel.app/auth/callback', {
      headers: { cookie: 'samarth_auth_intent=recovery' },
    });
    const res = await GET(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://samarth.vercel.app/reset-password?mode=update');
  });
});
