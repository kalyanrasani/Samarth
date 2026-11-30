import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuthenticatedContext } from '@/lib/security/authorization';
import { handleApiError } from '@/server/services/api-error';
import {
  DEFAULT_LAYOUT_CONFIG,
  getMasterResume,
  listResumeVersions,
  restoreResumeVersion,
  saveMasterResume,
} from '@/server/dal/resume.dal';
import { ResumeDataSchema, ResumeLayoutConfigSchema } from '@/lib/validation/schemas';

const SaveResumeBodySchema = z.object({
  resume: ResumeDataSchema,
  layoutConfig: ResumeLayoutConfigSchema.optional(),
  source: z
    .enum(['manual_edit', 'upload_import', 'promoted_from_jd', 'restore'])
    .default('manual_edit'),
  summaryNote: z.string().trim().max(240).optional(),
});

const RestoreVersionBodySchema = z.object({
  action: z.literal('restore'),
  versionId: z.string().uuid(),
});

export async function GET() {
  try {
    const ctx = await requireAuthenticatedContext();
    const [masterResume, versions] = await Promise.all([
      getMasterResume(ctx),
      listResumeVersions(ctx),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        masterResume,
        versions,
        defaultLayoutConfig: DEFAULT_LAYOUT_CONFIG,
      },
    });
  } catch (err) {
    return handleApiError('api:resumes:get', err);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const ctx = await requireAuthenticatedContext();
    const body = SaveResumeBodySchema.parse(await req.json());
    const saved = await saveMasterResume(
      ctx,
      body.resume,
      body.layoutConfig || DEFAULT_LAYOUT_CONFIG,
      body.source,
      body.summaryNote || 'Updated Master Resume'
    );
    const versions = await listResumeVersions(ctx);

    return NextResponse.json({
      success: true,
      data: {
        masterResume: saved,
        versions,
      },
    });
  } catch (err) {
    return handleApiError('api:resumes:put', err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuthenticatedContext();
    const body = RestoreVersionBodySchema.parse(await req.json());
    const restored = await restoreResumeVersion(ctx, body.versionId);
    const versions = await listResumeVersions(ctx);

    return NextResponse.json({
      success: true,
      data: {
        masterResume: restored,
        versions,
      },
    });
  } catch (err) {
    return handleApiError('api:resumes:post', err);
  }
}
