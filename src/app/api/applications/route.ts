import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuthenticatedContext } from '@/lib/security/authorization';
import { handleApiError } from '@/server/services/api-error';
import {
  createJobApplication,
  deleteApplicationRound,
  listJobApplications,
  softDeleteJobApplication,
  updateJobApplication,
  upsertApplicationRound,
} from '@/server/dal/application.dal';
import {
  CreateApplicationSchema,
  RoundInputSchema,
  UpdateApplicationSchema,
} from '@/lib/validation/schemas';

const PatchBodySchema = z.union([
  z.object({
    action: z.literal('upsert_round'),
    applicationId: z.string().uuid(),
    round: RoundInputSchema,
  }),
  UpdateApplicationSchema,
]);

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuthenticatedContext();
    const { searchParams } = new URL(req.url);
    const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit') || '50') || 50));
    const offset = Math.max(0, Number(searchParams.get('offset') || '0') || 0);

    const applications = await listJobApplications(ctx, limit, offset);
    return NextResponse.json({
      success: true,
      data: { applications, limit, offset },
    });
  } catch (err) {
    return handleApiError('api:applications:get', err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuthenticatedContext();
    const input = CreateApplicationSchema.parse(await req.json());
    const application = await createJobApplication(ctx, input);
    return NextResponse.json(
      { success: true, data: { application } },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError('api:applications:post', err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requireAuthenticatedContext();
    const body = PatchBodySchema.parse(await req.json());

    if ('action' in body && body.action === 'upsert_round') {
      const round = await upsertApplicationRound(ctx, body.applicationId, body.round);
      return NextResponse.json({ success: true, data: { round } });
    }

    const { id, ...patch } = body as z.infer<typeof UpdateApplicationSchema>;
    const application = await updateJobApplication(ctx, id, patch);
    return NextResponse.json({ success: true, data: { application } });
  } catch (err) {
    return handleApiError('api:applications:patch', err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const ctx = await requireAuthenticatedContext();
    const { searchParams } = new URL(req.url);
    const id = z.string().uuid().parse(searchParams.get('id'));
    const kind = searchParams.get('type');

    if (kind === 'round') {
      await deleteApplicationRound(ctx, id);
    } else {
      await softDeleteJobApplication(ctx, id);
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError('api:applications:delete', err);
  }
}
