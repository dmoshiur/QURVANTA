import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, KeyRound, Mail, ShieldCheck, UserPlus } from 'lucide-react';
import type { SupportedLanguage } from '@qurvanta/shared';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useI18n } from '../i18n';
import { isFirebaseClientConfigured } from '../lib/firebase';
import { BrandLogo } from '../components/brand/BrandLogo';
import { Badge, Button, Card } from '../components/ui/Primitives';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset' | 'verify' | 'setup-admin';

export default function AuthPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const {
    user,
    authConfig,
    login,
    register,
    setupFirstAdmin,
    signInWithGoogle,
    forgotPassword,
    resetPassword,
    verifyEmail,
  } = useAuth();
  const { t, language, languages } = useI18n();
  const toast = useToast();

  const initialMode = (params.get('mode') as AuthMode) || 'login';
  const nextPath = params.get('next') || '/dashboard';
  const [mode, setMode] = useState<AuthMode>(initialMode);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<'student' | 'parent'>('student');
  const [preferredLanguage, setPreferredLanguage] = useState<SupportedLanguage>(language);
  const [tokenInput, setTokenInput] = useState(params.get('token') || '');
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [devTokenHint, setDevTokenHint] = useState<string | null>(null);

  useEffect(() => {
    const m = params.get('mode') as AuthMode | null;
    if (m && ['login', 'register', 'forgot', 'reset', 'verify', 'setup-admin'].includes(m)) {
      setMode(m);
    }
    const tok = params.get('token');
    if (tok) setTokenInput(tok);
  }, [params]);

  useEffect(() => {
    if (user && mode !== 'verify') {
      navigate(nextPath, { replace: true });
    }
  }, [user, mode, navigate, nextPath]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setErrorMsg(null);
    setInfoMsg(null);
    setDevTokenHint(null);
    setParams({ mode: next });
  };

  const handleGoogle = async () => {
    setErrorMsg(null);
    if (!isFirebaseClientConfigured || !authConfig.firebaseReady) {
      setErrorMsg(
        'Google Sign-In requires Firebase OAuth credentials (VITE_FIREBASE_* and FIREBASE_* in .env). Please use email & password right now or configure Firebase per docs/INSTALLATION.md.',
      );
      return;
    }
    setGoogleBusy(true);
    try {
      const res = await signInWithGoogle();
      if (res === 'signed_in') {
        toast.success('Signed in with Google.');
        navigate(nextPath, { replace: true });
      } else if (res === 'cancelled') {
        toast.info('Google sign-in was cancelled.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google authentication failed.');
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setDevTokenHint(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        await login(email, password);
        toast.success('Welcome back to QURVANTA!');
        navigate(nextPath, { replace: true });
      } else if (mode === 'register') {
        const res = await register({ email, password, displayName, role, preferredLanguage });
        if (res.devVerificationToken) {
          toast.success('Account created! Verification token generated in local dry-run mode.');
          if (res.verificationRequired) {
            setDevTokenHint(res.devVerificationToken);
            setTokenInput(res.devVerificationToken);
            setMode('verify');
            return;
          }
        } else {
          toast.success('Account created! Please check your email to verify your address.');
        }
        navigate(role === 'parent' ? '/parent' : '/dashboard', { replace: true });
      } else if (mode === 'setup-admin') {
        await setupFirstAdmin({ email, password, displayName });
        toast.success('Initial Super Admin account created and setup locked.');
        navigate('/admin', { replace: true });
      } else if (mode === 'forgot') {
        const res = await forgotPassword(email);
        setInfoMsg(res.message);
        if (res.devResetToken) {
          setDevTokenHint(res.devResetToken);
          setTokenInput(res.devResetToken);
        }
      } else if (mode === 'reset') {
        await resetPassword(tokenInput.trim(), password);
        toast.success('Password updated! Sign in with your new password.');
        setPassword('');
        switchMode('login');
      } else if (mode === 'verify') {
        await verifyEmail(tokenInput.trim());
        toast.success('Email address verified!');
        navigate(user ? '/dashboard' : '/auth?mode=login', { replace: true });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Operation failed. Please check your input.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg-canvas)] px-4 py-10">
      <div className="w-full max-w-md space-y-5">
        <div className="flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" /> {t.nav.home}
          </Link>
          <Badge tone={authConfig.firebaseReady ? 'emerald' : 'gold'}>
            {authConfig.firebaseReady ? 'Firebase Auth' : 'Local Auth Mode'}
          </Badge>
        </div>

        <Card padding="p-6 sm:p-8" className="space-y-6">
          <div className="flex flex-col items-center text-center">
            <BrandLogo size="lg" showTagline />
            <h1 className="mt-5 text-xl font-bold">
              {mode === 'login' && t.auth.welcomeBack}
              {mode === 'register' && t.auth.createAccount}
              {mode === 'forgot' && t.auth.forgotTitle}
              {mode === 'reset' && t.auth.resetTitle}
              {mode === 'verify' && t.auth.verifyTitle}
              {mode === 'setup-admin' && t.auth.setupAdminTitle}
            </h1>
            {mode === 'setup-admin' && (
              <p className="mt-1.5 text-xs text-[var(--text-secondary)]">{t.auth.setupAdminNote}</p>
            )}
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200">
              {errorMsg}
            </div>
          )}
          {infoMsg && (
            <div className="rounded-xl border border-emerald-600/30 bg-emerald-600/10 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200">
              {infoMsg}
            </div>
          )}
          {devTokenHint && (
            <div className="rounded-xl border border-[#c89b3c]/40 bg-[#c89b3c]/10 p-3 text-xs">
              <div className="font-semibold text-[#7a5a14] dark:text-[#ecd088]">
                Local Console Email Token (Dev Mode):
              </div>
              <code className="mt-1 block break-all rounded bg-black/5 px-2 py-1 text-[11px] dark:bg-white/10">
                {devTokenHint}
              </code>
              {mode === 'forgot' && (
                <button
                  type="button"
                  onClick={() => setMode('reset')}
                  className="mt-2 font-semibold text-[#063b2b] underline dark:text-[#e5c169]"
                >
                  Continue to enter new password →
                </button>
              )}
            </div>
          )}

          {(mode === 'login' || mode === 'register') && (
            <>
              <button
                type="button"
                onClick={handleGoogle}
                disabled={googleBusy}
                className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-[#d6ccba] bg-white px-4 py-2.5 text-sm font-medium text-[#12211c] shadow-xs transition-colors hover:bg-[#f8f5ee] dark:border-[#244a3d] dark:bg-[#0f261e] dark:text-[#f2ede2] dark:hover:bg-[#16352a]"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                  />
                </svg>
                {googleBusy ? 'Connecting...' : t.auth.continueGoogle}
              </button>

              <div className="relative flex items-center justify-center">
                <div className="h-px w-full bg-[var(--border-subtle)]" />
                <span className="absolute bg-[var(--bg-surface)] px-3 text-[11px] text-[var(--text-secondary)]">
                  {t.auth.orDivider}
                </span>
              </div>
            </>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {(mode === 'register' || mode === 'setup-admin') && (
              <div>
                <label className="mb-1 block text-xs font-medium">{t.auth.displayName}</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g., Amina Rahman"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm focus:border-[#0b6b4f] focus:outline-none"
                />
              </div>
            )}

            {(mode === 'login' || mode === 'register' || mode === 'forgot' || mode === 'setup-admin') && (
              <div>
                <label className="mb-1 block text-xs font-medium">{t.auth.email}</label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm focus:border-[#0b6b4f] focus:outline-none"
                />
              </div>
            )}

            {(mode === 'verify' || mode === 'reset') && (
              <div>
                <label className="mb-1 block text-xs font-medium">Token</label>
                <input
                  type="text"
                  required
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="Paste verification or reset token"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 font-mono text-xs focus:border-[#0b6b4f] focus:outline-none"
                />
              </div>
            )}

            {(mode === 'login' || mode === 'register' || mode === 'reset' || mode === 'setup-admin') && (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium">
                    {mode === 'reset' ? t.auth.newPassword : t.auth.password}
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="inline-flex min-h-6 items-center py-1 text-xs font-medium text-[#0b6b4f] hover:underline dark:text-[#e5c169] xl:min-h-0 xl:py-0"
                    >
                      {t.auth.forgotLink}
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  required
                  minLength={mode === 'login' ? 1 : 8}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'login' ? '••••••••' : 'Minimum 8 characters'}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm focus:border-[#0b6b4f] focus:outline-none"
                />
              </div>
            )}

            {mode === 'register' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium">{t.auth.accountType}</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as 'student' | 'parent')}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                  >
                    <option value="student">{t.auth.student}</option>
                    <option value="parent">{t.auth.parent}</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">{t.auth.preferredLanguage}</label>
                  <select
                    value={preferredLanguage}
                    onChange={(e) => setPreferredLanguage(e.target.value as SupportedLanguage)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                  >
                    {languages.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.native}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <Button type="submit" loading={submitting} size="lg" className="w-full">
              {mode === 'login' && (
                <>
                  <Mail className="h-4 w-4" /> {t.auth.signInBtn}
                </>
              )}
              {mode === 'register' && (
                <>
                  <UserPlus className="h-4 w-4" /> {t.auth.registerBtn}
                </>
              )}
              {mode === 'setup-admin' && (
                <>
                  <ShieldCheck className="h-4 w-4" /> Create Super Admin
                </>
              )}
              {mode === 'forgot' && (
                <>
                  <KeyRound className="h-4 w-4" /> {t.auth.sendResetBtn}
                </>
              )}
              {mode === 'reset' && (
                <>
                  <KeyRound className="h-4 w-4" /> {t.auth.resetBtn}
                </>
              )}
              {mode === 'verify' && (
                <>
                  <CheckCircle2 className="h-4 w-4" /> {t.auth.verifyBtn}
                </>
              )}
            </Button>
          </form>

          <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4 text-center text-xs text-[var(--text-secondary)]">
            {mode === 'login' ? (
              <p>
                {t.auth.noAccount}{' '}
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="inline-flex min-h-6 items-center py-1 font-semibold text-[#063b2b] hover:underline dark:text-[#e5c169] xl:min-h-0 xl:py-0"
                >
                  {t.auth.registerBtn}
                </button>
              </p>
            ) : (
              <p>
                {t.auth.hasAccount}{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="inline-flex min-h-6 items-center py-1 font-semibold text-[#063b2b] hover:underline dark:text-[#e5c169] xl:min-h-0 xl:py-0"
                >
                  {t.auth.backToLogin}
                </button>
              </p>
            )}

            {authConfig.setupFirstAdminAvailable && mode !== 'setup-admin' && (
              <p>
                <button
                  type="button"
                  onClick={() => switchMode('setup-admin')}
                  className="inline-flex min-h-6 items-center gap-1 py-1 font-medium text-[#8d6a1a] hover:underline dark:text-[#e5c169] xl:min-h-0 xl:py-0"
                >
                  <ShieldCheck className="h-3.5 w-3.5" /> First-time server? Initialize Super Admin
                </button>
              </p>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
