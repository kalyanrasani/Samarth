import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  EncryptedEnvelope,
  decryptWithKey,
  encryptWithKey,
  generateDataKey,
} from '@/lib/security/encryption';
import { getActiveKekDescriptor, getKekById } from '@/lib/security/env';

export interface ActiveDek {
  keyVersion: number;
  kekId: string;
  dekBuffer: Buffer;
}

interface EdkRow {
  key_version: number;
  kek_id: string;
  wrapped_dek: EncryptedEnvelope;
  is_active: boolean;
}

/**
 * Pluggable KMS wrapper abstraction.
 * By default wraps/unwraps user DEKs using isolated server KEK secrets (Vercel Secret Env Vars),
 * and can swap directly to AWS KMS / GCP Cloud KMS without modifying caller code.
 */
export interface KmsProvider {
  wrapDek(plainDek: Buffer, userId: string, keyVersion: number): Promise<{ kekId: string; wrapped: EncryptedEnvelope }>;
  unwrapDek(wrapped: EncryptedEnvelope, kekId: string, userId: string, keyVersion: number): Promise<Buffer>;
}

function dekWrapAad(userId: string, keyVersion: number): string {
  return `samarth:dek:${userId}:v${keyVersion}`;
}

export const defaultEnvKmsProvider: KmsProvider = {
  async wrapDek(plainDek, userId, keyVersion) {
    const { kekId, keyBuffer } = getActiveKekDescriptor();
    const wrapped = encryptWithKey(
      plainDek.toString('base64'),
      keyBuffer,
      keyVersion,
      dekWrapAad(userId, keyVersion)
    );
    return { kekId, wrapped };
  },
  async unwrapDek(wrapped, kekId, userId, keyVersion) {
    const kekBuffer = getKekById(kekId);
    const dekB64 = decryptWithKey(wrapped, kekBuffer, dekWrapAad(userId, keyVersion));
    const dek = Buffer.from(dekB64, 'base64');
    if (dek.length !== 32) {
      throw new Error('Corrupted unwrapped DEK length.');
    }
    return dek;
  },
};

export async function getOrCreateUserDek(
  supabase: SupabaseClient,
  userId: string,
  kms: KmsProvider = defaultEnvKmsProvider
): Promise<ActiveDek> {
  const { data: rows, error } = await supabase
    .from('encrypted_data_keys')
    .select('key_version, kek_id, wrapped_dek, is_active')
    .eq('user_id', userId)
    .eq('is_active', true)
    .order('key_version', { ascending: false })
    .limit(1);

  if (error) {
    throw new Error(`Key store read failed: ${error.message}`);
  }

  const active = (rows?.[0] ?? null) as EdkRow | null;
  if (active) {
    const dekBuffer = await kms.unwrapDek(
      active.wrapped_dek,
      active.kek_id,
      userId,
      active.key_version
    );
    return {
      keyVersion: active.key_version,
      kekId: active.kek_id,
      dekBuffer,
    };
  }

  // First-time user: generate fresh 256-bit DEK and store ONLY the wrapped DEK
  const { data: maxRows } = await supabase
    .from('encrypted_data_keys')
    .select('key_version')
    .eq('user_id', userId)
    .order('key_version', { ascending: false })
    .limit(1);

  const nextVersion = ((maxRows?.[0]?.key_version as number | undefined) ?? 0) + 1;
  const freshDek = generateDataKey();
  const { kekId, wrapped } = await kms.wrapDek(freshDek, userId, nextVersion);

  const { error: insertErr } = await supabase.from('encrypted_data_keys').insert({
    user_id: userId,
    key_version: nextVersion,
    kek_id: kekId,
    wrapped_dek: wrapped,
    is_active: true,
  });

  if (insertErr) {
    throw new Error(`Key store creation failed: ${insertErr.message}`);
  }

  return {
    keyVersion: nextVersion,
    kekId,
    dekBuffer: freshDek,
  };
}

export async function getUserDekByVersion(
  supabase: SupabaseClient,
  userId: string,
  keyVersion: number,
  kms: KmsProvider = defaultEnvKmsProvider
): Promise<Buffer> {
  const { data, error } = await supabase
    .from('encrypted_data_keys')
    .select('key_version, kek_id, wrapped_dek')
    .eq('user_id', userId)
    .eq('key_version', keyVersion)
    .single();

  if (error || !data) {
    throw new Error(`Missing encryption key version v${keyVersion} for user.`);
  }

  const row = data as EdkRow;
  return kms.unwrapDek(row.wrapped_dek, row.kek_id, userId, row.key_version);
}

/**
 * Rotates a user's DEK cleanly: creates a new active DEK version wrapped by the current active KEK
 * while keeping historical DEK rows intact until records are re-encrypted or explicitly purged.
 */
export async function rotateUserDek(
  supabase: SupabaseClient,
  userId: string,
  kms: KmsProvider = defaultEnvKmsProvider
): Promise<ActiveDek> {
  const { data: latestRows, error: readErr } = await supabase
    .from('encrypted_data_keys')
    .select('key_version')
    .eq('user_id', userId)
    .order('key_version', { ascending: false })
    .limit(1);

  if (readErr) {
    throw new Error(`Failed reading key versions: ${readErr.message}`);
  }

  const nextVersion = ((latestRows?.[0]?.key_version as number | undefined) ?? 0) + 1;
  const freshDek = generateDataKey();
  const { kekId, wrapped } = await kms.wrapDek(freshDek, userId, nextVersion);

  await supabase
    .from('encrypted_data_keys')
    .update({ is_active: false, rotated_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('is_active', true);

  const { error: insertErr } = await supabase.from('encrypted_data_keys').insert({
    user_id: userId,
    key_version: nextVersion,
    kek_id: kekId,
    wrapped_dek: wrapped,
    is_active: true,
  });

  if (insertErr) {
    throw new Error(`Failed saving rotated DEK: ${insertErr.message}`);
  }

  return {
    keyVersion: nextVersion,
    kekId,
    dekBuffer: freshDek,
  };
}
