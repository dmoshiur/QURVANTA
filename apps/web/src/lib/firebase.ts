import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  signOut,
  updateProfile,
  browserLocalPersistence,
  setPersistence,
  type Auth,
  type User,
} from 'firebase/auth';
import { isTauriAndroid, requestNativeAndroidGoogleIdToken } from './tauri';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || '',
};

export const isFirebaseClientConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId,
);

let app: FirebaseApp | null = null;
let authInstance: Auth | null = null;

export function getFirebaseClientAuth(): Auth | null {
  if (!isFirebaseClientConfigured) return null;
  if (authInstance) return authInstance;
  app = getApps().length ? getApps()[0]! : initializeApp(firebaseConfig);
  authInstance = getAuth(app);
  setPersistence(authInstance, browserLocalPersistence).catch(() => undefined);
  return authInstance;
}

/**
 * Complete Google Sign-In flow:
 * - On Tauri Android: opens native Android Credential Manager account picker
 *   (shows existing device Google accounts + "Add/use another account") and
 *   authenticates with Firebase Auth via GoogleAuthProvider.credential(idToken).
 * - On Web / Desktop: uses Firebase GoogleAuthProvider with `prompt: 'select_account'`,
 *   trying popup first and gracefully falling back to redirect when popups are blocked.
 */
export async function signInWithGoogleFirebase(): Promise<
  { status: 'signed_in'; user: User; idToken: string } | { status: 'redirecting' } | { status: 'cancelled' }
> {
  const auth = getFirebaseClientAuth();
  if (!auth) {
    throw new Error(
      'Firebase Authentication is not yet configured. Add VITE_FIREBASE_* keys in .env to enable Google Sign-In.',
    );
  }

  // 1. Native Android account picker inside Tauri 2 WebView
  if (isTauriAndroid()) {
    const serverClientId = import.meta.env.VITE_GOOGLE_ANDROID_SERVER_CLIENT_ID || '';
    if (!serverClientId) {
      throw new Error(
        'Missing VITE_GOOGLE_ANDROID_SERVER_CLIENT_ID for native Android Google account selection.',
      );
    }
    const nativeRes = await requestNativeAndroidGoogleIdToken(serverClientId);
    if (nativeRes && 'cancelled' in nativeRes) {
      return { status: 'cancelled' };
    }
    if (nativeRes && 'idToken' in nativeRes) {
      const cred = GoogleAuthProvider.credential(nativeRes.idToken);
      const userCred = await signInWithCredential(auth, cred);
      const idToken = await userCred.user.getIdToken();
      return { status: 'signed_in', user: userCred.user, idToken };
    }
  }

  // 2. Web / Desktop Firebase OAuth
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  provider.addScope('email');
  provider.addScope('profile');

  const preferRedirect = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  if (preferRedirect) {
    await signInWithRedirect(auth, provider);
    return { status: 'redirecting' };
  }

  try {
    const res = await signInWithPopup(auth, provider);
    const idToken = await res.user.getIdToken();
    return { status: 'signed_in', user: res.user, idToken };
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return { status: 'cancelled' };
    }
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, provider);
      return { status: 'redirecting' };
    }
    throw err;
  }
}

export async function consumeFirebaseRedirectResult(): Promise<{ user: User; idToken: string } | null> {
  const auth = getFirebaseClientAuth();
  if (!auth) return null;
  const res = await getRedirectResult(auth);
  if (!res?.user) return null;
  const idToken = await res.user.getIdToken();
  return { user: res.user, idToken };
}

export {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  signOut,
  updateProfile,
};
