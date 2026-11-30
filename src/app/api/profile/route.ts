import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuthenticatedContext } from '@/lib/security/authorization';
import { recordAuditEvent } from '@/lib/security/audit';
import { handleApiError } from '@/server/services/api-error';
import {
  getUserProfile,
  purgeUserAccountData,
  rotateUserEncryptionKey,
  updatePrivacySettings,
  upsertUserProfile,
} from '@/server/dal/profile.dal';
import { getMasterResume, listResumeVersions } from '@/server/dal/resume.dal';
import { listJobApplications } from '@/server/dal/application.dal';
import { PrivacySettingsSchema, ProfileUpdateSchema } from '@/lib/validation/schemas';

const PutProfileBodySchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('profile'),
    data: ProfileUpdateSchema,
  }),
  z.object({
    kind: z.literal('privacy'),
    data: PrivacySettingsSchema,
  }),
]);

const PostProfileBodySchema = z.object({
  action: z.literal('rotate_key'),
});

async function clearUserStorageBucket(
  ctx: Awaited<ReturnType<typeof requireAuthenticatedContext>>,
  bucketId: 'samarth-avatars' | 'samarth-documents'
) {
  const { data: objects } = await ctx.supabase.storage.from(bucketId).list(ctx.userId, { limit: 200 });
  if (objects && objects.length > 0) {
    const paths = objects.map((obj) => `${ctx.userId}/${obj.name}`);
    await ctx.supabase.storage.from(bucketId).remove(paths);
  }
}

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuthenticatedContext();
    const { searchParams } = new URL(req.url);
    const shouldExport = searchParams.get('export') === '1';

    if (!shouldExport) {
      const result = await getUserProfile(ctx);
      return NextResponse.json({ success: true, data: result });
    }

    const [{ profile, settings, auditLogs }, masterResume, resumeVersions, applications] =
      await Promise.all([
        getUserProfile(ctx),
        getMasterResume(ctx),
        listResumeVersions(ctx),
        listJobApplications(ctx, 200, 0),
      ]);

    await recordAuditEvent(ctx.supabase, ctx.userId, 'export_user_data', 'account');

    return NextResponse.json({
      success: true,
      data: {
        exportedAt: new Date().toISOString(),
        accountEmail: ctx.user.email || profile.email,
        profile,
        settings,
        masterResume,
        resumeVersions,
        applications,
        auditLogs,
      },
    });
  } catch (err) {
    return handleApiError('api:profile:get', err);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const ctx = await requireAuthenticatedContext();
    const body = PutProfileBodySchema.parse(await req.json());

    if (body.kind === 'profile') {
      const profile = await upsertUserProfile(ctx, body.data);
      return NextResponse.json({ success: true, data: { profile } });
    }

    const settings = await updatePrivacySettings(ctx, body.data);
    return NextResponse.json({ success: true, data: { settings } });
  } catch (err) {
    return handleApiError('api:profile:put', err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuthenticatedContext();
    PostProfileBodySchema.parse(await req.json());
    const rotated = await rotateUserEncryptionKey(ctx);
    return NextResponse.json({ success: true, data: rotated });
  } catch (err) {
    return handleApiError('api:profile:post', err);
  }
}

export async function DELETE() {
  try {
    const ctx = await requireAuthenticatedContext();
    await Promise.all([
      clearUserStorageBucket(ctx, 'samarth-avatars'),
      clearUserStorageBucket(ctx, 'samarth-documents'),
    ]);
    await purgeUserAccountData(ctx);
    await ctx.supabase.auth.signOut().catch(() => undefined);
    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError('api:profile:delete', err);
  }
}
