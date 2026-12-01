import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const {
  mockRequireAuth,
  mockRecordAuditEvent,
  mockAdminListUsers,
  mockAdminGetUserById,
  mockAdminFrom,
  mockGetUserProfile,
  mockGetMasterResume,
  mockListJobApplications,
  mockListUserUploadedDocuments,
} = vi.hoisted(() => ({
  mockRequireAuth: vi.fn(),
  mockRecordAuditEvent: vi.fn(),
  mockAdminListUsers: vi.fn(),
  mockAdminGetUserById: vi.fn(),
  mockAdminFrom: vi.fn(),
  mockGetUserProfile: vi.fn(),
  mockGetMasterResume: vi.fn(),
  mockListJobApplications: vi.fn(),
  mockListUserUploadedDocuments: vi.fn(),
}));

vi.mock('@/lib/security/authorization', () => ({
  AuthRequiredError: class AuthRequiredError extends Error {
    status: number;
    code: string;
    constructor(code: string, message: string, status = 401) {
      super(message);
      this.code = code;
      this.status = status;
    }
  },
  requireAuthenticatedContext: mockRequireAuth,
}));

vi.mock('@/lib/security/audit', () => ({
  recordAuditEvent: mockRecordAuditEvent,
}));

vi.mock('@/lib/supabase/admin', () => ({
  createSupabaseAdminClient: vi.fn(async () => ({
    auth: {
      admin: {
        listUsers: mockAdminListUsers,
        getUserById: mockAdminGetUserById,
      },
    },
    from: mockAdminFrom,
  })),
}));

vi.mock('@/server/dal/profile.dal', () => ({
  getUserProfile: mockGetUserProfile,
}));
vi.mock('@/server/dal/resume.dal', () => ({
  getMasterResume: mockGetMasterResume,
  DEFAULT_LAYOUT_CONFIG: {},
  listResumeVersions: vi.fn(),
}));
vi.mock('@/server/dal/application.dal', () => ({
  listJobApplications: mockListJobApplications,
}));
vi.mock('@/server/dal/documents.dal', () => ({
  listUserUploadedDocuments: mockListUserUploadedDocuments,
}));

import { GET, POST } from '@/app/api/admin/users/route';
import { isSuperAdminEmail } from '@/lib/security/superadmin';

describe('Superadmin access control & encrypted inspection boundaries', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SAMARTH_SUPERADMIN_EMAILS = 'owner@samarth.app';

    mockRequireAuth.mockResolvedValue({
      supabase: { from: vi.fn() },
      user: { id: 'admin-uuid', email: 'owner@samarth.app' },
      userId: 'admin-uuid',
    });

    mockAdminFrom.mockImplementation(() => ({
      select: () => ({
        eq: () => ({
          eq: () => Promise.resolve({ data: [] }),
          is: () => Promise.resolve({ data: [] }),
          then: undefined,
        }),
        is: () => Promise.resolve({ data: [] }),
      }),
    }));
  });

  it('matches allowlisted superadmin emails case-insensitively and rejects others', () => {
    expect(isSuperAdminEmail('OWNER@samarth.app')).toBe(true);
    expect(isSuperAdminEmail('standard@user.com')).toBe(false);
    expect(isSuperAdminEmail(undefined)).toBe(false);
  });

  it('rejects GET /api/admin/users with 403 FORBIDDEN for regular authenticated users', async () => {
    mockRequireAuth.mockResolvedValue({
      supabase: { from: vi.fn() },
      user: { id: 'user-uuid', email: 'regular@example.com' },
      userId: 'user-uuid',
    });

    const res = await GET();
    const json = await res.json();

    expect(res.status).toBe(403);
    expect(json.error).toBe('FORBIDDEN');
    expect(mockAdminListUsers).not.toHaveBeenCalled();
  });

  it('lists users with encryption metadata without calling payload decryption on GET', async () => {
    mockAdminListUsers.mockResolvedValue({
      data: {
        users: [
          {
            id: '11111111-1111-4111-8111-111111111111',
            email: 'candidate@example.com',
            created_at: '2026-12-01T00:00:00Z',
            last_sign_in_at: '2026-12-01T05:00:00Z',
            email_confirmed_at: '2026-12-01T00:05:00Z',
          },
        ],
      },
      error: null,
    });

    mockAdminFrom.mockImplementation((table: string) => {
      if (table === 'encrypted_data_keys') {
        return {
          select: () => ({
            eq: () =>
              Promise.resolve({
                data: [
                  {
                    user_id: '11111111-1111-4111-8111-111111111111',
                    key_version: 2,
                    is_active: true,
                  },
                ],
              }),
          }),
        };
      }
      if (table === 'master_resumes') {
        return {
          select: () =>
            Promise.resolve({
              data: [{ user_id: '11111111-1111-4111-8111-111111111111' }],
            }),
        };
      }
      if (table === 'job_applications') {
        return {
          select: () => ({
            is: () => Promise.resolve({ data: [] }),
          }),
        };
      }
      if (table === 'document_assets') {
        return {
          select: () => ({
            eq: () => ({
              is: () => Promise.resolve({ data: [] }),
            }),
          }),
        };
      }
      return {
        select: () => Promise.resolve({ data: [] }),
      };
    });

    const res = await GET();
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data.adminConfigured).toBe(true);
    expect(json.data.users).toHaveLength(1);
    expect(json.data.users[0]).toMatchObject({
      email: 'candidate@example.com',
      encryptionActive: true,
      activeKeyVersion: 2,
      masterResumeCount: 1,
      ciphertextStatus: 'aes-256-gcm',
    });
    expect(mockGetUserProfile).not.toHaveBeenCalled();
    expect(mockGetMasterResume).not.toHaveBeenCalled();
  });

  it('rejects POST inspect_user with 403 for non-superadmin and audits valid inspection', async () => {
    mockRequireAuth.mockResolvedValueOnce({
      supabase: { from: vi.fn() },
      user: { id: 'user-uuid', email: 'regular@example.com' },
      userId: 'user-uuid',
    });

    const deniedReq = new NextRequest('http://localhost/api/admin/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'inspect_user',
        targetUserId: '11111111-1111-4111-8111-111111111111',
      }),
    });
    const deniedRes = await POST(deniedReq);
    expect(deniedRes.status).toBe(403);

    mockAdminGetUserById.mockResolvedValue({
      data: {
        user: {
          id: '11111111-1111-4111-8111-111111111111',
          email: 'candidate@example.com',
          created_at: '2026-12-01T00:00:00Z',
          last_sign_in_at: null,
        },
      },
      error: null,
    });
    mockGetUserProfile.mockResolvedValue({
      profile: {
        id: '11111111-1111-4111-8111-111111111111',
        fullName: 'Asha Rao',
        headline: 'Systems Engineer',
        email: 'candidate@example.com',
        phone: '',
        location: 'Bengaluru',
        updatedAt: '2026-12-01T00:00:00Z',
      },
      settings: {
        theme: 'dark',
        privacyMode: 'standard_encrypted',
        allowAiProcessing: true,
        allowTemporaryDocProcessing: true,
        deleteUploadsAfterParse: false,
        consentVersion: 'v1',
      },
      auditLogs: [],
    });
    mockGetMasterResume.mockResolvedValue(null);
    mockListJobApplications.mockResolvedValue([]);
    mockListUserUploadedDocuments.mockResolvedValue([]);

    const okReq = new NextRequest('http://localhost/api/admin/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'inspect_user',
        targetUserId: '11111111-1111-4111-8111-111111111111',
        reason: 'Verify encrypted profile recovery',
      }),
    });
    const okRes = await POST(okReq);
    const okJson = await okRes.json();

    expect(okRes.status).toBe(200);
    expect(okJson.data.profile.fullName).toBe('Asha Rao');
    expect(mockRecordAuditEvent).toHaveBeenCalledWith(
      expect.anything(),
      'admin-uuid',
      'superadmin_inspected_user',
      'user_account',
      '11111111-1111-4111-8111-111111111111',
      expect.objectContaining({
        reason: 'Verify encrypted profile recovery',
      })
    );
  });
});
