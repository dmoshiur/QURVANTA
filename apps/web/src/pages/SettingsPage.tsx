import React, { useState } from 'react';
import { CheckCircle2, Mail, Moon, Settings, ShieldCheck, Sun, Monitor } from 'lucide-react';
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '@qurvanta/shared';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useToast } from '../contexts/ToastContext';
import { useI18n } from '../i18n';
import { api } from '../lib/api';
import { Badge, Button, Card } from '../components/ui/Primitives';

const LANG_NAMES: Record<SupportedLanguage, string> = {
  bn: 'বাংলা (Bengali)',
  en: 'English',
  zh: '简体中文 (Chinese)',
  ja: '日本語 (Japanese)',
  hi: 'हिन्दी (Hindi)',
  tr: 'Türkçe (Turkish)',
};

export default function SettingsPage() {
  const { user, profile, updateProfile, resendVerification } = useAuth();
  const { language, setLanguage, t } = useI18n();
  const { mode, setMode } = useTheme();
  const toast = useToast();

  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [preferredLanguage, setPreferredLanguage] = useState<SupportedLanguage>(
    profile?.preferredLanguage || language,
  );
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(profile?.dailyGoalMinutes || 15);
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateProfile({
        displayName: displayName.trim(),
        preferredLanguage,
        dailyGoalMinutes,
        theme: mode,
      });
      setLanguage(preferredLanguage);
      toast.success('Account preferences saved.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update preferences.');
    } finally {
      setSaving(false);
    }
  };

  const triggerPasswordReset = async () => {
    if (!user?.email) return;
    try {
      await api.post('/api/auth/forgot-password', { email: user.email });
      toast.success('Password reset instructions sent (check your inbox or Admin Email Logs).');
    } catch {
      toast.error('Unable to request password reset.');
    }
  };

  if (!user) return null;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Badge tone="gold">
          <Settings className="h-3 w-3" /> ACCOUNT &amp; PREFERENCES
        </Badge>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{t.nav.settings}</h1>
      </div>

      <Card>
        <form onSubmit={handleSave} className="space-y-4">
          <h2 className="text-base font-semibold">Profile &amp; Study Goal</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Display Name</label>
              <input
                type="text"
                required
                minLength={2}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Role (Server-Enforced)</label>
              <div className="flex h-[38px] items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 text-sm capitalize">
                <ShieldCheck className="mr-2 h-4 w-4 text-[#0b6b4f]" />
                {user.role.replace('_', ' ')}
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Preferred Language</label>
              <select
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value as SupportedLanguage)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm"
              >
                {SUPPORTED_LANGUAGES.map((code) => (
                  <option key={code} value={code}>
                    {LANG_NAMES[code]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">
                Daily Learning Goal ({dailyGoalMinutes} min)
              </label>
              <input
                type="range"
                min={5}
                max={120}
                step={5}
                value={dailyGoalMinutes}
                onChange={(e) => setDailyGoalMinutes(Number(e.target.value))}
                className="mt-2.5 w-full accent-[#063b2b]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium">Appearance Theme</label>
            <div className="grid grid-cols-3 gap-2.5">
              {(
                [
                  ['light', 'Light Ivory', Sun],
                  ['dark', 'Night Emerald', Moon],
                  ['system', 'System Auto', Monitor],
                ] as const
              ).map(([val, lbl, Icon]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setMode(val)}
                  className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-medium ${
                    mode === val
                      ? 'border-[#063b2b] bg-[#063b2b] text-white dark:bg-[#0d6f52]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" /> {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" loading={saving}>
              {t.common.save}
            </Button>
          </div>
        </form>
      </Card>

      <Card className="space-y-4">
        <h2 className="text-base font-semibold">Security &amp; Email Verification</h2>
        <div className="surface-subtle flex flex-wrap items-center justify-between gap-3 rounded-xl p-3.5">
          <div>
            <div className="text-sm font-medium">{user.email}</div>
            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
              {user.emailVerified ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Email verified
                </>
              ) : (
                <>
                  <Mail className="h-3.5 w-3.5 text-amber-600" /> Not verified yet
                </>
              )}
              <span>&bull; Provider: {user.authProvider}</span>
            </div>
          </div>
          {!user.emailVerified && (
            <Button
              size="xs"
              variant="secondary"
              onClick={async () => {
                await resendVerification();
                toast.success('Verification email sent.');
              }}
            >
              Resend Verification
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-[var(--text-secondary)]">
            Need to rotate your password? Send a secure time-limited reset link to your email.
          </div>
          <Button size="xs" variant="outline" onClick={() => void triggerPasswordReset()}>
            Send Password Reset Link
          </Button>
        </div>
      </Card>
    </div>
  );
}
