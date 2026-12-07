import crypto from 'node:crypto';
import { Router } from 'express';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  updateProfileSchema,
  verifyEmailSchema,
  type UserEntity,
  type UserProfileEntity,
} from '@qurvanta/shared';
import { z } from 'zod';
import { env } from '../config/env.js';
import { getFirebaseAuth, getFirebaseStatus } from '../config/firebase.js';
import { getStore } from '../db/index.js';
import { recordAuditLog } from '../middleware/audit.js';
import { requireAuth, toSafeUser } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { getResolvedEmailConfig, sendTemplatedEmail } from '../services/email/emailService.js';
import { ensureUserProfile } from '../services/progressService.js';
import {
  generateSecureToken,
  hashPassword,
  sha256Hex,
  signLocalJwt,
  verifyPassword,
} from '../utils/crypto.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

export const authRouter = Router();

/** Public runtime auth capabilities so the web/Android app adapts seamlessly */
authRouter.get(
  '/config',
  asyncHandler(async (_req, res) => {
    const store = getStore();
    const fb = getFirebaseStatus();
    const emailCfg = await getResolvedEmailConfig();
    const superAdminCount = await store.count('users', [
      { field: 'role', op: '==', value: 'super_admin' },
    ]);
    res.json({
      authMode: fb.initialized ? 'firebase' : 'local',
      firebaseReady: fb.initialized,
      googleSignInSupported: fb.initialized,
      emailVerificationRequired: emailCfg.verificationRequired,
      emailProvider: emailCfg.provider,
      setupFirstAdminAvailable: superAdminCount === 0,
    });
  }),
);

/**
 * One-time secure first Super Admin setup endpoint.
 * Permanently locks (HTTP 403) once any super_admin account exists — zero hardcoded credentials!
 */
const setupAdminSchema = z.object({
  email: z.string().trim().email().max(180),
  password: z.string().min(8).max(128),
  displayName: z.string().trim().min(2).max(80),
});

authRouter.post(
  '/setup-first-admin',
  validateBody(setupAdminSchema),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const existingSuperAdmins = await store.count('users', [
      { field: 'role', op: '==', value: 'super_admin' },
    ]);
    if (existingSuperAdmins > 0) {
      throw ApiError.forbidden('Initial Super Admin setup has already been completed.');
    }

    const email = req.body.email.toLowerCase();
    const dup = await store.findOne<UserEntity>('users', 'email', email);
    if (dup) {
      throw ApiError.conflict('An account with this email already exists.');
    }

    const now = new Date().toISOString();
    const id = `usr-${crypto.randomUUID()}`;
    const user: UserEntity = {
      id,
      email,
      displayName: req.body.displayName,
      role: 'super_admin',
      status: 'active',
      emailVerified: true,
      authProvider: 'local',
      passwordHash: await hashPassword(req.body.password),
      lastLoginAt: now,
      createdAt: now,
      updatedAt: now,
    };

    const fbAuth = getFirebaseAuth();
    if (fbAuth) {
      try {
        const fbUser = await fbAuth.createUser({
          email,
          password: req.body.password,
          displayName: req.body.displayName,
          emailVerified: true,
        });
        await fbAuth.setCustomUserClaims(fbUser.uid, { role: 'super_admin' });
        user.id = fbUser.uid;
        user.firebaseUid = fbUser.uid;
        user.authProvider = 'firebase';
      } catch {
        // Keep local creation if Firebase account already existed externally
      }
    }

    await store.upsert('users', user);
    const profile = await ensureUserProfile(user.id, 'en');
    const token = signLocalJwt({ sub: user.id, email: user.email, role: user.role });

    await recordAuditLog({
      req,
      actorId: user.id,
      actorEmail: user.email,
      actorRole: 'super_admin',
      action: 'auth.setup_first_admin',
      entityType: 'user',
      entityId: user.id,
      summary: `Initial Super Admin account created (${user.email})`,
    });

    res.status(201).json({ token, user: toSafeUser(user), profile });
  }),
);

/** Email + password registration (strictly student or parent — never allows self-promoting to admin/teacher) */
authRouter.post(
  '/register',
  validateBody(registerSchema),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const email = req.body.email.toLowerCase();
    const existing = await store.findOne<UserEntity>('users', 'email', email);
    if (existing) {
      throw ApiError.conflict('An account with this email address already exists.');
    }

    const emailCfg = await getResolvedEmailConfig();
    const verifyToken = generateSecureToken(24);
    const verifyTokenHash = sha256Hex(verifyToken);
    const verifyExpires = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const now = new Date().toISOString();
    const id = `usr-${crypto.randomUUID()}`;

    const user: UserEntity = {
      id,
      email,
      displayName: req.body.displayName,
      role: req.body.role === 'parent' ? 'parent' : 'student',
      status: emailCfg.verificationRequired ? 'pending_verification' : 'active',
      emailVerified: false,
      authProvider: 'local',
      passwordHash: await hashPassword(req.body.password),
      verifyTokenHash,
      verifyTokenExpiresAt: verifyExpires,
      lastLoginAt: now,
      createdAt: now,
      updatedAt: now,
    };

    const fbAuth = getFirebaseAuth();
    if (fbAuth) {
      const fbUser = await fbAuth.createUser({
        email,
        password: req.body.password,
        displayName: req.body.displayName,
        emailVerified: false,
      });
      await fbAuth.setCustomUserClaims(fbUser.uid, { role: user.role });
      user.id = fbUser.uid;
      user.firebaseUid = fbUser.uid;
      user.authProvider = 'firebase';
    }

    await store.upsert('users', user);
    const profile = await ensureUserProfile(user.id, req.body.preferredLanguage);
    const token = signLocalJwt({ sub: user.id, email: user.email, role: user.role });

    const verifyUrl = `${env.appUrl.replace(/\/+$/, '')}/auth?mode=verify&token=${encodeURIComponent(verifyToken)}`;
    await sendTemplatedEmail(
      user.email,
      'welcome',
      { displayName: user.displayName, language: req.body.preferredLanguage },
      { dedupKey: `welcome:${user.id}` },
    );
    await sendTemplatedEmail(
      user.email,
      'verification',
      { displayName: user.displayName, actionUrl: verifyUrl, language: req.body.preferredLanguage },
      { dedupKey: `verify:${user.id}:${verifyTokenHash.slice(0, 12)}` },
    );

    await recordAuditLog({
      req,
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'auth.register',
      entityType: 'user',
      entityId: user.id,
      summary: `New ${user.role} registered (${user.email})`,
    });

    res.status(201).json({
      token,
      user: toSafeUser(user),
      profile,
      verificationRequired: emailCfg.verificationRequired,
      // Returned ONLY in non-production console dry-run mode to facilitate local/automated verification testing
      ...(!env.isProduction && emailCfg.provider === 'console'
        ? { devVerificationToken: verifyToken }
        : {}),
    });
  }),
);

/** Email + password login (local mode or hybrid verification) */
authRouter.post(
  '/login',
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const email = req.body.email.toLowerCase();
    const user = await store.findOne<UserEntity>('users', 'email', email);
    if (!user || !user.passwordHash) {
      throw ApiError.unauthorized('Invalid email address or password.');
    }
    const valid = await verifyPassword(req.body.password, user.passwordHash);
    if (!valid) {
      throw ApiError.unauthorized('Invalid email address or password.');
    }
    if (user.status === 'suspended') {
      throw ApiError.forbidden('Your account is suspended. Please contact support.');
    }

    const emailCfg = await getResolvedEmailConfig();
    if (emailCfg.verificationRequired && !user.emailVerified) {
      throw ApiError.forbidden('Please verify your email address before signing in.');
    }

    const updated = (await store.update<UserEntity>('users', user.id, {
      lastLoginAt: new Date().toISOString(),
    }))!;
    const profile = await ensureUserProfile(user.id);
    const token = signLocalJwt({ sub: updated.id, email: updated.email, role: updated.role });

    res.json({
      token,
      user: toSafeUser(updated),
      profile,
    });
  }),
);

/**
 * Syncs a verified Firebase ID token (e.g., after Google Sign-In on Web or Native Android)
 * and ensures user/profile documents & welcome email exist.
 */
authRouter.post(
  '/firebase-sync',
  requireAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const user = req.user!;
    const preferredLang =
      typeof req.body?.preferredLanguage === 'string' &&
      ['bn', 'en', 'zh', 'ja', 'hi', 'tr'].includes(req.body.preferredLanguage)
        ? (req.body.preferredLanguage as UserProfileEntity['preferredLanguage'])
        : 'en';

    await store.update<UserEntity>('users', user.id, {
      lastLoginAt: new Date().toISOString(),
    });
    const profile = await ensureUserProfile(user.id, preferredLang);
    await sendTemplatedEmail(
      user.email,
      'welcome',
      { displayName: user.displayName, language: profile.preferredLanguage },
      { dedupKey: `welcome:${user.id}` },
    );

    const fbAuth = getFirebaseAuth();
    if (fbAuth && user.firebaseUid) {
      await fbAuth.setCustomUserClaims(user.firebaseUid, { role: user.role }).catch(() => undefined);
    }

    res.json({ user, profile });
  }),
);

authRouter.post(
  '/verify-email',
  validateBody(verifyEmailSchema),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const hash = sha256Hex(req.body.token);
    const user = await store.findOne<UserEntity>('users', 'verifyTokenHash', hash);
    if (!user) {
      throw ApiError.badRequest('Invalid or already-used verification token.');
    }
    if (user.verifyTokenExpiresAt && user.verifyTokenExpiresAt < new Date().toISOString()) {
      throw ApiError.badRequest('Verification token has expired. Please request a new one.');
    }

    const updated = (await store.update<UserEntity>('users', user.id, {
      emailVerified: true,
      status: user.status === 'pending_verification' ? 'active' : user.status,
      verifyTokenHash: '',
      verifyTokenExpiresAt: '',
    }))!;

    const fbAuth = getFirebaseAuth();
    if (fbAuth && user.firebaseUid) {
      await fbAuth.updateUser(user.firebaseUid, { emailVerified: true }).catch(() => undefined);
    }

    res.json({ verified: true, user: toSafeUser(updated) });
  }),
);

authRouter.post(
  '/resend-verification',
  requireAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const user = await store.getById<UserEntity>('users', req.user!.id);
    if (!user) throw ApiError.notFound('User not found');
    if (user.emailVerified) {
      return res.json({ alreadyVerified: true, message: 'Email is already verified.' });
    }

    const verifyToken = generateSecureToken(24);
    const verifyTokenHash = sha256Hex(verifyToken);
    await store.update<UserEntity>('users', user.id, {
      verifyTokenHash,
      verifyTokenExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    });

    const emailCfg = await getResolvedEmailConfig();
    const profile = await ensureUserProfile(user.id);
    const verifyUrl = `${env.appUrl.replace(/\/+$/, '')}/auth?mode=verify&token=${encodeURIComponent(verifyToken)}`;
    const sent = await sendTemplatedEmail(
      user.email,
      'verification',
      { displayName: user.displayName, actionUrl: verifyUrl, language: profile.preferredLanguage },
      { sentByUserId: user.id },
    );

    res.json({
      sent: sent.status !== 'failed',
      deliveryStatus: sent.status,
      ...(!env.isProduction && emailCfg.provider === 'console'
        ? { devVerificationToken: verifyToken }
        : {}),
    });
  }),
);

authRouter.post(
  '/forgot-password',
  validateBody(forgotPasswordSchema),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const email = req.body.email.toLowerCase();
    const user = await store.findOne<UserEntity>('users', 'email', email);
    const emailCfg = await getResolvedEmailConfig();
    let devResetToken: string | undefined;

    if (user && user.status !== 'suspended') {
      const token = generateSecureToken(24);
      const tokenHash = sha256Hex(token);
      await store.update<UserEntity>('users', user.id, {
        resetTokenHash: tokenHash,
        resetTokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      });
      const resetUrl = `${env.appUrl.replace(/\/+$/, '')}/auth?mode=reset&token=${encodeURIComponent(token)}`;
      await sendTemplatedEmail(user.email, 'password_reset', {
        displayName: user.displayName,
        actionUrl: resetUrl,
        language: req.body.language,
      });
      if (!env.isProduction && emailCfg.provider === 'console') {
        devResetToken = token;
      }
    }

    // Always return uniform response to prevent account enumeration
    res.json({
      message: 'If an account matches that email address, a password reset link has been sent.',
      ...(devResetToken ? { devResetToken } : {}),
    });
  }),
);

authRouter.post(
  '/reset-password',
  validateBody(resetPasswordSchema),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const hash = sha256Hex(req.body.token);
    const user = await store.findOne<UserEntity>('users', 'resetTokenHash', hash);
    if (!user) {
      throw ApiError.badRequest('Invalid or expired password reset token.');
    }
    if (user.resetTokenExpiresAt && user.resetTokenExpiresAt < new Date().toISOString()) {
      throw ApiError.badRequest('Password reset token has expired.');
    }

    const newHash = await hashPassword(req.body.newPassword);
    await store.update<UserEntity>('users', user.id, {
      passwordHash: newHash,
      resetTokenHash: '',
      resetTokenExpiresAt: '',
    });

    const fbAuth = getFirebaseAuth();
    if (fbAuth && user.firebaseUid) {
      await fbAuth.updateUser(user.firebaseUid, { password: req.body.newPassword }).catch(() => undefined);
    }

    await recordAuditLog({
      req,
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'auth.password_reset',
      entityType: 'user',
      entityId: user.id,
      summary: 'User completed password reset',
    });

    res.json({ reset: true, message: 'Your password has been updated. You may now sign in.' });
  }),
);

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const profile = await ensureUserProfile(req.user!.id);
    res.json({ user: req.user, profile });
  }),
);

authRouter.patch(
  '/me',
  requireAuth,
  validateBody(updateProfileSchema),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const { displayName, ...profilePatch } = req.body;
    let user = req.user!;

    if (displayName && displayName !== user.displayName) {
      const updatedUser = await store.update<UserEntity>('users', user.id, { displayName });
      if (updatedUser) user = toSafeUser(updatedUser);
    }

    await ensureUserProfile(user.id);
    const profile = (await store.update<UserProfileEntity>('userProfiles', user.id, profilePatch))!;
    res.json({ user, profile });
  }),
);

authRouter.post(
  '/logout',
  requireAuth,
  asyncHandler(async (req, res) => {
    const fbAuth = getFirebaseAuth();
    if (fbAuth && req.user?.firebaseUid) {
      await fbAuth.revokeRefreshTokens(req.user.firebaseUid).catch(() => undefined);
    }
    res.json({ loggedOut: true });
  }),
);
