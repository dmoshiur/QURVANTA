import { describe, expect, it } from 'vitest';
import {
  decryptSecret,
  encryptSecret,
  hashPassword,
  maskSecret,
  sanitizeStorageKey,
  signLocalJwt,
  verifyLocalJwt,
  verifyPassword,
} from '../utils/crypto.js';

describe('crypto & security utilities', () => {
  it('encrypts and decrypts secrets using AES-256-GCM without storing plaintext', () => {
    const secret = 're_live_super_secret_key_987654321';
    const key = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    const enc = encryptSecret(secret, key);
    expect(enc.startsWith('enc:v1:')).toBe(true);
    expect(enc).not.toContain(secret);
    expect(decryptSecret(enc, key)).toBe(secret);
    expect(maskSecret(secret)).toMatch(/•+4321$/);
  });

  it('rejects tampered AES-256-GCM ciphertext', () => {
    const key = 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
    const enc = encryptSecret('smtp-password', key);
    const parts = enc.split(':');
    parts[4] = Buffer.from('tampered!').toString('base64');
    expect(() => decryptSecret(parts.join(':'), key)).toThrow();
  });

  it('hashes and verifies passwords with scrypt + unique random salt', async () => {
    const h1 = await hashPassword('StrongPass123!');
    const h2 = await hashPassword('StrongPass123!');
    expect(h1).not.toBe(h2);
    expect(await verifyPassword('StrongPass123!', h1)).toBe(true);
    expect(await verifyPassword('WrongPass123!', h1)).toBe(false);
  });

  it('signs, verifies, and rejects tampered or expired local JWT tokens', () => {
    const secret = 'test-jwt-secret-000000000000000000000000000000';
    const token = signLocalJwt({ sub: 'u1', email: 'a@b.com', role: 'student' }, 3600, secret);
    const claims = verifyLocalJwt(token, secret);
    expect(claims?.sub).toBe('u1');
    expect(verifyLocalJwt(`${token}x`, secret)).toBeNull();
    const expired = signLocalJwt({ sub: 'u1', email: 'a@b.com', role: 'student' }, -10, secret);
    expect(verifyLocalJwt(expired, secret)).toBeNull();
  });

  it('sanitizes storage keys against path traversal', () => {
    expect(sanitizeStorageKey('../../etc/passwd')).not.toContain('..');
    expect(sanitizeStorageKey('/audio\\lesson/test 1.mp3')).toBe('audio/lesson/test_1.mp3');
  });
});
