import fs from 'node:fs';
import { cert, getApps, initializeApp, type App, type ServiceAccount } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getStorage, type Storage } from 'firebase-admin/storage';
import { env, hasFirebaseAdminCredentials } from './env.js';
import { logger } from '../utils/logger.js';

let firebaseApp: App | null = null;
let initAttempted = false;
let initError: string | null = null;

function loadServiceAccount(): ServiceAccount | null {
  const fb = env.firebase;
  if (fb.serviceAccountBase64) {
    const raw = Buffer.from(fb.serviceAccountBase64, 'base64').toString('utf8');
    return JSON.parse(raw) as ServiceAccount;
  }
  if (fb.serviceAccountPath && fs.existsSync(fb.serviceAccountPath)) {
    const raw = fs.readFileSync(fb.serviceAccountPath, 'utf8');
    return JSON.parse(raw) as ServiceAccount;
  }
  if (fb.projectId && fb.clientEmail && fb.privateKey) {
    return {
      projectId: fb.projectId,
      clientEmail: fb.clientEmail,
      privateKey: fb.privateKey,
    };
  }
  return null;
}

export function initFirebaseAdmin(): App | null {
  if (initAttempted) return firebaseApp;
  initAttempted = true;

  if (!hasFirebaseAdminCredentials()) {
    logger.info('Firebase Admin credentials not configured; running in local persistent store mode.');
    return null;
  }

  try {
    if (getApps().length > 0) {
      firebaseApp = getApps()[0] ?? null;
      return firebaseApp;
    }
    const sa = loadServiceAccount();
    if (!sa) {
      initError = 'Could not load Firebase service account credentials';
      logger.warn(initError);
      return null;
    }
    firebaseApp = initializeApp({
      credential: cert(sa),
      projectId: env.firebase.projectId || sa.projectId,
      storageBucket: env.firebase.storageBucket || undefined,
    });
    logger.info('Firebase Admin SDK initialized', {
      projectId: env.firebase.projectId || sa.projectId,
    });
    return firebaseApp;
  } catch (err) {
    initError = err instanceof Error ? err.message : String(err);
    logger.error('Failed to initialize Firebase Admin SDK', { error: initError });
    firebaseApp = null;
    return null;
  }
}

export function getFirebaseAuth(): Auth | null {
  const app = initFirebaseAdmin();
  return app ? getAuth(app) : null;
}

export function getFirebaseFirestore(): Firestore | null {
  const app = initFirebaseAdmin();
  return app ? getFirestore(app) : null;
}

export function getFirebaseStorage(): Storage | null {
  const app = initFirebaseAdmin();
  return app && env.firebase.storageBucket ? getStorage(app) : null;
}

export function getFirebaseStatus() {
  initFirebaseAdmin();
  return {
    configured: hasFirebaseAdminCredentials(),
    initialized: Boolean(firebaseApp),
    projectId: env.firebase.projectId || null,
    storageBucket: env.firebase.storageBucket || null,
    error: initError,
  };
}
