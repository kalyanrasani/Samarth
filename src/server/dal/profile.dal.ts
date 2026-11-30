import 'server-only';
import type { AuthenticatedContext } from '@/lib/security/authorization';
import { decryptJson, encryptJson, type EncryptedEnvelope } from '@/lib/security/encryption';
import { getOrCreateUserDek, getUserDekByVersion, rotateUserDek } from '@/lib/security/key-management';
import { recordAuditEvent } from '@/lib/security/audit';
import type { AuditLogRecord, UserPrivacySettings, UserProfileRecord } from '@/types';

interface ProfileEncryptedBody {
  fullName: string;
  headline: string;
  email: string;
  phone: string;
  location: string;
}

function profileAad(userId: string): string {
  return `samarth:profile:${userId}`;
}

export const DEFAULT_PRIVACY_SETTINGS: UserPrivacySettings = {
  theme: 'dark',
  privacyMode: 'standard_encrypted',
  allowAiProcessing: true,
  allowTemporaryDocProcessing: true,
  deleteUploadsAfterParse: false,
  consentVersion: 'v1',
  consentedAt: null,
};

export async function getUserProfile(ctx: AuthenticatedContext): Promise<{
  profile: UserProfileRecord;
  settings: UserPrivacySettings;
  auditLogs: AuditLogRecord[];
}> {
  const [{ data: profileRow }, { data: settingsRow }, { data: auditRows }] = await Promise.all([
    ctx.supabase.from('profiles').select('id, encrypted_payload, avatar_asset_path, updated_at').eq('id', ctx.userId).maybeSingle(),
    ctx.supabase.from('user_settings').select('*').eq('user_id', ctx.userId).maybeSingle(),
    ctx.supabase
      .from('audit_logs')
      .select('id, action, resource_type, resource_id, metadata, created_at')
      .eq('user_id', ctx.userId)
      .order('created_at', { ascending: false })
      .limit(25),
  ]);

  let decrypted: ProfileEncryptedBody = {
    fullName: '',
    headline: '',
    email: ctx.user.email || '',
    phone: '',
    location: '',
  };

  if (profileRow?.encrypted_payload) {
    const env = profileRow.encrypted_payload as EncryptedEnvelope;
    const dek = await getUserDekByVersion(ctx.supabase, ctx.userId, env.keyVersion);
    decrypted = decryptJson<ProfileEncryptedBody>(env, dek, profileAad(ctx.userId));
  }

  let avatarSignedUrl = '';
  if (profileRow?.avatar_asset_path) {
    const { data: signed } = await ctx.supabase.storage
      .from('samarth-avatars')
      .createSignedUrl(profileRow.avatar_asset_path as string, 3600);
    avatarSignedUrl = signed?.signedUrl || '';
  }

  const profile: UserProfileRecord = {
    id: ctx.userId,
    fullName: decrypted.fullName,
    headline: decrypted.headline,
    email: decrypted.email || ctx.user.email || '',
    phone: decrypted.phone,
    location: decrypted.location,
    avatarAssetPath: (profileRow?.avatar_asset_path as string | null) || undefined,
    avatarSignedUrl: avatarSignedUrl || undefined,
    updatedAt: (profileRow?.updated_at as string | undefined) || new Date().toISOString(),
  };

  const settings: UserPrivacySettings = settingsRow
    ? {
      theme: settingsRow.theme === 'light' ? 'light' : 'dark',
      privacyMode:
        settingsRow.privacy_mode === 'private_client_locked'
          ? 'private_client_locked'
          : 'standard_encrypted',
      allowAiProcessing: Boolean(settingsRow.allow_ai_processing),
      allowTemporaryDocProcessing: Boolean(settingsRow.allow_temporary_doc_processing),
      deleteUploadsAfterParse: Boolean(settingsRow.delete_uploads_after_parse),
      consentVersion: String(settingsRow.consent_version || 'v1'),
      consentedAt: (settingsRow.consented_at as string | null) || null,
    }
    : DEFAULT_PRIVACY_SETTINGS;

  const auditLogs: AuditLogRecord[] = (auditRows || []).map((row) => ({
    id: String(row.id),
    action: String(row.action),
    resourceType: String(row.resource_type),
    resourceId: row.resource_id ? String(row.resource_id) : undefined,
    metadata: (row.metadata as Record<string, string | number | boolean>) || {},
    createdAt: String(row.created_at),
  }));

  return { profile, settings, auditLogs };
}

export async function upsertUserProfile(
  ctx: AuthenticatedContext,
  input: ProfileEncryptedBody & { avatarAssetPath?: string }
): Promise<UserProfileRecord> {
  const { dekBuffer, keyVersion } = await getOrCreateUserDek(ctx.supabase, ctx.userId);
  const encryptedPayload = encryptJson<ProfileEncryptedBody>(
    {
      fullName: input.fullName,
      headline: input.headline,
      email: input.email,
      phone: input.phone,
      location: input.location,
    },
    dekBuffer,
    keyVersion,
    profileAad(ctx.userId)
  );

  const upsertData: Record<string, unknown> = {
    id: ctx.userId,
    encrypted_payload: encryptedPayload,
  };
  if (input.avatarAssetPath !== undefined) {
    upsertData.avatar_asset_path = input.avatarAssetPath || null;
  }

  const { data, error } = await ctx.supabase
    .from('profiles')
    .upsert(upsertData, { onConflict: 'id' })
    .select('updated_at, avatar_asset_path')
    .single();

  if (error) {
    throw new Error(`Failed saving encrypted profile: ${error.message}`);
  }

  await recordAuditEvent(ctx.supabase, ctx.userId, 'profile_updated', 'profile', ctx.userId);

  return {
    id: ctx.userId,
    fullName: input.fullName,
    headline: input.headline,
    email: input.email,
    phone: input.phone,
    location: input.location,
    avatarAssetPath: (data?.avatar_asset_path as string | undefined) || undefined,
    updatedAt: String(data?.updated_at || new Date().toISOString()),
  };
}

export async function updatePrivacySettings(
  ctx: AuthenticatedContext,
  updates: Partial<UserPrivacySettings>
): Promise<UserPrivacySettings> {
  const existing = (await getUserProfile(ctx)).settings;
  const merged: UserPrivacySettings = {
    ...existing,
    ...updates,
    consentedAt:
      updates.allowAiProcessing !== undefined
        ? new Date().toISOString()
        : existing.consentedAt,
  };

  const { error } = await ctx.supabase.from('user_settings').upsert(
    {
      user_id: ctx.userId,
      theme: merged.theme,
      privacy_mode: merged.privacyMode,
      allow_ai_processing: merged.allowAiProcessing,
      allow_temporary_doc_processing: merged.allowTemporaryDocProcessing,
      delete_uploads_after_parse: merged.deleteUploadsAfterParse,
      consent_version: merged.consentVersion,
      consented_at: merged.consentedAt,
    },
    { onConflict: 'user_id' }
  );

  if (error) {
    throw new Error(`Failed updating privacy settings: ${error.message}`);
  }

  if (updates.allowAiProcessing !== undefined || updates.privacyMode !== undefined) {
    await ctx.supabase.from('consent_records').insert({
      user_id: ctx.userId,
      consent_type: 'ai_processing',
      consent_version: merged.consentVersion,
      granted: merged.allowAiProcessing,
    });
  }

  await recordAuditEvent(ctx.supabase, ctx.userId, 'privacy_settings_updated', 'user_settings', ctx.userId, {
    privacyMode: merged.privacyMode,
    allowAi: merged.allowAiProcessing,
  });

  return merged;
}

export async function rotateUserEncryptionKey(ctx: AuthenticatedContext): Promise<{ newVersion: number }> {
  const rotated = await rotateUserDek(ctx.supabase, ctx.userId);
  await recordAuditEvent(ctx.supabase, ctx.userId, 'dek_rotated', 'encrypted_data_keys', undefined, {
    keyVersion: rotated.keyVersion,
  });
  return { newVersion: rotated.keyVersion };
}

export async function purgeUserAccountData(ctx: AuthenticatedContext): Promise<void> {
  await recordAuditEvent(ctx.supabase, ctx.userId, 'account_deletion_requested', 'account', ctx.userId);

  // Clean user files in both private buckets first
  for (const bucket of ['samarth-avatars', 'samarth-documents']) {
    const { data: listed } = await ctx.supabase.storage.from(bucket).list(ctx.userId);
    if (listed && listed.length > 0) {
      const paths = listed.map((item) => `${ctx.userId}/${item.name}`);
      await ctx.supabase.storage.from(bucket).remove(paths);
    }
  }

  const { error } = await ctx.supabase.rpc('purge_current_user_account');
  if (error) {
    throw new Error(`Account deletion failed: ${error.message}`);
  }
}
