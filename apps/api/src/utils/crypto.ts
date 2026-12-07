import crypto from 'node:crypto';
import { env } from '../config/env.js';

const SCRYPT_KEYLEN = 64;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };

function deriveAesKey(rawSecret: string): Buffer {
  return crypto.createHash('sha256').update(rawSecret, 'utf8').digest();
}

/**
 * Encrypts sensitive configuration values (SMTP passwords, Resend API keys, gateway keys)
 * using authenticated AES-256-GCM. Stored format: `enc:v1:<iv_b64>:<tag_b64>:<cipher_b64>`
 */
export function encryptSecret(plaintext: string, keyOverride?: string): string {
  if (!plaintext) return '';
  if (plaintext.startsWith('enc:v1:')) return plaintext;
  const key = deriveAesKey(keyOverride || env.settingsEncryptionKey);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSecret(ciphertext: string, keyOverride?: string): string {
  if (!ciphertext) return '';
  if (!ciphertext.startsWith('enc:v1:')) return ciphertext;
  const parts = ciphertext.split(':');
  if (parts.length !== 5) {
    throw new Error('Malformed encrypted secret payload');
  }
  const key = deriveAesKey(keyOverride || env.settingsEncryptionKey);
  const iv = Buffer.from(parts[2]!, 'base64');
  const tag = Buffer.from(parts[3]!, 'base64');
  const data = Buffer.from(parts[4]!, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

export function maskSecret(value: string | undefined): string {
  if (!value) return '';
  const plain = value.startsWith('enc:v1:')
    ? (() => {
        try {
          return decryptSecret(value);
        } catch {
          return '••••••••';
        }
      })()
    : value;
  if (plain.length <= 4) return '••••';
  return `${'•'.repeat(Math.min(12, plain.length - 4))}${plain.slice(-4)}`;
}

/**
 * Hashes a user password with per-user random salt using Node's built-in scrypt.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `scrypt:${salt}:${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexKey] = parts;
  if (!salt || !hexKey) return false;
  const expected = Buffer.from(hexKey, 'hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, expected.length, SCRYPT_PARAMS, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return expected.length === derived.length && crypto.timingSafeEqual(expected, derived);
}

export function sha256Hex(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function generateSecureToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export interface LocalTokenClaims {
  sub: string;
  email: string;
  role: string;
  iat: number;
  exp: number;
  jti: string;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

/**
 * Compact HMAC-SHA256 signed JWT for local session mode when Firebase Auth is not configured.
 */
export function signLocalJwt(
  payload: { sub: string; email: string; role: string },
  ttlSeconds = 60 * 60 * 24 * 7,
  secretOverride?: string,
): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const claims: LocalTokenClaims = {
    sub: payload.sub,
    email: payload.email,
    role: payload.role,
    iat: now,
    exp: now + ttlSeconds,
    jti: crypto.randomUUID(),
  };
  const body = base64UrlEncode(JSON.stringify(claims));
  const data = `${header}.${body}`;
  const sig = crypto
    .createHmac('sha256', secretOverride || env.localJwtSecret)
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

export function verifyLocalJwt(token: string, secretOverride?: string): LocalTokenClaims | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  if (!header || !body || !sig) return null;
  const data = `${header}.${body}`;
  const expectedSig = crypto
    .createHmac('sha256', secretOverride || env.localJwtSecret)
    .update(data)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const claims = JSON.parse(base64UrlDecode(body)) as LocalTokenClaims;
    const now = Math.floor(Date.now() / 1000);
    if (!claims.sub || !claims.exp || claims.exp < now) return null;
    return claims;
  } catch {
    return null;
  }
}

export function sanitizeStorageKey(input: string): string {
  return input
    .replace(/\\/g, '/')
    .replace(/\.\.+/g, '')
    .replace(/^\/+/, '')
    .replace(/[^a-zA-Z0-9._\-/]/g, '_');
}
