import 'server-only';
import type { AuthenticatedContext } from '@/lib/security/authorization';
import { decryptJson, encryptJson, type EncryptedEnvelope } from '@/lib/security/encryption';
import { getOrCreateUserDek, getUserDekByVersion } from '@/lib/security/key-management';
import { recordAuditEvent } from '@/lib/security/audit';
import { DEFAULT_LAYOUT_CONFIG } from '@/server/dal/resume.dal';
import type {
  AnalysisResult,
  ApplicationRound,
  ApplicationStatus,
  CoverLetterData,
  JobApplicationRecord,
  ResumeData,
  ResumeLayoutConfig,
  RoundStatus,
  StructuredJobDescription,
  SurveyQuestion,
} from '@/types';

interface EncryptedApplicationBody {
  jdRawText: string;
  jdStructured: StructuredJobDescription;
  tailoredResume: ResumeData;
  matchAnalysis: AnalysisResult;
  coverLetter: CoverLetterData;
  surveyQuestions: SurveyQuestion[];
  notes: string;
}

function appAad(userId: string): string {
  return `samarth:job_application:${userId}`;
}

function roundNotesAad(userId: string): string {
  return `samarth:application_round:${userId}`;
}

export interface CreateApplicationInput {
  company: string;
  jobTitle: string;
  location: string;
  jobUrl: string;
  jdRawText: string;
  jdStructured: StructuredJobDescription;
  tailoredResume: ResumeData;
  templateConfig: ResumeLayoutConfig;
  matchAnalysis: AnalysisResult;
  coverLetter: CoverLetterData;
  surveyQuestions: SurveyQuestion[];
  status: ApplicationStatus;
  appliedAt?: string | null;
  notes: string;
}

async function decryptRoundNotes(
  ctx: AuthenticatedContext,
  rawEnvelope: unknown
): Promise<string> {
  if (!rawEnvelope) return '';
  const env = rawEnvelope as EncryptedEnvelope;
  const dek = await getUserDekByVersion(ctx.supabase, ctx.userId, env.keyVersion);
  const parsed = decryptJson<{ notes: string }>(env, dek, roundNotesAad(ctx.userId));
  return parsed.notes || '';
}

export async function listJobApplications(
  ctx: AuthenticatedContext,
  limit = 50,
  offset = 0
): Promise<JobApplicationRecord[]> {
  const { data: apps, error } = await ctx.supabase
    .from('job_applications')
    .select('*')
    .eq('user_id', ctx.userId)
    .is('soft_deleted_at', null)
    .order('updated_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) {
    throw new Error(`Failed reading applications: ${error.message}`);
  }
  if (!apps || apps.length === 0) return [];

  const appIds = apps.map((a) => String(a.id));
  const { data: roundRows } = await ctx.supabase
    .from('application_rounds')
    .select('*')
    .eq('user_id', ctx.userId)
    .in('application_id', appIds)
    .order('round_number', { ascending: true });

  const roundsByApp = new Map<string, ApplicationRound[]>();
  for (const r of roundRows || []) {
    const appId = String(r.application_id);
    const notes = await decryptRoundNotes(ctx, r.encrypted_notes);
    const round: ApplicationRound = {
      id: String(r.id),
      applicationId: appId,
      roundNumber: Number(r.round_number),
      roundName: String(r.round_name),
      status: r.status as RoundStatus,
      completedAt: (r.completed_at as string | null) || null,
      notes,
    };
    const arr = roundsByApp.get(appId) || [];
    arr.push(round);
    roundsByApp.set(appId, arr);
  }

  const results: JobApplicationRecord[] = [];
  for (const row of apps) {
    const env = row.encrypted_payload as EncryptedEnvelope;
    const dek = await getUserDekByVersion(ctx.supabase, ctx.userId, env.keyVersion);
    const payload = decryptJson<EncryptedApplicationBody>(env, dek, appAad(ctx.userId));

    results.push({
      id: String(row.id),
      userId: ctx.userId,
      company: String(row.company),
      jobTitle: String(row.job_title),
      location: String(row.location || ''),
      jobUrl: String(row.job_url || ''),
      jdRawText: payload.jdRawText,
      jdStructured: payload.jdStructured,
      tailoredResume: payload.tailoredResume,
      templateConfig: {
        ...DEFAULT_LAYOUT_CONFIG,
        ...((row.template_config as Partial<ResumeLayoutConfig>) || {}),
      },
      matchAnalysis: payload.matchAnalysis,
      overallMatchScore: Number(row.overall_match_score || 0),
      coverLetter: payload.coverLetter,
      surveyQuestions: payload.surveyQuestions || [],
      status: row.status as ApplicationStatus,
      appliedAt: (row.applied_at as string | null) || null,
      notes: payload.notes || '',
      rounds: roundsByApp.get(String(row.id)) || [],
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    });
  }

  return results;
}

export async function createJobApplication(
  ctx: AuthenticatedContext,
  input: CreateApplicationInput
): Promise<JobApplicationRecord> {
  const { dekBuffer, keyVersion } = await getOrCreateUserDek(ctx.supabase, ctx.userId);
  const encryptedPayload = encryptJson<EncryptedApplicationBody>(
    {
      jdRawText: input.jdRawText,
      jdStructured: input.jdStructured,
      tailoredResume: input.tailoredResume,
      matchAnalysis: input.matchAnalysis,
      coverLetter: input.coverLetter,
      surveyQuestions: input.surveyQuestions,
      notes: input.notes,
    },
    dekBuffer,
    keyVersion,
    appAad(ctx.userId)
  );

  const score = Math.round(input.matchAnalysis.matchScores.overallMatch || 0);
  const { data, error } = await ctx.supabase
    .from('job_applications')
    .insert({
      user_id: ctx.userId,
      company: input.company,
      job_title: input.jobTitle,
      location: input.location,
      job_url: input.jobUrl,
      overall_match_score: score,
      status: input.status,
      applied_at: input.appliedAt || (input.status === 'applied' ? new Date().toISOString() : null),
      template_config: input.templateConfig,
      encrypted_payload: encryptedPayload,
    })
    .select('id, created_at, updated_at')
    .single();

  if (error || !data) {
    throw new Error(`Failed saving job application: ${error?.message || 'unknown'}`);
  }

  const appId = String(data.id);
  await recordAuditEvent(ctx.supabase, ctx.userId, 'application_created', 'job_application', appId, {
    status: input.status,
  });

  return {
    id: appId,
    userId: ctx.userId,
    company: input.company,
    jobTitle: input.jobTitle,
    location: input.location,
    jobUrl: input.jobUrl,
    jdRawText: input.jdRawText,
    jdStructured: input.jdStructured,
    tailoredResume: input.tailoredResume,
    templateConfig: input.templateConfig,
    matchAnalysis: input.matchAnalysis,
    overallMatchScore: score,
    coverLetter: input.coverLetter,
    surveyQuestions: input.surveyQuestions,
    status: input.status,
    appliedAt: input.appliedAt || null,
    notes: input.notes,
    rounds: [],
    createdAt: String(data.created_at),
    updatedAt: String(data.updated_at),
  };
}

export async function updateJobApplication(
  ctx: AuthenticatedContext,
  id: string,
  patch: Partial<CreateApplicationInput>
): Promise<JobApplicationRecord> {
  const { data: existingRow, error: readErr } = await ctx.supabase
    .from('job_applications')
    .select('*')
    .eq('id', id)
    .eq('user_id', ctx.userId)
    .is('soft_deleted_at', null)
    .single();

  if (readErr || !existingRow) {
    throw new Error('Job application not found or access denied.');
  }

  const existingEnv = existingRow.encrypted_payload as EncryptedEnvelope;
  const oldDek = await getUserDekByVersion(ctx.supabase, ctx.userId, existingEnv.keyVersion);
  const oldBody = decryptJson<EncryptedApplicationBody>(existingEnv, oldDek, appAad(ctx.userId));

  const nextBody: EncryptedApplicationBody = {
    jdRawText: patch.jdRawText ?? oldBody.jdRawText,
    jdStructured: patch.jdStructured ?? oldBody.jdStructured,
    tailoredResume: patch.tailoredResume ?? oldBody.tailoredResume,
    matchAnalysis: patch.matchAnalysis ?? oldBody.matchAnalysis,
    coverLetter: patch.coverLetter ?? oldBody.coverLetter,
    surveyQuestions: patch.surveyQuestions ?? oldBody.surveyQuestions,
    notes: patch.notes ?? oldBody.notes,
  };

  const { dekBuffer, keyVersion } = await getOrCreateUserDek(ctx.supabase, ctx.userId);
  const reEncrypted = encryptJson<EncryptedApplicationBody>(
    nextBody,
    dekBuffer,
    keyVersion,
    appAad(ctx.userId)
  );

  const nextStatus = patch.status ?? (existingRow.status as ApplicationStatus);
  const nextAppliedAt =
    patch.appliedAt !== undefined
      ? patch.appliedAt
      : nextStatus === 'applied' && !existingRow.applied_at
      ? new Date().toISOString()
      : (existingRow.applied_at as string | null);

  const nextScore = Math.round(nextBody.matchAnalysis.matchScores.overallMatch || 0);
  const nextTemplate = patch.templateConfig ?? (existingRow.template_config as ResumeLayoutConfig);

  const { data: updated, error: updErr } = await ctx.supabase
    .from('job_applications')
    .update({
      company: patch.company ?? existingRow.company,
      job_title: patch.jobTitle ?? existingRow.job_title,
      location: patch.location ?? existingRow.location,
      job_url: patch.jobUrl ?? existingRow.job_url,
      overall_match_score: nextScore,
      status: nextStatus,
      applied_at: nextAppliedAt,
      template_config: nextTemplate,
      encrypted_payload: reEncrypted,
    })
    .eq('id', id)
    .eq('user_id', ctx.userId)
    .select('*')
    .single();

  if (updErr || !updated) {
    throw new Error(`Failed updating application: ${updErr?.message || 'unknown'}`);
  }

  await recordAuditEvent(ctx.supabase, ctx.userId, 'application_updated', 'job_application', id, {
    status: nextStatus,
  });

  const all = await listJobApplications(ctx, 50, 0);
  const match = all.find((a) => a.id === id);
  if (!match) throw new Error('Application disappeared after update.');
  return match;
}

export async function softDeleteJobApplication(
  ctx: AuthenticatedContext,
  id: string
): Promise<void> {
  const { error } = await ctx.supabase
    .from('job_applications')
    .update({ soft_deleted_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', ctx.userId);

  if (error) {
    throw new Error(`Failed deleting application: ${error.message}`);
  }
  await recordAuditEvent(ctx.supabase, ctx.userId, 'application_soft_deleted', 'job_application', id);
}

export async function upsertApplicationRound(
  ctx: AuthenticatedContext,
  applicationId: string,
  round: {
    id?: string;
    roundNumber: number;
    roundName: string;
    status: RoundStatus;
    completedAt?: string | null;
    notes: string;
  }
): Promise<ApplicationRound> {
  // Verify ownership of parent application
  const { data: parent, error: parentErr } = await ctx.supabase
    .from('job_applications')
    .select('id')
    .eq('id', applicationId)
    .eq('user_id', ctx.userId)
    .is('soft_deleted_at', null)
    .single();

  if (parentErr || !parent) {
    throw new Error('Parent job application not found or unauthorized.');
  }

  const { dekBuffer, keyVersion } = await getOrCreateUserDek(ctx.supabase, ctx.userId);
  const encNotes = encryptJson<{ notes: string }>(
    { notes: round.notes },
    dekBuffer,
    keyVersion,
    roundNotesAad(ctx.userId)
  );

  const completedAt =
    round.completedAt !== undefined
      ? round.completedAt
      : round.status === 'completed' || round.status === 'cleared'
      ? new Date().toISOString()
      : null;

  const rowData = {
    application_id: applicationId,
    user_id: ctx.userId,
    round_number: round.roundNumber,
    round_name: round.roundName,
    status: round.status,
    completed_at: completedAt,
    encrypted_notes: encNotes,
  };

  const query = round.id
    ? ctx.supabase
        .from('application_rounds')
        .update(rowData)
        .eq('id', round.id)
        .eq('user_id', ctx.userId)
        .select('*')
        .single()
    : ctx.supabase.from('application_rounds').insert(rowData).select('*').single();

  const { data, error } = await query;
  if (error || !data) {
    throw new Error(`Failed saving round: ${error?.message || 'unknown'}`);
  }

  await recordAuditEvent(ctx.supabase, ctx.userId, 'round_saved', 'application_round', String(data.id), {
    status: round.status,
  });

  return {
    id: String(data.id),
    applicationId,
    roundNumber: Number(data.round_number),
    roundName: String(data.round_name),
    status: data.status as RoundStatus,
    completedAt: (data.completed_at as string | null) || null,
    notes: round.notes,
  };
}

export async function deleteApplicationRound(
  ctx: AuthenticatedContext,
  roundId: string
): Promise<void> {
  const { error } = await ctx.supabase
    .from('application_rounds')
    .delete()
    .eq('id', roundId)
    .eq('user_id', ctx.userId);

  if (error) {
    throw new Error(`Failed deleting round: ${error.message}`);
  }
}
