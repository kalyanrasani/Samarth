import 'server-only';
import type { AuthenticatedContext } from '@/lib/security/authorization';
import { decryptJson, encryptJson, type EncryptedEnvelope } from '@/lib/security/encryption';
import { getOrCreateUserDek, getUserDekByVersion } from '@/lib/security/key-management';
import { recordAuditEvent } from '@/lib/security/audit';
import { emptyResume } from '@/lib/parser';
import type {
  MasterResumeRecord,
  ResumeData,
  ResumeLayoutConfig,
  ResumeVersionRecord,
} from '@/types';

export const DEFAULT_LAYOUT_CONFIG: ResumeLayoutConfig = {
  template: 'modern-crisp',
  accent: 'indigo',
  density: 'balanced',
  fontScale: 1,
  showPhoto: false,
  photoShape: 'circle',
  sectionOrder: ['summary', 'experiences', 'skills', 'projects', 'education', 'certifications'],
  hiddenSections: [],
};

function masterResumeAad(userId: string): string {
  return `samarth:master_resume:${userId}`;
}

function resumeVersionAad(userId: string): string {
  return `samarth:resume_version:${userId}`;
}

export async function getMasterResume(ctx: AuthenticatedContext): Promise<MasterResumeRecord | null> {
  const { data, error } = await ctx.supabase
    .from('master_resumes')
    .select('id, user_id, title, encrypted_payload, layout_config, soft_deleted_at, updated_at')
    .eq('user_id', ctx.userId)
    .is('soft_deleted_at', null)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed reading Master Resume: ${error.message}`);
  }
  if (!data) return null;

  const env = data.encrypted_payload as EncryptedEnvelope;
  const dek = await getUserDekByVersion(ctx.supabase, ctx.userId, env.keyVersion);
  const resume = decryptJson<ResumeData>(env, dek, masterResumeAad(ctx.userId));

  // Refresh signed avatar URL if an asset path is stored
  if (resume.personal.photoAssetPath) {
    const { data: signed } = await ctx.supabase.storage
      .from('samarth-avatars')
      .createSignedUrl(resume.personal.photoAssetPath, 3600);
    if (signed?.signedUrl) {
      resume.personal.photoUrl = signed.signedUrl;
    }
  }

  return {
    id: String(data.id),
    userId: ctx.userId,
    title: String(data.title || 'Master Resume'),
    resume,
    layoutConfig: {
      ...DEFAULT_LAYOUT_CONFIG,
      ...((data.layout_config as Partial<ResumeLayoutConfig>) || {}),
    },
    updatedAt: String(data.updated_at),
  };
}

export async function saveMasterResume(
  ctx: AuthenticatedContext,
  resume: ResumeData,
  layoutConfig: ResumeLayoutConfig = DEFAULT_LAYOUT_CONFIG,
  source: ResumeVersionRecord['source'] = 'manual_edit',
  summaryNote = 'Updated Master Resume'
): Promise<MasterResumeRecord> {
  // Never store signed short-lived URLs or giant base64 photos inside DB if photoAssetPath exists
  const cleanResume: ResumeData = {
    ...resume,
    personal: {
      ...resume.personal,
      photoUrl: resume.personal.photoAssetPath ? '' : resume.personal.photoUrl,
    },
  };

  const { dekBuffer, keyVersion } = await getOrCreateUserDek(ctx.supabase, ctx.userId);
  const encryptedPayload = encryptJson<ResumeData>(
    cleanResume,
    dekBuffer,
    keyVersion,
    masterResumeAad(ctx.userId)
  );

  const { data: saved, error } = await ctx.supabase
    .from('master_resumes')
    .upsert(
      {
        user_id: ctx.userId,
        title: 'Master Resume',
        encrypted_payload: encryptedPayload,
        layout_config: layoutConfig,
        soft_deleted_at: null,
      },
      { onConflict: 'user_id' }
    )
    .select('id, updated_at')
    .single();

  if (error || !saved) {
    throw new Error(`Failed saving Master Resume: ${error?.message || 'unknown error'}`);
  }

  const masterId = String(saved.id);

  // Append encrypted snapshot to resume_versions
  const { data: lastVer } = await ctx.supabase
    .from('resume_versions')
    .select('version_number')
    .eq('master_resume_id', masterId)
    .eq('user_id', ctx.userId)
    .order('version_number', { ascending: false })
    .limit(1);

  const nextVer = ((lastVer?.[0]?.version_number as number | undefined) ?? 0) + 1;
  const verPayload = encryptJson<ResumeData>(
    cleanResume,
    dekBuffer,
    keyVersion,
    resumeVersionAad(ctx.userId)
  );

  await ctx.supabase.from('resume_versions').insert({
    master_resume_id: masterId,
    user_id: ctx.userId,
    version_number: nextVer,
    source,
    summary_note: summaryNote.slice(0, 200),
    encrypted_payload: verPayload,
  });

  await recordAuditEvent(ctx.supabase, ctx.userId, 'master_resume_saved', 'master_resume', masterId, {
    source,
    versionNumber: nextVer,
  });

  return {
    id: masterId,
    userId: ctx.userId,
    title: 'Master Resume',
    resume,
    layoutConfig,
    updatedAt: String(saved.updated_at),
  };
}

export async function listResumeVersions(
  ctx: AuthenticatedContext
): Promise<ResumeVersionRecord[]> {
  const { data, error } = await ctx.supabase
    .from('resume_versions')
    .select('id, master_resume_id, version_number, source, summary_note, encrypted_payload, created_at')
    .eq('user_id', ctx.userId)
    .order('version_number', { ascending: false })
    .limit(20);

  if (error) {
    throw new Error(`Failed listing resume versions: ${error.message}`);
  }

  const versions: ResumeVersionRecord[] = [];
  for (const row of data || []) {
    const env = row.encrypted_payload as EncryptedEnvelope;
    const dek = await getUserDekByVersion(ctx.supabase, ctx.userId, env.keyVersion);
    const resume = decryptJson<ResumeData>(env, dek, resumeVersionAad(ctx.userId));
    versions.push({
      id: String(row.id),
      masterResumeId: String(row.master_resume_id),
      versionNumber: Number(row.version_number),
      source: row.source as ResumeVersionRecord['source'],
      summaryNote: String(row.summary_note || ''),
      resume,
      createdAt: String(row.created_at),
    });
  }
  return versions;
}

export async function restoreResumeVersion(
  ctx: AuthenticatedContext,
  versionId: string
): Promise<MasterResumeRecord> {
  const { data, error } = await ctx.supabase
    .from('resume_versions')
    .select('version_number, encrypted_payload')
    .eq('id', versionId)
    .eq('user_id', ctx.userId)
    .single();

  if (error || !data) {
    throw new Error('Requested resume version was not found.');
  }

  const env = data.encrypted_payload as EncryptedEnvelope;
  const dek = await getUserDekByVersion(ctx.supabase, ctx.userId, env.keyVersion);
  const restored = decryptJson<ResumeData>(env, dek, resumeVersionAad(ctx.userId));
  const current = await getMasterResume(ctx);

  return saveMasterResume(
    ctx,
    restored,
    current?.layoutConfig || DEFAULT_LAYOUT_CONFIG,
    'restore',
    `Restored from version v${data.version_number}`
  );
}

export function createStarterResume(): ResumeData {
  return structuredClone(emptyResume);
}
