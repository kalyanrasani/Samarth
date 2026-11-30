import crypto from 'crypto';

export interface EncryptedEnvelope {
  v: 1;
  alg: 'aes-256-gcm';
  keyVersion: number;
  iv: string;
  authTag: string;
  ciphertext: string;
  aadContext: string;
}

const KEY_BYTES = 32;
const IV_BYTES = 12;

export function generateDataKey(): Buffer {
  return crypto.randomBytes(KEY_BYTES);
}

/**
 * Authenticated AES-256-GCM encryption bound to an explicit AAD context
 * (e.g., userId + table/scope) so ciphertext cannot be transplanted across records.
 */
export function encryptWithKey(
  plaintext: string,
  key: Buffer,
  keyVersion: number,
  aadContext: string
): EncryptedEnvelope {
  if (key.length !== KEY_BYTES) {
    throw new Error('Invalid AES-256 key length.');
  }

  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(aadContext, 'utf8'));

  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    v: 1,
    alg: 'aes-256-gcm',
    keyVersion,
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
    aadContext,
  };
}

/**
 * Fails closed on any tag mismatch, wrong AAD context, or malformed envelope.
 */
export function decryptWithKey(
  envelope: EncryptedEnvelope,
  key: Buffer,
  expectedAadContext: string
): string {
  if (key.length !== KEY_BYTES) {
    throw new Error('Invalid AES-256 key length.');
  }
  if (!envelope || envelope.alg !== 'aes-256-gcm' || envelope.v !== 1) {
    throw new Error('Unsupported encryption envelope.');
  }
  if (envelope.aadContext !== expectedAadContext) {
    throw new Error('Authentication context mismatch during decryption.');
  }

  const iv = Buffer.from(envelope.iv, 'base64');
  const authTag = Buffer.from(envelope.authTag, 'base64');
  const ciphertext = Buffer.from(envelope.ciphertext, 'base64');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(expectedAadContext, 'utf8'));
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

export function encryptJson<T>(
  data: T,
  key: Buffer,
  keyVersion: number,
  aadContext: string
): EncryptedEnvelope {
  return encryptWithKey(JSON.stringify(data), key, keyVersion, aadContext);
}

export function decryptJson<T>(
  envelope: EncryptedEnvelope,
  key: Buffer,
  expectedAadContext: string
): T {
  const json = decryptWithKey(envelope, key, expectedAadContext);
  return JSON.parse(json) as T;
}
