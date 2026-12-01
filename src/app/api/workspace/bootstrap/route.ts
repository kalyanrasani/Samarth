import { NextResponse } from 'next/server';
import { requireAuthenticatedContext } from '@/lib/security/authorization';
import { isSuperAdminEmail } from '@/lib/security/superadmin';
import { handleApiError } from '@/server/services/api-error';
import { getUserProfile } from '@/server/dal/profile.dal';
import { DEFAULT_LAYOUT_CONFIG, getMasterResume, listResumeVersions } from '@/server/dal/resume.dal';
import { listJobApplications } from '@/server/dal/application.dal';
import { listUserUploadedDocuments } from '@/server/dal/documents.dal';

export async function GET() {
  try {
    const ctx = await requireAuthenticatedContext();
    const [
      { profile, settings, auditLogs },
      masterResume,
      versions,
      applications,
      documents,
    ] = await Promise.all([
      getUserProfile(ctx),
      getMasterResume(ctx),
      listResumeVersions(ctx),
      listJobApplications(ctx, 50, 0),
      listUserUploadedDocuments(ctx),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        profile,
        settings,
        auditLogs,
        masterResume,
        versions,
        defaultLayoutConfig: DEFAULT_LAYOUT_CONFIG,
        applications,
        documents,
        isSuperAdmin: isSuperAdminEmail(ctx.user.email),
      },
    });
  } catch (err) {
    return handleApiError('api:workspace:bootstrap', err);
  }
}
