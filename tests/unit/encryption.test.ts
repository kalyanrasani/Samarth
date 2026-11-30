import crypto from 'crypto';
import { describe, expect, it } from 'vitest';
import {
  decryptJson,
  decryptWithKey,
  encryptJson,
  encryptWithKey,
  generateDataKey,
} from '@/lib/security/encryption';

describe('Application-level AES-256-GCM envelope encryption', () => {
  it('encrypts and decrypts payloads accurately when key and AAD match', () => {
    const dek = generateDataKey();
    const secretResume = { fullName: 'Alex Rivera', phone: '+1-555-382-9912' };
    const aad = 'samarth:master_resume:user-123';

    const envelope = encryptJson(secretResume, dek, 1, aad);
    expect(envelope.alg).toBe('aes-256-gcm');
    expect(envelope.ciphertext).not.toContain('Alex Rivera');

    const restored = decryptJson<typeof secretResume>(envelope, dek, aad);
    expect(restored).toEqual(secretResume);
  });

  it('rejects decryption when ciphertext or AAD binding is tampered', () => {
    const dek = generateDataKey();
    const env = encryptWithKey('Private career notes', dek, 1, 'user:A');

    // Wrong user AAD simulates cross-tenant replay
    expect(() => decryptWithKey(env, dek, 'user:B')).toThrow();

    // Wrong key fails authentication
    const attackerKey = generateDataKey();
    expect(() => decryptWithKey(env, attackerKey, 'user:A')).toThrow();

    // Tampered ciphertext fails GCM tag verification
    const corrupted = {
      ...env,
      ciphertext: Buffer.from('corrupted-payload').toString('base64'),
    };
    expect(() => decryptWithKey(corrupted, dek, 'user:A')).toThrow();
  });

  it('wraps and unwraps DEK using distinct KEK versions smoothly', () => {
    const kekV1 = crypto.randomBytes(32);
    const kekV2 = crypto.randomBytes(32);
    const dek = generateDataKey();

    const wrappedWithV1 = encryptWithKey(dek.toString('base64'), kekV1, 1, 'kek:wrap:v1');
    const unwrapped = Buffer.from(decryptWithKey(wrappedWithV1, kekV1, 'kek:wrap:v1'), 'base64');
    expect(unwrapped.equals(dek)).toBe(true);

    // Re-wrap DEK with rotated KEK v2 cleanly
    const wrappedWithV2 = encryptWithKey(unwrapped.toString('base64'), kekV2, 2, 'kek:wrap:v2');
    const unwrappedV2 = Buffer.from(decryptWithKey(wrappedWithV2, kekV2, 'kek:wrap:v2'), 'base64');
    expect(unwrappedV2.equals(dek)).toBe(true);
  });
});
