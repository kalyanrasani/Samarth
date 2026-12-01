import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { requireAuthenticatedContext, assertAiProcessingAllowed } from '@/lib/security/authorization';
import { enforceAiQuota } from '@/lib/security/rate-limit';
import { recordAiUsage, recordAuditEvent } from '@/lib/security/audit';
import { handleApiError } from '@/server/services/api-error';
import {
  aiEnhanceSummary,
  aiEvaluateJdMatch,
  aiExtractJdJson,
  aiExtractResumeJson,
  aiGenerateCoverLetter,
  aiGenerateSurvey,
  aiOptimizeTailoredResume,
  aiSynthesizeCapabilities,
} from '@/server/ai/gemini-gateway';
import {
  CoverLetterDataSchema,
  JobDescriptionSchema,
  ResumeDataSchema,
  SurveyQuestionSchema,
  UploadedDocumentInputSchema,
} from '@/lib/validation/schemas';
import type { JobDescription } from '@/types';

const PhotoPreserveSchema = z
  .object({
    showPhoto: z.boolean().default(false),
    photoShape: z.enum(['circle', 'rounded', 'square']).default('circle'),
    photoAssetPath: z.string().trim().max(300).optional(),
    photoUrl: z.string().max(3_000_000).optional(),
  })
  .optional();

const AiRequestSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('extract_resume'),
    document: UploadedDocumentInputSchema,
    preservePhoto: PhotoPreserveSchema,
    explicitConsentForLockedDoc: z.boolean().optional(),
  }),
  z.object({
    action: z.literal('ingest_and_analyze'),
    resumeDocument: UploadedDocumentInputSchema.optional(),
    currentResume: ResumeDataSchema.optional(),
    jdDocument: UploadedDocumentInputSchema,
    jobTitle: z.string().trim().max(180).optional(),
    company: z.string().trim().max(180).optional(),
    explicitConsentForLockedDoc: z.boolean().optional(),
  }),
  z.object({
    action: z.literal('analyze'),
    resume: ResumeDataSchema,
    jd: JobDescriptionSchema,
    explicitConsentForLockedDoc: z.boolean().optional(),
  }),
  z.object({
    action: z.literal('generate_survey'),
    resume: ResumeDataSchema,
    jd: JobDescriptionSchema,
    explicitConsentForLockedDoc: z.boolean().optional(),
  }),
  z.object({
    action: z.literal('generate_cover_letter'),
    resume: ResumeDataSchema,
    jd: JobDescriptionSchema,
    surveyQuestions: z.array(SurveyQuestionSchema).max(20).default([]),
    tone: CoverLetterDataSchema.shape.tone.default('professional'),
    explicitConsentForLockedDoc: z.boolean().optional(),
  }),
  z.object({
    action: z.literal('enhance_summary'),
    resume: ResumeDataSchema,
    jd: JobDescriptionSchema,
    explicitConsentForLockedDoc: z.boolean().optional(),
  }),
  z.object({
    action: z.literal('auto_optimize_resume'),
    resume: ResumeDataSchema,
    jd: JobDescriptionSchema,
    explicitConsentForLockedDoc: z.boolean().optional(),
  }),
  z.object({
    action: z.literal('synthesize_capabilities'),
    payload: z.object({
      fullName: z.string().trim().max(120),
      jobTitle: z.string().trim().max(150).default(''),
      email: z.string().trim().max(160).default(''),
      phone: z.string().trim().max(60).default(''),
      location: z.string().trim().max(160).default(''),
      linkedin: z.string().trim().max(240).optional(),
      github: z.string().trim().max(240).optional(),
      website: z.string().trim().max(240).optional(),
      casualRoles: z
        .array(
          z.object({
            company: z.string().trim().max(160).default(''),
            role: z.string().trim().max(160).default(''),
            location: z.string().trim().max(120).default(''),
            startDate: z.string().trim().max(40).default(''),
            endDate: z.string().trim().max(40).default(''),
            current: z.boolean().default(false),
            casualDescription: z.string().trim().max(3000).default(''),
          })
        )
        .max(20)
        .default([]),
      rawSkills: z.array(z.string().trim().max(80)).max(60).default([]),
      projectsNote: z.string().trim().max(3000).optional(),
      educationNote: z.string().trim().max(2000).optional(),
      baseResume: ResumeDataSchema.optional(),
    }),
    explicitConsentForLockedDoc: z.boolean().optional(),
  }),
]);

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  let userId = '';
  let supabaseClient: SupabaseClient | null = null;
  let actionName = 'unknown';

  try {
    const ctx = await requireAuthenticatedContext();
    userId = ctx.userId;
    supabaseClient = ctx.supabase;

    const rawBody = await req.json();
    const body = AiRequestSchema.parse(rawBody);
    actionName = body.action;

    const quota = await enforceAiQuota(ctx.supabase, ctx.userId, body.action);
    if (!quota.allowed) {
      await recordAiUsage(ctx.supabase, ctx.userId, body.action, 'rate_limited', Date.now() - startedAt);
      return NextResponse.json(
        {
          success: false,
          error: 'RATE_LIMITED',
          message: 'Workspace processing limit reached briefly. Please try again in a few minutes.',
          retryAfterSeconds: Math.ceil(quota.resetAfterMs / 1000),
        },
        { status: 429 }
      );
    }

    if (body.action === 'extract_resume') {
      let allowExternal = true;
      try {
        await assertAiProcessingAllowed(
          ctx.supabase,
          ctx.userId,
          Boolean(body.explicitConsentForLockedDoc)
        );
      } catch {
        allowExternal = false;
      }

      const resume = await aiExtractResumeJson(
        body.document,
        body.preservePhoto,
        allowExternal
      );
      await Promise.all([
        recordAiUsage(ctx.supabase, ctx.userId, body.action, 'ok', Date.now() - startedAt),
        recordAuditEvent(ctx.supabase, ctx.userId, 'ai_extract_resume', 'resume_upload', undefined, {
          mimeType: body.document.mimeType,
        }),
      ]);
      return NextResponse.json({ success: true, data: { resume } });
    }

    if (body.action === 'synthesize_capabilities') {
      let allowExternal = true;
      try {
        await assertAiProcessingAllowed(
          ctx.supabase,
          ctx.userId,
          Boolean(body.explicitConsentForLockedDoc)
        );
      } catch {
        allowExternal = false;
      }

      const resume = await aiSynthesizeCapabilities(body.payload, allowExternal);
      await Promise.all([
        recordAiUsage(ctx.supabase, ctx.userId, body.action, 'ok', Date.now() - startedAt),
        recordAuditEvent(ctx.supabase, ctx.userId, 'ai_synthesize_capabilities', 'master_resume'),
      ]);
      return NextResponse.json({ success: true, data: { resume } });
    }

    await assertAiProcessingAllowed(
      ctx.supabase,
      ctx.userId,
      Boolean(body.explicitConsentForLockedDoc)
    );

    if (body.action === 'ingest_and_analyze') {
      if (!body.resumeDocument && !body.currentResume) {
        return NextResponse.json(
          { success: false, error: 'VALIDATION_ERROR', message: 'Provide a resume document or active Master Resume.' },
          { status: 400 }
        );
      }

      const [resume, jdExtracted] = await Promise.all([
        body.resumeDocument
          ? aiExtractResumeJson(body.resumeDocument, body.currentResume?.personal)
          : Promise.resolve(body.currentResume!),
        aiExtractJdJson(body.jdDocument, { title: body.jobTitle, company: body.company }),
      ]);

      const jd: JobDescription = {
        title: jdExtracted.structured.title || body.jobTitle || 'Target Role',
        company: jdExtracted.structured.company || body.company || '',
        location: jdExtracted.structured.location || '',
        rawText: jdExtracted.rawSummaryText,
        structured: jdExtracted.structured,
      };

      const analysis = await aiEvaluateJdMatch(resume, jd);

      await Promise.all([
        recordAiUsage(ctx.supabase, ctx.userId, body.action, 'ok', Date.now() - startedAt),
        recordAuditEvent(ctx.supabase, ctx.userId, 'ai_ingest_and_analyze', 'jd_analysis'),
      ]);

      return NextResponse.json({
        success: true,
        data: { resume, jd, analysis },
      });
    }

    if (body.action === 'analyze') {
      const analysis = await aiEvaluateJdMatch(body.resume, body.jd);
      await Promise.all([
        recordAiUsage(ctx.supabase, ctx.userId, body.action, 'ok', Date.now() - startedAt),
        recordAuditEvent(ctx.supabase, ctx.userId, 'ai_analyze_match', 'jd_analysis'),
      ]);
      return NextResponse.json({ success: true, data: { analysis } });
    }

    if (body.action === 'generate_survey') {
      const questions = await aiGenerateSurvey(body.resume, body.jd);
      await recordAiUsage(ctx.supabase, ctx.userId, body.action, 'ok', Date.now() - startedAt);
      return NextResponse.json({ success: true, data: { questions } });
    }

    if (body.action === 'generate_cover_letter') {
      const content = await aiGenerateCoverLetter(
        body.resume,
        body.jd,
        body.surveyQuestions,
        body.tone
      );
      await recordAiUsage(ctx.supabase, ctx.userId, body.action, 'ok', Date.now() - startedAt);
      return NextResponse.json({ success: true, data: { content } });
    }

    if (body.action === 'enhance_summary') {
      const summary = await aiEnhanceSummary(body.resume, body.jd);
      await recordAiUsage(ctx.supabase, ctx.userId, body.action, 'ok', Date.now() - startedAt);
      return NextResponse.json({ success: true, data: { summary } });
    }

    if (body.action === 'auto_optimize_resume') {
      const result = await aiOptimizeTailoredResume(body.resume, body.jd);
      await Promise.all([
        recordAiUsage(ctx.supabase, ctx.userId, body.action, 'ok', Date.now() - startedAt),
        recordAuditEvent(ctx.supabase, ctx.userId, 'ai_tailor_resume', 'tailored_resume'),
      ]);
      return NextResponse.json({ success: true, data: result });
    }

    return NextResponse.json({ success: false, error: 'INVALID_ACTION', message: 'Unsupported action.' }, { status: 400 });
  } catch (err) {
    if (userId && supabaseClient) {
      await recordAiUsage(supabaseClient, userId, actionName, 'error', Date.now() - startedAt).catch(
        () => undefined
      );
    }
    return handleApiError('api:ai', err);
  }
}
