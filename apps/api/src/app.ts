import fs from 'node:fs';
import path from 'node:path';
import compression from 'compression';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { env } from './config/env.js';
import { adminRouter } from './routes/admin.js';
import { audioRouter } from './routes/audio.js';
import { authRouter } from './routes/auth.js';
import { curriculumRouter } from './routes/curriculum.js';
import { healthRouter } from './routes/health.js';
import { notificationsRouter } from './routes/notifications.js';
import { parentRouter } from './routes/parent.js';
import { progressRouter } from './routes/progress.js';
import { quizzesRouter } from './routes/quizzes.js';
import { quranRouter } from './routes/quran.js';
import { recordingsRouter } from './routes/recordings.js';
import { teacherRouter } from './routes/teacher.js';
import { errorHandler } from './utils/errors.js';

export function createApp() {
  const app = express();

  // Trust Cloudflare Tunnel / reverse proxy headers for accurate client IP & rate limiting
  app.set('trust proxy', 1);

  // Secure HTTP headers (allows preview iframe embedding & audio streaming cleanly)
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      frameguard: false,
    }),
  );

  // Flexible CORS supporting configured origins, Tauri mobile webviews, and same-origin preview proxies
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (
          env.corsOrigins.includes('*') ||
          env.corsOrigins.includes(origin) ||
          origin.endsWith('.e2b.app') ||
          origin.startsWith('http://localhost:') ||
          origin.startsWith('http://127.0.0.1:') ||
          origin.startsWith('tauri://') ||
          origin === 'https://tauri.localhost' ||
          origin === 'http://tauri.localhost'
        ) {
          return callback(null, true);
        }
        return callback(new Error(`Origin not allowed by CORS: ${origin}`));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Range', 'X-Requested-With'],
      exposedHeaders: ['Content-Range', 'Accept-Ranges', 'Content-Length'],
    }),
  );

  app.use(compression({ threshold: 1024 }));
  app.use(express.json({ limit: '4mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  // Rate limiting (relaxed during Vitest integration runs)
  if (!env.isTest) {
    app.use(
      '/api',
      rateLimit({
        windowMs: env.rateLimitWindowMs,
        max: env.rateLimitMax,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          error: {
            code: 'RATE_LIMITED',
            message: 'Too many requests. Please wait a moment and try again.',
          },
        },
      }),
    );

    app.use(
      '/api/auth/login',
      rateLimit({
        windowMs: 15 * 60 * 1000,
        max: env.authRateLimitMax,
        standardHeaders: true,
        legacyHeaders: false,
      }),
    );
    app.use(
      '/api/auth/forgot-password',
      rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 20,
        standardHeaders: true,
        legacyHeaders: false,
      }),
    );
  }

  // API routes
  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/curriculum', curriculumRouter);
  app.use('/api/quran', quranRouter);
  app.use('/api/progress', progressRouter);
  app.use('/api/quizzes', quizzesRouter);
  app.use('/api/audio', audioRouter);
  app.use('/api/recordings', recordingsRouter);
  app.use('/api/teacher', teacherRouter);
  app.use('/api/parent', parentRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/admin', adminRouter);

  app.all('/api/*', (_req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'API endpoint not found',
      },
    });
  });

  // Serve built React SPA when hosting on local Windows PC / Cloudflare Tunnel
  if (env.serveWebDist && !env.isTest) {
    const candidates = [
      path.resolve(process.cwd(), 'apps/web/dist'),
      path.resolve(process.cwd(), '../web/dist'),
    ];
    const distDir = candidates.find((d) => fs.existsSync(path.join(d, 'index.html')));
    if (distDir) {
      app.use(
        express.static(distDir, {
          maxAge: '7d',
          setHeaders: (res, filePath) => {
            if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
              res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            }
          },
        }),
      );
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.use(errorHandler);
  return app;
}
