import { createApp } from './app.js';
import { env } from './config/env.js';
import { initFirebaseAdmin } from './config/firebase.js';
import { getStore } from './db/index.js';
import { ensureSeedData } from './db/seed.js';
import { logger } from './utils/logger.js';

async function bootstrap() {
  if (env.isProduction && (env.usingFallbackEncryptionKey || env.usingFallbackJwtSecret)) {
    logger.warn(
      'Running with fallback encryption/JWT secret! Generate strong 32+ byte hex values for SETTINGS_ENCRYPTION_KEY and LOCAL_JWT_SECRET in .env.',
    );
  }

  initFirebaseAdmin();
  const store = getStore();
  await ensureSeedData(store);

  const app = createApp();
  const server = app.listen(env.port, env.host, () => {
    logger.info(`QURVANTA API listening on http://${env.host}:${env.port}`, {
      mode: store.mode,
      env: env.nodeEnv,
      storageProvider: env.storage.provider,
      emailProvider: env.email.provider,
    });
  });

  // Periodic lightweight DB connectivity monitor (every 5 min)
  const monitor = setInterval(async () => {
    const h = await store.healthCheck();
    if (!h.ok) {
      logger.error('Database health monitor detected failure', { detail: h.detail });
    }
  }, 5 * 60 * 1000);
  monitor.unref();

  const shutdown = (signal: string) => {
    logger.info(`Received ${signal}; shutting down QURVANTA API gracefully...`);
    clearInterval(monitor);
    server.close((err) => {
      if (err) {
        logger.error('Error during HTTP server shutdown', { error: err.message });
        process.exit(1);
      }
      logger.info('QURVANTA API stopped cleanly.');
      process.exit(0);
    });
    setTimeout(() => {
      logger.warn('Forced exit after shutdown timeout');
      process.exit(1);
    }, 10_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.error('Fatal startup error', { error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
