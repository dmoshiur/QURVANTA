import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { SafeUser, SupportedLanguage, UserProfileEntity } from '@qurvanta/shared';
import { onAuthStateChanged } from 'firebase/auth';
import { api, getStoredToken, registerTokenProvider, setStoredToken } from '../lib/api';
import {
  consumeFirebaseRedirectResult,
  createUserWithEmailAndPassword,
  getFirebaseClientAuth,
  isFirebaseClientConfigured,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithGoogleFirebase,
  signOut as fbSignOut,
  updateProfile as fbUpdateProfile,
} from '../lib/firebase';
import { useI18n } from '../i18n';

interface RuntimeAuthConfig {
  authMode: 'firebase' | 'local';
  firebaseReady: boolean;
  googleSignInSupported: boolean;
  emailVerificationRequired: boolean;
  emailProvider: string;
  setupFirstAdminAvailable: boolean;
}

interface AuthContextValue {
  user: SafeUser | null;
  profile: UserProfileEntity | null;
  loading: boolean;
  authConfig: RuntimeAuthConfig;
  refreshUser: () => Promise<void>;
  refreshConfig: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (input: {
    email: string;
    password: string;
    displayName: string;
    role: 'student' | 'parent';
    preferredLanguage: SupportedLanguage;
  }) => Promise<{ devVerificationToken?: string; verificationRequired?: boolean }>;
  setupFirstAdmin: (input: { email: string; password: string; displayName: string }) => Promise<void>;
  signInWithGoogle: () => Promise<'signed_in' | 'redirecting' | 'cancelled'>;
  forgotPassword: (email: string) => Promise<{ devResetToken?: string; message: string }>;
  resetPassword: (token: string, newPassword: string) => Promise<void>;
  verifyEmail: (token: string) => Promise<void>;
  resendVerification: () => Promise<{ devVerificationToken?: string; alreadyVerified?: boolean }>;
  updateProfile: (patch: Partial<UserProfileEntity> & { displayName?: string }) => Promise<void>;
  logout: () => Promise<void>;
}

const DEFAULT_CONFIG: RuntimeAuthConfig = {
  authMode: 'local',
  firebaseReady: false,
  googleSignInSupported: isFirebaseClientConfigured,
  emailVerificationRequired: false,
  emailProvider: 'console',
  setupFirstAdminAvailable: false,
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SafeUser | null>(null);
  const [profile, setProfile] = useState<UserProfileEntity | null>(null);
  const [loading, setLoading] = useState(true);
  const [authConfig, setAuthConfig] = useState<RuntimeAuthConfig>(DEFAULT_CONFIG);
  const { language, setLanguage } = useI18n();

  const applySession = useCallback(
    (u: SafeUser | null, p: UserProfileEntity | null) => {
      setUser(u);
      setProfile(p);
      if (p?.preferredLanguage) {
        setLanguage(p.preferredLanguage);
      }
      try {
        if (u && p) {
          localStorage.setItem('qurvanta_cached_user', JSON.stringify({ user: u, profile: p }));
        } else {
          localStorage.removeItem('qurvanta_cached_user');
        }
      } catch {
        // ignore
      }
    },
    [setLanguage],
  );

  const refreshConfig = useCallback(async () => {
    try {
      const cfg = await api.get<RuntimeAuthConfig>('/api/auth/config');
      setAuthConfig(cfg);
    } catch {
      // Offline — keep defaults
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const data = await api.get<{ user: SafeUser; profile: UserProfileEntity }>('/api/auth/me');
      applySession(data.user, data.profile);
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401 || status === 403) {
        setStoredToken(null);
        applySession(null, null);
      } else {
        // Offline fallback: preserve cached session identity so offline study works seamlessly
        try {
          const cached = localStorage.getItem('qurvanta_cached_user');
          if (cached) {
            const parsed = JSON.parse(cached) as { user: SafeUser; profile: UserProfileEntity };
            setUser(parsed.user);
            setProfile(parsed.profile);
          }
        } catch {
          // ignore
        }
      }
    }
  }, [applySession]);

  useEffect(() => {
    registerTokenProvider(async () => {
      const fbAuth = getFirebaseClientAuth();
      if (fbAuth?.currentUser) {
        return fbAuth.currentUser.getIdToken();
      }
      return getStoredToken();
    });

    let active = true;
    const init = async () => {
      await refreshConfig();

      // Handle Google OAuth redirect return if Firebase Client SDK is active
      if (isFirebaseClientConfigured) {
        try {
          const redir = await consumeFirebaseRedirectResult();
          if (redir && active) {
            setStoredToken(redir.idToken);
            const synced = await api.post<{ user: SafeUser; profile: UserProfileEntity }>(
              '/api/auth/firebase-sync',
              { preferredLanguage: language },
            );
            applySession(synced.user, synced.profile);
          }
        } catch {
          // ignore redirect parse error
        }
      }

      const token = getStoredToken();
      if (token && active) {
        await refreshUser();
      }
      if (active) setLoading(false);
    };

    init();

    const fbAuth = getFirebaseClientAuth();
    let unsub: (() => void) | undefined;
    if (fbAuth) {
      unsub = onAuthStateChanged(fbAuth, async (fbUser) => {
        if (fbUser && active) {
          const idToken = await fbUser.getIdToken();
          setStoredToken(idToken);
          await refreshUser();
        }
      });
    }

    return () => {
      active = false;
      unsub?.();
    };
  }, [applySession, language, refreshConfig, refreshUser]);

  const login = useCallback(
    async (email: string, password: string) => {
      const fbAuth = getFirebaseClientAuth();
      if (fbAuth && authConfig.firebaseReady) {
        const cred = await signInWithEmailAndPassword(fbAuth, email, password);
        const idToken = await cred.user.getIdToken();
        setStoredToken(idToken);
        const synced = await api.post<{ user: SafeUser; profile: UserProfileEntity }>(
          '/api/auth/firebase-sync',
          { preferredLanguage: language },
        );
        applySession(synced.user, synced.profile);
        return;
      }

      const res = await api.post<{ token: string; user: SafeUser; profile: UserProfileEntity }>(
        '/api/auth/login',
        { email, password },
      );
      setStoredToken(res.token);
      applySession(res.user, res.profile);
    },
    [applySession, authConfig.firebaseReady, language],
  );

  const register = useCallback(
    async (input: {
      email: string;
      password: string;
      displayName: string;
      role: 'student' | 'parent';
      preferredLanguage: SupportedLanguage;
    }) => {
      const fbAuth = getFirebaseClientAuth();
      if (fbAuth && authConfig.firebaseReady) {
        const cred = await createUserWithEmailAndPassword(fbAuth, input.email, input.password);
        await fbUpdateProfile(cred.user, { displayName: input.displayName });
        await sendEmailVerification(cred.user).catch(() => undefined);
        const idToken = await cred.user.getIdToken();
        setStoredToken(idToken);
        const synced = await api.post<{ user: SafeUser; profile: UserProfileEntity }>(
          '/api/auth/firebase-sync',
          { preferredLanguage: input.preferredLanguage },
        );
        applySession(synced.user, synced.profile);
        return { verificationRequired: authConfig.emailVerificationRequired };
      }

      const res = await api.post<{
        token: string;
        user: SafeUser;
        profile: UserProfileEntity;
        verificationRequired?: boolean;
        devVerificationToken?: string;
      }>('/api/auth/register', input);
      setStoredToken(res.token);
      applySession(res.user, res.profile);
      return {
        devVerificationToken: res.devVerificationToken,
        verificationRequired: res.verificationRequired,
      };
    },
    [applySession, authConfig.emailVerificationRequired, authConfig.firebaseReady],
  );

  const setupFirstAdmin = useCallback(
    async (input: { email: string; password: string; displayName: string }) => {
      const res = await api.post<{ token: string; user: SafeUser; profile: UserProfileEntity }>(
        '/api/auth/setup-first-admin',
        input,
      );
      setStoredToken(res.token);
      applySession(res.user, res.profile);
      await refreshConfig();
    },
    [applySession, refreshConfig],
  );

  const signInWithGoogle = useCallback(async () => {
    const out = await signInWithGoogleFirebase();
    if (out.status === 'signed_in') {
      setStoredToken(out.idToken);
      const synced = await api.post<{ user: SafeUser; profile: UserProfileEntity }>(
        '/api/auth/firebase-sync',
        { preferredLanguage: language },
      );
      applySession(synced.user, synced.profile);
      return 'signed_in' as const;
    }
    return out.status;
  }, [applySession, language]);

  const forgotPassword = useCallback(
    async (email: string) => {
      const fbAuth = getFirebaseClientAuth();
      if (fbAuth && authConfig.firebaseReady) {
        await sendPasswordResetEmail(fbAuth, email);
        return { message: 'Password reset link sent via Firebase Authentication.' };
      }
      return api.post<{ message: string; devResetToken?: string }>('/api/auth/forgot-password', {
        email,
        language,
      });
    },
    [authConfig.firebaseReady, language],
  );

  const resetPassword = useCallback(async (token: string, newPassword: string) => {
    await api.post('/api/auth/reset-password', { token, newPassword });
  }, []);

  const verifyEmail = useCallback(
    async (token: string) => {
      const res = await api.post<{ verified: boolean; user: SafeUser }>('/api/auth/verify-email', {
        token,
      });
      if (user && res.user.id === user.id) {
        setUser(res.user);
      }
    },
    [user],
  );

  const resendVerification = useCallback(async () => {
    return api.post<{ devVerificationToken?: string; alreadyVerified?: boolean }>(
      '/api/auth/resend-verification',
    );
  }, []);

  const updateProfile = useCallback(
    async (patch: Partial<UserProfileEntity> & { displayName?: string }) => {
      const res = await api.patch<{ user: SafeUser; profile: UserProfileEntity }>(
        '/api/auth/me',
        patch,
      );
      applySession(res.user, res.profile);
    },
    [applySession],
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // Ignore network errors on logout
    }
    const fbAuth = getFirebaseClientAuth();
    if (fbAuth) {
      await fbSignOut(fbAuth).catch(() => undefined);
    }
    setStoredToken(null);
    applySession(null, null);
  }, [applySession]);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        authConfig,
        refreshUser,
        refreshConfig,
        login,
        register,
        setupFirstAdmin,
        signInWithGoogle,
        forgotPassword,
        resetPassword,
        verifyEmail,
        resendVerification,
        updateProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
