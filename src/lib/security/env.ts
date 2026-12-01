import 'server-only';
import {
  getServerGeminiKey,
  getServerGeminiModel,
  resolveLocalEncryptedKekEntriesSync,
} from '@/lib/key-vault';

export interface SupabasePublicEnv {
  url: string;
  anonKey: string;
  configured: boolean;
}

export function getSupabasePublicEnv(): SupabasePublicEnv {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  return {
    url,
    anonKey,
    configured: Boolean(url && anonKey && /^https?:\/\//i.test(url)),
  };
}

export interface KekDescriptor {
  kekId: string;
  keyBuffer: Buffer;
}

function decodeKekMaterial(raw: string): Buffer {
  const trimmed = raw.trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  const b64 = Buffer.from(trimmed, 'base64');
  if (b64.length === 32) {
    return b64;
  }
  throw new Error('SAMARTH_MASTER_KEK must be a 32-byte base64 or 64-char hex string.');
}

/**
 * Loads server-side Key Encryption Key keyring cleanly from environment secrets
 * (e.g., Vercel Secret Environment Variables, separated cleanly from Supabase DB).
 * Supports versioned KEKs (SAMARTH_MASTER_KEK_V1, V2, etc.) with ROLECRAFT_MASTER_KEK fallback.
 */
export function getKekKeyring(): Map<string, Buffer> {
  const map = new Map<string, Buffer>();
  const v1 = (process.env.SAMARTH_MASTER_KEK_V1 || process.env.ROLECRAFT_MASTER_KEK_V1)?.trim();
  if (v1) {
    map.set('kek-v1', decodeKekMaterial(v1));
  }
  const v2 = (process.env.SAMARTH_MASTER_KEK_V2 || process.env.ROLECRAFT_MASTER_KEK_V2)?.trim();
  if (v2) {
    map.set('kek-v2', decodeKekMaterial(v2));
  }
  const generic = (process.env.SAMARTH_MASTER_KEK || process.env.ROLECRAFT_MASTER_KEK)?.trim();
  if (generic && !map.has('kek-v1')) {
    map.set('kek-v1', decodeKekMaterial(generic));
  }

  // On local Windows dev, resolve Windows DPAPI encrypted KEK entries (SAMARTH_MASTER_KEK_V1_ENC)
  if (process.platform === 'win32' && !process.env.VERCEL) {
    const localEnc = resolveLocalEncryptedKekEntriesSync();
    for (const [id, plainMaterial] of localEnc.entries()) {
      if (!map.has(id)) {
        map.set(id, decodeKekMaterial(plainMaterial));
      }
    }
  }

  return map;
}

export function getActiveKekDescriptor(): KekDescriptor {
  const keyring = getKekKeyring();
  const preferredId =
    (process.env.SAMARTH_MASTER_KEK_ID || process.env.ROLECRAFT_MASTER_KEK_ID)?.trim() || 'kek-v1';
  const preferredBuf = keyring.get(preferredId);
  if (preferredBuf) {
    return { kekId: preferredId, keyBuffer: preferredBuf };
  }
  const firstEntry = keyring.entries().next();
  if (!firstEntry.done) {
    return { kekId: firstEntry.value[0], keyBuffer: firstEntry.value[1] };
  }
  throw new Error(
    'Missing application encryption KEK (SAMARTH_MASTER_KEK_V1). Generate a 32-byte key in your environment secrets.'
  );
}

export function getKekById(kekId: string): Buffer {
  const keyring = getKekKeyring();
  const buf = keyring.get(kekId);
  if (!buf) {
    throw new Error(`Unknown or retired KEK identifier "${kekId}".`);
  }
  return buf;
}

export async function resolveAiKey(): Promise<{ apiKey: string; model: string }> {
  const direct = (process.env.GEMINI_API_KEY || '').trim();
  if (direct) {
    return { apiKey: direct, model: getServerGeminiModel() };
  }
  // On local Windows dev, allow optional DPAPI key-vault resolution safely skipped on Linux/Vercel
  if (process.platform === 'win32' && !process.env.VERCEL) {
    const localVaultKey = await getServerGeminiKey();
    if (localVaultKey) {
      return { apiKey: localVaultKey, model: getServerGeminiModel() };
    }
  }
  return { apiKey: '', model: getServerGeminiModel() };
}

export async function getSystemHealthSummary(): Promise<{
  supabaseConfigured: boolean;
  encryptionConfigured: boolean;
  aiConfigured: boolean;
}> {
  const sb = getSupabasePublicEnv();
  const kekCount = (() => {
    try {
      return getKekKeyring().size;
    } catch {
      return 0;
    }
  })();
  const { apiKey } = await resolveAiKey();

  return {
    supabaseConfigured: sb.configured,
    encryptionConfigured: kekCount > 0,
    aiConfigured: Boolean(apiKey),
  };
}
