import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  requireAuthenticatedContext,
  type AuthenticatedContext,
} from '@/lib/security/authorization';
import { recordAuditEvent } from '@/lib/security/audit';
import { isSuperAdminEmail } from '@/lib/security/superadmin';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { getUserProfile } from '@/server/dal/profile.dal';
import { getMasterResume } from '@/server/dal/resume.dal';
import { listJobApplications } from '@/server/dal/application.dal';
import { listUserUploadedDocuments } from '@/server/dal/documents.dal';
import { handleApiError } from '@/server/services/api-error';
import type {
  AdminInspectedUserPayload,
  AdminUserDirectoryEntry,
} from '@/types';

const InspectUserSchema = z.object({
  action: z.literal('inspect_user'),
  targetUserId: z.string().uuid(),
  reason: z.string().trim().min(3).max(240).optional(),
});

function forbiddenResponse() {
  return NextResponse.json(
    {
      success: false,
      error: 'FORBIDDEN',
      message: 'Superadmin privileges are required for this action.',
    },
    { status: 403 }
  );
}

/**
 * GET /api/admin/users
 * Lists all registered users and their encryption/storage metadata WITHOUT decrypting any
 * user payloads. User resumes, profiles, and applications remain AES-256-GCM encrypted at rest.
 */
export async function GET() {
  try {
    const ctx = await requireAuthenticatedContext();
    if (!isSuperAdminEmail(ctx.user.email)) {
      return forbiddenResponse();
    }

    let adminSupabase: SupabaseClient;
    try {
      adminSupabase = await createSupabaseAdminClient();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.startsWith('ADMIN_SERVICE_KEY_MISSING')) {
        return NextResponse.json({
          success: true,
          data: {
            adminConfigured: false,
            superadminEmail: ctx.user.email || '',
            users: [],
          },
        });
      }
      throw err;
    }

    const { data: authList, error: listErr } = await adminSupabase.auth.admin.listUsers({
      page: 1,
      perPage: 100,
    });

    if (listErr) {
      throw new Error(`Failed reading auth directory: ${listErr.message}`);
    }

    const [
      { data: keyRows },
      { data: resumeRows },
      { data: appRows },
      { data: docRows },
      { data: settingsRows },
    ] = await Promise.all([
      adminSupabase
        .from('encrypted_data_keys')
        .select('user_id, key_version, is_active')
        .eq('is_active', true),
      adminSupabase.from('master_resumes').select('user_id'),
      adminSupabase
        .from('job_applications')
        .select('user_id')
        .is('soft_deleted_at', null),
      adminSupabase
        .from('document_assets')
        .select('user_id')
        .eq('bucket_id', 'samarth-documents')
        .is('soft_deleted_at', null),
      adminSupabase
        .from('user_settings')
        .select('user_id, privacy_mode, allow_ai_processing'),
    ]);

    const keyByUser = new Map<string, number>();
    for (const row of keyRows || []) {
      keyByUser.set(String(row.user_id), Number(row.key_version || 1));
    }

    const resumeCountByUser = new Map<string, number>();
    for (const row of resumeRows || []) {
      const uid = String(row.user_id);
      resumeCountByUser.set(uid, (resumeCountByUser.get(uid) || 0) + 1);
    }

    const appCountByUser = new Map<string, number>();
    for (const row of appRows || []) {
      const uid = String(row.user_id);
      appCountByUser.set(uid, (appCountByUser.get(uid) || 0) + 1);
    }

    const docCountByUser = new Map<string, number>();
    for (const row of docRows || []) {
      const uid = String(row.user_id);
      docCountByUser.set(uid, (docCountByUser.get(uid) || 0) + 1);
    }

    const settingsByUser = new Map<string, { privacyMode: string; allowAiProcessing: boolean }>();
    for (const row of settingsRows || []) {
      settingsByUser.set(String(row.user_id), {
        privacyMode: String(row.privacy_mode || 'standard_encrypted'),
        allowAiProcessing: Boolean(row.allow_ai_processing),
      });
    }

    const users: AdminUserDirectoryEntry[] = (authList?.users || []).map((u) => {
      const uid = u.id;
      const activeKeyVersion = keyByUser.get(uid) ?? null;
      const masterResumeCount = resumeCountByUser.get(uid) || 0;
      const applicationCount = appCountByUser.get(uid) || 0;
      const uploadedDocumentCount = docCountByUser.get(uid) || 0;
      const userSetting = settingsByUser.get(uid);
      const hasEncryptedData =
        activeKeyVersion !== null || masterResumeCount > 0 || applicationCount > 0;

      return {
        id: uid,
        email: u.email || '',
        createdAt: u.created_at,
        lastSignInAt: u.last_sign_in_at || null,
        emailConfirmedAt: u.email_confirmed_at || null,
        isSuperAdmin: isSuperAdminEmail(u.email),
        encryptionActive: activeKeyVersion !== null,
        activeKeyVersion,
        masterResumeCount,
        applicationCount,
        uploadedDocumentCount,
        privacyMode: userSetting?.privacyMode || 'standard_encrypted',
        allowAiProcessing: userSetting?.allowAiProcessing ?? true,
        ciphertextStatus: hasEncryptedData ? 'aes-256-gcm' : 'none',
      };
    });

    await recordAuditEvent(
      ctx.supabase,
      ctx.userId,
      'superadmin_listed_users',
      'admin_directory',
      undefined,
      { userCount: users.length }
    );

    return NextResponse.json({
      success: true,
      data: {
        adminConfigured: true,
        superadminEmail: ctx.user.email || '',
        users,
      },
    });
  } catch (err) {
    return handleApiError('api:admin:users:get', err);
  }
}

/**
 * POST /api/admin/users
 * Explicitly decrypts a user's encrypted records on-demand when required by the Superadmin,
 * recording an immutable audit event before returning the decrypted read-only payload.
 */
export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuthenticatedContext();
    if (!isSuperAdminEmail(ctx.user.email)) {
      return forbiddenResponse();
    }

    const body = InspectUserSchema.parse(await req.json());
    const reason = body.reason || 'Administrative review requested';
    const adminSupabase = await createSupabaseAdminClient();

    const { data: userResp, error: userErr } = await adminSupabase.auth.admin.getUserById(
      body.targetUserId
    );
    if (userErr || !userResp?.user) {
      return NextResponse.json(
        { success: false, error: 'NOT_FOUND', message: 'Target user account not found.' },
        { status: 404 }
      );
    }

    const targetUser = userResp.user;

    // Record immutable audit event both on the Superadmin trail and target account trail
    await Promise.all([
      recordAuditEvent(
        ctx.supabase,
        ctx.userId,
        'superadmin_inspected_user',
        'user_account',
        targetUser.id,
        {
          reason,
          targetEmail: targetUser.email || '',
        }
      ),
      targetUser.id !== ctx.userId
        ? recordAuditEvent(
            adminSupabase,
            targetUser.id,
            'superadmin_inspected_user',
            'user_account',
            targetUser.id,
            {
              reason,
              scope: 'authorized_admin_inspection',
            }
          )
        : Promise.resolve(),
    ]);

    const targetCtx: AuthenticatedContext = {
      supabase: adminSupabase,
      user: targetUser,
      userId: targetUser.id,
    };

    const warnings: string[] = [];
    const [profileRes, resumeRes, appsRes, docsRes] = await Promise.allSettled([
      getUserProfile(targetCtx),
      getMasterResume(targetCtx),
      listJobApplications(targetCtx, 25, 0),
      listUserUploadedDocuments(targetCtx),
    ]);

    let profile: AdminInspectedUserPayload['profile'] = null;
    let settings: AdminInspectedUserPayload['settings'] = null;
    if (profileRes.status === 'fulfilled') {
      profile = profileRes.value.profile;
      settings = profileRes.value.settings;
    } else {
      warnings.push('Profile record could not be decrypted cleanly.');
    }

    let masterResume: AdminInspectedUserPayload['masterResume'] = null;
    if (resumeRes.status === 'fulfilled') {
      masterResume = resumeRes.value;
    } else {
      warnings.push('Primary resume record could not be decrypted cleanly.');
    }

    let applications: AdminInspectedUserPayload['applications'] = [];
    if (appsRes.status === 'fulfilled') {
      applications = appsRes.value.map((a) => ({
        id: a.id,
        company: a.company,
        jobTitle: a.jobTitle,
        status: a.status,
        overallMatchScore: a.overallMatchScore,
        updatedAt: a.updatedAt,
      }));
    } else {
      warnings.push('Applications list could not be decrypted cleanly.');
    }

    let documents: AdminInspectedUserPayload['documents'] = [];
    if (docsRes.status === 'fulfilled') {
      documents = docsRes.value;
    } else {
      warnings.push('Uploaded document list could not be read cleanly.');
    }

    const payload: AdminInspectedUserPayload = {
      user: {
        id: targetUser.id,
        email: targetUser.email || '',
        createdAt: targetUser.created_at,
        lastSignInAt: targetUser.last_sign_in_at || null,
      },
      profile,
      settings,
      masterResume,
      applications,
      documents,
      inspectedAt: new Date().toISOString(),
      reason,
      warnings,
    };

    return NextResponse.json({
      success: true,
      data: payload,
    });
  } catch (err) {
    return handleApiError('api:admin:users:post', err);
  }
}
