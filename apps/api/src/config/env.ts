import dotenv from 'dotenv';
import path from 'node:path';
import crypto from 'node:crypto';
import fs from 'node:fs';

// Load root .env if present
const candidateEnvs = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '../../.env'),
];
for (const p of candidateEnvs) {
  if (fs.existsSync(p)) {
    dotenv.config({ path: p });
    break;
  }
}

function intEnv(key: string, fallback: number): number {
  const raw = process.env[key];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function boolEnv(key: string, fallback: boolean): boolean {
  const raw = process.env[key];
  if (!raw) return fallback;
  return raw.toLowerCase() === 'true' || raw === '1';
}

const isProduction = process.env.NODE_ENV === 'production';

// Ephemeral fallback secret for unconfigured local/test dev (persisted warning logged on boot)
const fallbackKey = crypto
  .createHash('sha256')
  .update(`qurvanta-dev-only-${process.cwd()}`)
  .digest('hex');

const rawEncKey = process.env.SETTINGS_ENCRYPTION_KEY || '';
const rawJwtSecret = process.env.LOCAL_JWT_SECRET || '';

const isPlaceholder = (v: string) =>
  !v || v.startsWith('replace-with-') || v.length < 32;

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction,
  isTest: process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST),
  host: process.env.HOST || '0.0.0.0',
  port: intEnv('PORT', 4000),
  appName: process.env.APP_NAME || 'QURVANTA',
  appUrl: process.env.APP_URL || 'http://localhost:5173',
  apiPublicUrl: process.env.API_PUBLIC_URL || 'http://localhost:4000',
  corsOrigins: (
    process.env.CORS_ORIGINS ||
    'http://localhost:5173,http://127.0.0.1:5173,tauri://localhost,http://tauri.localhost,https://tauri.localhost'
  )
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  serveWebDist: boolEnv('SERVE_WEB_DIST', true),
  logLevel: process.env.LOG_LEVEL || 'info',
  rateLimitWindowMs: intEnv('RATE_LIMIT_WINDOW_MS', 15 * 60 * 1000),
  rateLimitMax: intEnv('RATE_LIMIT_MAX', 600),
  authRateLimitMax: intEnv('AUTH_RATE_LIMIT_MAX', 60),

  settingsEncryptionKey: isPlaceholder(rawEncKey) ? fallbackKey : rawEncKey,
  usingFallbackEncryptionKey: isPlaceholder(rawEncKey),
  localJwtSecret: isPlaceholder(rawJwtSecret) ? fallbackKey : rawJwtSecret,
  usingFallbackJwtSecret: isPlaceholder(rawJwtSecret),

  dataStoreMode: (process.env.DATA_STORE_MODE || 'auto') as 'auto' | 'firestore' | 'local',
  localDataDir: path.resolve(
    process.cwd(),
    process.env.LOCAL_DATA_DIR || (fs.existsSync(path.resolve(process.cwd(), 'apps/api')) ? './data' : '../../data'),
  ),

  firebase: {
    projectId: process.env.FIREBASE_PROJECT_ID || '',
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL || '',
    privateKey: (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
    serviceAccountPath: process.env.FIREBASE_SERVICE_ACCOUNT_PATH || '',
    serviceAccountBase64: process.env.FIREBASE_SERVICE_ACCOUNT_BASE64 || '',
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || '',
  },

  email: {
    provider: (process.env.EMAIL_PROVIDER || 'console') as 'resend' | 'smtp' | 'console',
    fromName: process.env.EMAIL_FROM_NAME || 'QURVANTA',
    fromAddress: process.env.EMAIL_FROM_ADDRESS || 'noreply@qurvanta.app',
    verificationRequired: boolEnv('EMAIL_VERIFICATION_REQUIRED', false),
    resendApiKey: process.env.RESEND_API_KEY || '',
    smtpHost: process.env.SMTP_HOST || '',
    smtpPort: intEnv('SMTP_PORT', 587),
    smtpEncryption: (process.env.SMTP_ENCRYPTION || 'starttls') as 'tls' | 'starttls' | 'none',
    smtpUsername: process.env.SMTP_USERNAME || '',
    smtpPassword: process.env.SMTP_PASSWORD || '',
  },

  storage: {
    provider: (process.env.STORAGE_PROVIDER || 'local') as 'local' | 'custom_gateway' | 'firebase',
    fallbackProvider: (process.env.STORAGE_FALLBACK_PROVIDER || 'local') as 'local' | 'firebase',
    localDir: path.resolve(
      process.cwd(),
      process.env.LOCAL_STORAGE_DIR ||
        (fs.existsSync(path.resolve(process.cwd(), 'apps/api')) ? './storage-data' : '../../storage-data'),
    ),
    maxUploadSizeBytes: intEnv('MAX_UPLOAD_SIZE_MB', 50) * 1024 * 1024,
    customGateway: {
      baseUrl: process.env.CUSTOM_STORAGE_BASE_URL || '',
      apiKey: process.env.CUSTOM_STORAGE_API_KEY || '',
      authHeader: process.env.CUSTOM_STORAGE_AUTH_HEADER || 'Authorization',
      authScheme: process.env.CUSTOM_STORAGE_AUTH_SCHEME || 'Bearer',
      uploadPath: process.env.CUSTOM_STORAGE_UPLOAD_PATH || '',
      downloadPath: process.env.CUSTOM_STORAGE_DOWNLOAD_PATH || '',
      deletePath: process.env.CUSTOM_STORAGE_DELETE_PATH || '',
      metadataPath: process.env.CUSTOM_STORAGE_METADATA_PATH || '',
      healthPath: process.env.CUSTOM_STORAGE_HEALTH_PATH || '',
      timeoutMs: intEnv('CUSTOM_STORAGE_TIMEOUT_MS', 15000),
    },
  },

  bootstrapAdmin: {
    email: process.env.BOOTSTRAP_ADMIN_EMAIL || '',
    password: process.env.BOOTSTRAP_ADMIN_PASSWORD || '',
    name: process.env.BOOTSTRAP_ADMIN_NAME || 'Super Admin',
  },
};

export function hasFirebaseAdminCredentials(): boolean {
  const fb = env.firebase;
  return Boolean(
    fb.serviceAccountPath ||
      fb.serviceAccountBase64 ||
      (fb.projectId && fb.clientEmail && fb.privateKey),
  );
}
