import { Router } from 'express';
import { getFirebaseStatus } from '../config/firebase.js';
import { env } from '../config/env.js';
import { getStore } from '../db/index.js';
import { getSanitizedEmailConfig } from '../services/email/emailService.js';
import { storageService } from '../services/storage/index.js';
import { asyncHandler } from '../utils/errors.js';

export const healthRouter = Router();

healthRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const store = getStore();
    const [dbHealth, storageHealth, emailCfg, superAdminCount] = await Promise.all([
      store.healthCheck(),
      storageService.healthSummary(),
      getSanitizedEmailConfig(),
      store.count('users', [{ field: 'role', op: '==', value: 'super_admin' }]),
    ]);

    const mem = process.memoryUsage();
    const ok = dbHealth.ok && storageHealth.effectiveOk;

    res.status(ok ? 200 : 503).json({
      status: ok ? 'healthy' : 'degraded',
      service: 'qurvanta-api',
      version: '1.0.0',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      environment: env.nodeEnv,
      database: dbHealth,
      firebase: {
        configured: getFirebaseStatus().configured,
        initialized: getFirebaseStatus().initialized,
      },
      storage: {
        activeProvider: storageHealth.activeProvider,
        fallbackProvider: storageHealth.fallbackProvider,
        ok: storageHealth.effectiveOk,
      },
      email: {
        provider: emailCfg.provider,
        configured:
          emailCfg.provider === 'resend'
            ? emailCfg.hasResendApiKey
            : emailCfg.provider === 'smtp'
              ? Boolean(emailCfg.smtpHost)
              : false,
      },
      setupRequired: superAdminCount === 0,
      memoryMb: {
        rss: Math.round(mem.rss / 1024 / 1024),
        heapUsed: Math.round(mem.heapUsed / 1024 / 1024),
      },
    });
  }),
);
