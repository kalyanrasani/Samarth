import { describe, expect, it, vi, beforeEach } from 'vitest';

const mockGetUser = vi.fn();
const mockGetAal = vi.fn();
const mockSingleSettings = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
      mfa: {
        getAuthenticatorAssuranceLevel: mockGetAal,
      },
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: mockSingleSettings,
        }),
      }),
    }),
  })),
}));

import {
  assertAiProcessingAllowed,
  AuthRequiredError,
  requireAuthenticatedContext,
} from '@/lib/security/authorization';
import { checkSlidingRateLimit } from '@/lib/security/rate-limit';
import { getSystemHealthSummary } from '@/lib/security/env';

describe('Authorization, MFA assurance, Privacy Mode & Rate Limiting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated requests cleanly with 401 UNAUTHORIZED', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    await expect(requireAuthenticatedContext()).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHORIZED',
    } satisfies Partial<AuthRequiredError>);
  });

  it('blocks workspace access when email verification is incomplete (403 EMAIL_UNVERIFIED)', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'u-1', email: 'a@b.com', email_confirmed_at: null } },
      error: null,
    });

    await expect(requireAuthenticatedContext()).rejects.toMatchObject({
      status: 403,
      code: 'EMAIL_UNVERIFIED',
    });
  });

  it('requires aal2 assurance when TOTP MFA is enrolled', async () => {
    mockGetUser.mockResolvedValue({
      data: {
        user: {
          id: 'u-1',
          email: 'a@b.com',
          email_confirmed_at: '2026-01-01T00:00:00Z',
        },
      },
      error: null,
    });
    mockGetAal.mockResolvedValue({
      data: { nextLevel: 'aal2', currentLevel: 'aal1' },
    });

    await expect(requireAuthenticatedContext()).rejects.toMatchObject({
      status: 403,
      code: 'MFA_REQUIRED',
    });
  });

  it('blocks AI gateway when user sets allow_ai_processing = false or private_client_locked', async () => {
    const fakeSupabase = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { allow_ai_processing: false, privacy_mode: 'standard_encrypted' },
            }),
          }),
        }),
      }),
    } as never;

    await expect(assertAiProcessingAllowed(fakeSupabase, 'u-1', false)).rejects.toMatchObject({
      status: 403,
      code: 'AI_DISABLED_BY_PRIVACY',
    });

    const lockedSupabase = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { allow_ai_processing: true, privacy_mode: 'private_client_locked' },
            }),
          }),
        }),
      }),
    } as never;

    await expect(assertAiProcessingAllowed(lockedSupabase, 'u-1', false)).rejects.toMatchObject({
      status: 403,
      code: 'PRIVATE_MODE_LOCKED',
    });

    // Succeeds only when user explicitly unlocks per action
    await expect(assertAiProcessingAllowed(lockedSupabase, 'u-1', true)).resolves.toBeUndefined();
  });

  it('enforces sliding rate limit bucket thresholds', () => {
    const key = `test-bucket-${Date.now()}`;
    expect(checkSlidingRateLimit(key, 2, 60_000).allowed).toBe(true);
    expect(checkSlidingRateLimit(key, 2, 60_000).allowed).toBe(true);
    expect(checkSlidingRateLimit(key, 2, 60_000).allowed).toBe(false);
  });

  it('never leaks keys or model names in public health readiness summary', async () => {
    const summary = await getSystemHealthSummary();
    const raw = JSON.stringify(summary);
    expect(raw).not.toMatch(/gemini|openai|gpt|AIza|sk-/i);
    expect(Object.keys(summary).sort()).toEqual([
      'aiConfigured',
      'encryptionConfigured',
      'supabaseConfigured',
    ]);
  });
});
