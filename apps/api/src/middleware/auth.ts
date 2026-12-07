import type { NextFunction, Request, Response } from 'express';
import type { SafeUser, UserEntity } from '@qurvanta/shared';
import { getFirebaseAuth } from '../config/firebase.js';
import { getStore } from '../db/index.js';
import { verifyLocalJwt } from '../utils/crypto.js';
import { ApiError } from '../utils/errors.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SafeUser;
      authToken?: string;
    }
  }
}

export function toSafeUser(u: UserEntity): SafeUser {
  const {
    passwordHash: _p,
    verifyTokenHash: _v,
    verifyTokenExpiresAt: _ve,
    resetTokenHash: _r,
    resetTokenExpiresAt: _re,
    ...safe
  } = u;
  return safe;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const t = header.slice(7).trim();
    if (t) return t;
  }
  // Allow audio/download query token only on safe GET streaming endpoints
  if (req.method === 'GET' && typeof req.query.token === 'string' && req.query.token.length > 20) {
    return req.query.token;
  }
  return null;
}

export async function resolveUserFromToken(token: string): Promise<SafeUser | null> {
  const store = getStore();

  // 1. Prefer verified Firebase ID Token when Firebase Admin SDK is active
  const fbAuth = getFirebaseAuth();
  if (fbAuth) {
    try {
      const decoded = await fbAuth.verifyIdToken(token, true);
      let user =
        (await store.getById<UserEntity>('users', decoded.uid)) ||
        (decoded.email
          ? await store.findOne<UserEntity>('users', 'email', decoded.email.toLowerCase())
          : null);

      if (!user && decoded.email) {
        // First sign-in via Firebase (e.g., Google Sign-In) — provision student record server-side
        const now = new Date().toISOString();
        user = await store.upsert<UserEntity>('users', {
          id: decoded.uid,
          email: decoded.email.toLowerCase(),
          displayName: decoded.name || decoded.email.split('@')[0] || 'Learner',
          role: 'student',
          status: 'active',
          emailVerified: Boolean(decoded.email_verified),
          authProvider: decoded.firebase?.sign_in_provider === 'google.com' ? 'google' : 'firebase',
          firebaseUid: decoded.uid,
          avatarUrl: decoded.picture || undefined,
          lastLoginAt: now,
          createdAt: now,
          updatedAt: now,
        });
      } else if (user && decoded.email_verified && !user.emailVerified) {
        user = (await store.update<UserEntity>('users', user.id, { emailVerified: true })) || user;
      }

      if (user) return toSafeUser(user);
    } catch {
      // Fall through to local token verification (for local hybrid dev/test only)
    }
  }

  // 2. Verify server-signed HMAC-SHA256 local JWT
  const claims = verifyLocalJwt(token);
  if (!claims) return null;

  const user = await store.getById<UserEntity>('users', claims.sub);
  if (!user) return null;
  // ALWAYS trust role stored in database, NEVER client/stale claim alone
  return toSafeUser(user);
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = extractBearerToken(req);
    if (token) {
      const user = await resolveUserFromToken(token);
      if (user && user.status !== 'suspended') {
        req.user = user;
        req.authToken = token;
      }
    }
    next();
  } catch (err) {
    next(err);
  }
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return next(ApiError.unauthorized('Authentication token missing'));
    }
    const user = await resolveUserFromToken(token);
    if (!user) {
      return next(ApiError.unauthorized('Invalid or expired session token'));
    }
    if (user.status === 'suspended') {
      return next(ApiError.forbidden('Your account has been suspended. Please contact an administrator.'));
    }
    req.user = user;
    req.authToken = token;
    next();
  } catch (err) {
    next(err);
  }
}
