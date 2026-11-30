import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

interface KeyVaultCache {
  mtimeMs: number;
  apiKey: string;
  storageMode: 'encrypted' | 'env' | 'missing';
}

const globalForVault = globalThis as unknown as {
  __jobmatchVaultCache?: KeyVaultCache;
};

function parseEnvFile(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let val = line.slice(eqIndex + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

/** Decrypt a Windows DPAPI Base64 blob in memory without exposing ciphertext/plaintext on argv */
async function decryptWindowsDpapi(base64Blob: string): Promise<string> {
  if (process.platform !== 'win32') {
    throw new Error('Encrypted key format (GEMINI_API_KEY_ENC) is only supported on Windows DPAPI.');
  }

  const psScript = [
    'Add-Type -AssemblyName System.Security',
    '$b = [Convert]::FromBase64String($env:JOBMATCH_ENC_KEY)',
    '$dec = [System.Security.Cryptography.ProtectedData]::Unprotect($b, $null, "CurrentUser")',
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    '[Console]::Write([System.Text.Encoding]::UTF8.GetString($dec))',
  ].join('; ');

  const { stdout } = await execFileAsync(
    'powershell',
    ['-NoProfile', '-NonInteractive', '-Command', psScript],
    {
      env: { ...process.env, JOBMATCH_ENC_KEY: base64Blob },
      timeout: 5000,
    }
  );

  return stdout.trim();
}

/**
 * Resolves the server-side Gemini API key from `.env.local` (live-checked by mtime)
 * or `process.env`. Never exposes the key or model name to client responses.
 */
async function resolveVault(): Promise<KeyVaultCache> {
  const envPath = path.join(/*turbopackIgnore: true*/ process.cwd(), '.env.local');
  let mtimeMs = 0;
  let diskVars: Record<string, string> = {};

  try {
    if (fs.existsSync(/*turbopackIgnore: true*/ envPath)) {
      const stat = fs.statSync(/*turbopackIgnore: true*/ envPath);
      mtimeMs = stat.mtimeMs;
      if (globalForVault.__jobmatchVaultCache && globalForVault.__jobmatchVaultCache.mtimeMs === mtimeMs) {
        return globalForVault.__jobmatchVaultCache;
      }
      const raw = fs.readFileSync(/*turbopackIgnore: true*/ envPath, 'utf-8');
      diskVars = parseEnvFile(raw);
    }
  } catch {
    // Fall back cleanly to process.env
  }

  const encVal = (diskVars.GEMINI_API_KEY_ENC ?? process.env.GEMINI_API_KEY_ENC ?? '').trim();
  const plainVal = (diskVars.GEMINI_API_KEY ?? process.env.GEMINI_API_KEY ?? '').trim();

  if (encVal) {
    try {
      const decrypted = await decryptWindowsDpapi(encVal);
      if (decrypted) {
        const entry: KeyVaultCache = { mtimeMs, apiKey: decrypted, storageMode: 'encrypted' };
        globalForVault.__jobmatchVaultCache = entry;
        return entry;
      }
    } catch (err) {
      console.error('Failed to decrypt GEMINI_API_KEY_ENC from .env.local:', err);
    }
  }

  if (plainVal) {
    const entry: KeyVaultCache = { mtimeMs, apiKey: plainVal, storageMode: 'env' };
    globalForVault.__jobmatchVaultCache = entry;
    return entry;
  }

  const missing: KeyVaultCache = { mtimeMs, apiKey: '', storageMode: 'missing' };
  globalForVault.__jobmatchVaultCache = missing;
  return missing;
}

export async function getVaultStatus(): Promise<{
  configured: boolean;
  storageMode: 'encrypted' | 'env' | 'missing';
}> {
  const vault = await resolveVault();
  return {
    configured: Boolean(vault.apiKey),
    storageMode: vault.storageMode,
  };
}

export async function getServerGeminiKey(): Promise<string> {
  const vault = await resolveVault();
  return vault.apiKey;
}

export function getServerGeminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || 'gemini-3.8-flash';
}
