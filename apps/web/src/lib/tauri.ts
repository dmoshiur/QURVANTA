/**
 * Lightweight runtime bridge for Tauri 2 (Desktop & Android).
 * Safely no-ops when running in a standard web browser or PWA.
 */

interface TauriInternals {
  invoke: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

declare global {
  interface Window {
    __TAURI_INTERNALS__?: TauriInternals;
    __TAURI__?: { core?: { invoke: TauriInternals['invoke'] } };
  }
}

export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.__TAURI_INTERNALS__ || window.__TAURI__);
}

export function isAndroidUserAgent(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent);
}

export function isTauriAndroid(): boolean {
  return isTauriRuntime() && isAndroidUserAgent();
}

export async function tauriInvoke<T = unknown>(
  command: string,
  args?: Record<string, unknown>,
): Promise<T | null> {
  if (!isTauriRuntime()) return null;
  const invoke = window.__TAURI_INTERNALS__?.invoke || window.__TAURI__?.core?.invoke;
  if (!invoke) return null;
  return invoke<T>(command, args);
}

/**
 * Triggers the native Android Credential Manager / Google account picker via
 * the registered Tauri `google-auth` Kotlin plugin (`GoogleAuthPlugin.kt`).
 * Returns a verified Google OAuth ID token to exchange with Firebase Auth.
 */
export async function requestNativeAndroidGoogleIdToken(
  serverClientId: string,
): Promise<{ idToken: string } | { cancelled: true } | null> {
  if (!isTauriAndroid()) return null;
  try {
    const res = await tauriInvoke<{ idToken?: string; cancelled?: boolean }>(
      'plugin:google-auth|signIn',
      { serverClientId, filterByAuthorizedAccounts: false },
    );
    if (!res) return null;
    if (res.cancelled) return { cancelled: true };
    if (res.idToken) return { idToken: res.idToken };
    return null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('cancel')) {
      return { cancelled: true };
    }
    throw err;
  }
}

export async function saveTauriOfflineBlob(key: string, base64Data: string): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  try {
    await tauriInvoke('save_offline_file', { key, base64Data });
    return true;
  } catch {
    return false;
  }
}

export async function getTauriAppInfo(): Promise<{
  platform: string;
  version: string;
  offlineDir?: string;
} | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await tauriInvoke('get_app_info');
  } catch {
    return null;
  }
}
