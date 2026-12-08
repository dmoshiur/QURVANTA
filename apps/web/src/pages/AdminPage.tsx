import React, { useEffect, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  BookMarked,
  BookOpen,
  CheckCircle2,
  Database,
  Download,
  FileText,
  Globe,
  GraduationCap,
  HardDrive,
  HelpCircle,
  KeyRound,
  Languages,
  Mail,
  Plus,
  Send,
  Server,
  Settings,
  Shield,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Volume2,
} from 'lucide-react';
import type {
  AlphabetLetterEntity,
  AudioAssetEntity,
  AuditLogEntity,
  CourseEntity,
  EmailLogEntity,
  LanguageEntity,
  LessonEntity,
  LevelEntity,
  QuizEntity,
  QuranSurahEntity,
  QuranTranslationEntity,
  SafeUser,
  TajweedRuleEntity,
  UserRole,
} from '@qurvanta/shared';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useI18n } from '../i18n';
import { api, getStoredToken } from '../lib/api';
import {
  Badge,
  Button,
  Card,
  Modal,
  StatCard,
  VerificationBadge,
  formatBytes,
} from '../components/ui/Primitives';

type AdminModuleId =
  | 'analytics'
  | 'users'
  | 'teachers'
  | 'languages'
  | 'courses'
  | 'lessons'
  | 'alphabet'
  | 'quran'
  | 'audio'
  | 'translations'
  | 'tajweed'
  | 'quizzes'
  | 'progress'
  | 'storage'
  | 'email'
  | 'smtp'
  | 'resend'
  | 'settings'
  | 'audit';

const MODULES: Array<{ id: AdminModuleId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'analytics', label: '1. Analytics', icon: BarChart3 },
  { id: 'users', label: '2. Users', icon: Users },
  { id: 'teachers', label: '3. Teachers', icon: GraduationCap },
  { id: 'languages', label: '4. Languages', icon: Globe },
  { id: 'courses', label: '5. Courses', icon: BookOpen },
  { id: 'lessons', label: '6. Lessons', icon: FileText },
  { id: 'alphabet', label: '7. Alphabet', icon: Sparkles },
  { id: 'quran', label: '8. Quran Content', icon: BookMarked },
  { id: 'audio', label: '9. Audio Assets', icon: Volume2 },
  { id: 'translations', label: '10. Translations', icon: Languages },
  { id: 'tajweed', label: '11. Tajweed', icon: Award },
  { id: 'quizzes', label: '12. Quizzes', icon: HelpCircle },
  { id: 'progress', label: '13. Progress Reports', icon: Activity },
  { id: 'storage', label: '14. Storage Gateway', icon: HardDrive },
  { id: 'email', label: '15. Email Config & Logs', icon: Mail },
  { id: 'smtp', label: '16. SMTP Config', icon: Server },
  { id: 'resend', label: '17. Resend API', icon: KeyRound },
  { id: 'settings', label: '18. System Settings', icon: Settings },
  { id: 'audit', label: '19. Audit Logs', icon: Shield },
];

interface AdminUserRow extends SafeUser {
  xp: number;
  streakDays: number;
  currentLevelNumber: number;
}

interface ProgressRow {
  userId: string;
  displayName: string;
  email: string;
  role: string;
  currentLevelNumber: number;
  xp: number;
  streakDays: number;
  completedLessons: number;
  totalLessons: number;
  completionPercent: number;
  quizAttempts: number;
  avgQuizScore: number;
  totalMinutesStudied: number;
}

interface SanitizedEmailConfig {
  provider: 'resend' | 'smtp' | 'console';
  fromName: string;
  fromAddress: string;
  verificationRequired: boolean;
  hasResendApiKey: boolean;
  resendApiKeyMasked?: string;
  smtpHost?: string;
  smtpPort?: number;
  smtpEncryption?: 'tls' | 'starttls' | 'none';
  smtpUsername?: string;
  hasSmtpPassword: boolean;
}

interface SanitizedStorageConfig {
  provider: 'local' | 'custom_gateway' | 'firebase';
  fallbackProvider: 'local' | 'firebase';
  customGatewayBaseUrl?: string;
  hasCustomGatewayApiKey: boolean;
  customGatewayAuthHeader?: string;
  customGatewayAuthScheme?: string;
  customGatewayUploadPath?: string;
  customGatewayDownloadPath?: string;
  customGatewayDeletePath?: string;
  customGatewayMetadataPath?: string;
  customGatewayHealthPath?: string;
  customGatewayTimeoutMs?: number;
}

export default function AdminPage() {
  const { user: currentUser } = useAuth();
  const { loc, t } = useI18n();
  const toast = useToast();

  const [mod, setMod] = useState<AdminModuleId>('analytics');
  const [analytics, setAnalytics] = useState<{ kpis: Record<string, number | Record<string, number>>; dataStoreMode: string } | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [languages, setLanguages] = useState<LanguageEntity[]>([]);
  const [courses, setCourses] = useState<CourseEntity[]>([]);
  const [levels, setLevels] = useState<LevelEntity[]>([]);
  const [lessons, setLessons] = useState<LessonEntity[]>([]);
  const [alphabet, setAlphabet] = useState<AlphabetLetterEntity[]>([]);
  const [surahs, setSurahs] = useState<QuranSurahEntity[]>([]);
  const [translations, setTranslations] = useState<QuranTranslationEntity[]>([]);
  const [audioAssets, setAudioAssets] = useState<AudioAssetEntity[]>([]);
  const [tajweed, setTajweed] = useState<TajweedRuleEntity[]>([]);
  const [quizzes, setQuizzes] = useState<QuizEntity[]>([]);
  const [progressRows, setProgressRows] = useState<ProgressRow[]>([]);
  const [emailConfig, setEmailConfig] = useState<SanitizedEmailConfig | null>(null);
  const [emailLogs, setEmailLogs] = useState<EmailLogEntity[]>([]);
  const [storageConfig, setStorageConfig] = useState<SanitizedStorageConfig | null>(null);
  const [storageHealth, setStorageHealth] = useState<Record<string, unknown> | null>(null);
  const [settings, setSettings] = useState<Record<string, unknown>>({});
  const [auditLogs, setAuditLogs] = useState<AuditLogEntity[]>([]);

  // Create user modal
  const [openCreateUser, setOpenCreateUser] = useState(false);
  const [nuName, setNuName] = useState('');
  const [nuEmail, setNuEmail] = useState('');
  const [nuPass, setNuPass] = useState('');
  const [nuRole, setNuRole] = useState<UserRole>('teacher');

  // Create lesson modal
  const [openCreateLesson, setOpenCreateLesson] = useState(false);
  const [nlLevelId, setNlLevelId] = useState('');
  const [nlTitle, setNlTitle] = useState('');
  const [nlSummary, setNlSummary] = useState('');

  // Upload audio form
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioTitle, setAudioTitle] = useState('');
  const [audioReciter, setAudioReciter] = useState('');
  const [audioLicense, setAudioLicense] = useState('CC-BY-4.0 / Licensed Recitation');
  const [audioType, setAudioType] = useState<'letter' | 'word' | 'verse' | 'surah'>('verse');
  const [uploadingAudio, setUploadingAudio] = useState(false);

  // Email draft secrets (never prefilled from server!)
  const [resendKeyInput, setResendKeyInput] = useState('');
  const [smtpPassInput, setSmtpPassInput] = useState('');
  const [testEmailTo, setTestEmailTo] = useState(currentUser?.email || '');
  const [testTemplate, setTestTemplate] = useState<'welcome' | 'verification' | 'password_reset' | 'reminder' | 'custom'>('custom');

  // Storage secret draft
  const [gwApiKeyInput, setGwApiKeyInput] = useState('');

  const [saving, setSaving] = useState(false);

  const loadModule = async (id: AdminModuleId) => {
    try {
      if (id === 'analytics') {
        const res = await api.get<{ kpis: Record<string, number | Record<string, number>>; dataStoreMode: string }>('/api/admin/analytics');
        setAnalytics(res);
      } else if (id === 'users' || id === 'teachers') {
        const q = id === 'teachers' ? '?role=teacher' : userSearch ? `?q=${encodeURIComponent(userSearch)}` : '';
        const res = await api.get<{ items: AdminUserRow[] }>(`/api/admin/users${q}`);
        setUsers(res.items);
      } else if (id === 'languages') {
        const res = await api.get<{ languages: LanguageEntity[] }>('/api/admin/languages');
        setLanguages(res.languages);
      } else if (id === 'courses' || id === 'lessons') {
        const res = await api.get<{ courses: CourseEntity[]; levels: LevelEntity[]; lessons: LessonEntity[] }>('/api/admin/content/overview');
        setCourses(res.courses);
        setLevels(res.levels);
        setLessons(res.lessons);
        if (!nlLevelId && res.levels[0]) setNlLevelId(res.levels[0].id);
      } else if (id === 'alphabet') {
        const res = await api.get<{ letters: AlphabetLetterEntity[] }>('/api/curriculum/alphabet');
        setAlphabet(res.letters);
      } else if (id === 'quran' || id === 'translations') {
        const res = await api.get<{ surahs: QuranSurahEntity[]; translations: QuranTranslationEntity[] }>('/api/quran/surahs');
        setSurahs(res.surahs);
        setTranslations(res.translations);
      } else if (id === 'audio') {
        const res = await api.get<{ assets: AudioAssetEntity[] }>('/api/audio');
        setAudioAssets(res.assets || []);
      } else if (id === 'tajweed') {
        const res = await api.get<{ rules: TajweedRuleEntity[] }>('/api/curriculum/tajweed');
        setTajweed(res.rules);
      } else if (id === 'quizzes') {
        const res = await api.get<{ quizzes: QuizEntity[] }>('/api/quizzes');
        setQuizzes(res.quizzes);
      } else if (id === 'progress') {
        const res = await api.get<{ rows: ProgressRow[] }>('/api/admin/progress');
        setProgressRows(res.rows);
      } else if (id === 'storage') {
        const res = await api.get<{ config: SanitizedStorageConfig; health: Record<string, unknown> }>('/api/admin/storage');
        setStorageConfig(res.config);
        setStorageHealth(res.health);
      } else if (id === 'email' || id === 'smtp' || id === 'resend') {
        const [cfg, logs] = await Promise.all([
          api.get<{ config: SanitizedEmailConfig }>('/api/admin/email/config'),
          api.get<{ items: EmailLogEntity[] }>('/api/admin/email/logs'),
        ]);
        setEmailConfig(cfg.config);
        setEmailLogs(logs.items);
      } else if (id === 'settings') {
        const res = await api.get<{ settings: Record<string, unknown> }>('/api/admin/settings');
        setSettings(res.settings);
      } else if (id === 'audit') {
        const res = await api.get<{ items: AuditLogEntity[] }>('/api/admin/audit-logs');
        setAuditLogs(res.items);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load admin module.');
    }
  };

  useEffect(() => {
    void loadModule(mod);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mod]);

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/api/admin/users', {
        displayName: nuName.trim(),
        email: nuEmail.trim(),
        password: nuPass,
        role: nuRole,
      });
      toast.success(`Created ${nuRole} account for ${nuEmail}.`);
      setOpenCreateUser(false);
      setNuName('');
      setNuEmail('');
      setNuPass('');
      await loadModule(mod);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not create user.');
    } finally {
      setSaving(false);
    }
  };

  const updateUserRole = async (id: string, role: UserRole) => {
    try {
      await api.patch(`/api/admin/users/${id}`, { role });
      toast.success(`Updated role to ${role}.`);
      await loadModule(mod);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Role update failed.');
    }
  };

  const toggleUserStatus = async (u: AdminUserRow) => {
    const next = u.status === 'active' ? 'suspended' : 'active';
    try {
      await api.patch(`/api/admin/users/${u.id}`, { status: next });
      toast.info(`User ${u.email} is now ${next}.`);
      await loadModule(mod);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const createLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nlLevelId || !nlTitle.trim()) return;
    setSaving(true);
    try {
      await api.post('/api/admin/lessons', {
        levelId: nlLevelId,
        title: { en: nlTitle.trim(), bn: nlTitle.trim(), zh: nlTitle.trim(), ja: nlTitle.trim(), hi: nlTitle.trim(), tr: nlTitle.trim() },
        summary: { en: nlSummary.trim() || 'New lesson summary.', bn: nlSummary.trim() || 'New lesson summary.', zh: nlSummary.trim() || 'New lesson summary.', ja: nlSummary.trim() || 'New lesson summary.', hi: nlSummary.trim() || 'New lesson summary.', tr: nlSummary.trim() || 'New lesson summary.' },
        published: false,
      });
      toast.success('Lesson created (draft).');
      setOpenCreateLesson(false);
      setNlTitle('');
      setNlSummary('');
      await loadModule('lessons');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lesson creation failed.');
    } finally {
      setSaving(false);
    }
  };

  const uploadAudio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!audioFile || !audioTitle.trim() || !audioLicense.trim()) return;
    setUploadingAudio(true);
    try {
      const fd = new FormData();
      fd.append('file', audioFile);
      fd.append('title', audioTitle.trim());
      fd.append('audioType', audioType);
      fd.append('reciterName', audioReciter.trim() || 'Qualified Qari');
      fd.append('license', audioLicense.trim());
      await api.upload('/api/audio/upload', fd);
      toast.success('Verified audio asset uploaded to configured storage adapter.');
      setAudioFile(null);
      setAudioTitle('');
      await loadModule('audio');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Audio upload failed.');
    } finally {
      setUploadingAudio(false);
    }
  };

  const saveEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailConfig) return;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        provider: emailConfig.provider,
        fromName: emailConfig.fromName,
        fromAddress: emailConfig.fromAddress,
        verificationRequired: emailConfig.verificationRequired,
        smtpHost: emailConfig.smtpHost,
        smtpPort: Number(emailConfig.smtpPort || 587),
        smtpEncryption: emailConfig.smtpEncryption || 'starttls',
        smtpUsername: emailConfig.smtpUsername,
      };
      if (resendKeyInput.trim()) payload.resendApiKey = resendKeyInput.trim();
      if (smtpPassInput.trim()) payload.smtpPassword = smtpPassInput.trim();
      const res = await api.put<{ config: SanitizedEmailConfig }>('/api/admin/email/config', payload);
      setEmailConfig(res.config);
      setResendKeyInput('');
      setSmtpPassInput('');
      toast.success('Email configuration encrypted (AES-256-GCM) and saved.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save email config.');
    } finally {
      setSaving(false);
    }
  };

  const sendTestEmail = async () => {
    if (!testEmailTo.trim()) return;
    setSaving(true);
    try {
      const res = await api.post<{ result: { status: string; provider: string; errorMessage?: string } }>(
        '/api/admin/email/test',
        { to: testEmailTo.trim(), template: testTemplate },
      );
      toast.success(`Test email (${res.result.provider}): ${res.result.status}`);
      await loadModule('email');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Test email failed.');
    } finally {
      setSaving(false);
    }
  };

  const saveStorage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storageConfig) return;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        provider: storageConfig.provider,
        fallbackProvider: storageConfig.fallbackProvider,
        customGatewayBaseUrl: storageConfig.customGatewayBaseUrl || '',
        customGatewayAuthHeader: storageConfig.customGatewayAuthHeader || 'Authorization',
        customGatewayAuthScheme: storageConfig.customGatewayAuthScheme || 'Bearer',
        customGatewayUploadPath: storageConfig.customGatewayUploadPath || '',
        customGatewayDownloadPath: storageConfig.customGatewayDownloadPath || '',
        customGatewayDeletePath: storageConfig.customGatewayDeletePath || '',
        customGatewayMetadataPath: storageConfig.customGatewayMetadataPath || '',
        customGatewayHealthPath: storageConfig.customGatewayHealthPath || '',
        customGatewayTimeoutMs: Number(storageConfig.customGatewayTimeoutMs || 15000),
      };
      if (gwApiKeyInput.trim()) payload.customGatewayApiKey = gwApiKeyInput.trim();
      const res = await api.put<{ config: SanitizedStorageConfig; health: Record<string, unknown> }>(
        '/api/admin/storage',
        payload,
      );
      setStorageConfig(res.config);
      setStorageHealth(res.health);
      setGwApiKeyInput('');
      toast.success('Storage gateway configuration saved (API keys AES-256-GCM encrypted).');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save storage config.');
    } finally {
      setSaving(false);
    }
  };

  const downloadBackup = async () => {
    try {
      const token = getStoredToken();
      const res = await fetch('/api/admin/backup/export', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Backup export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `qurvanta-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Redacted database backup downloaded.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Backup failed.');
    }
  };

  const k = analytics?.kpis;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Badge tone="gold">
            <Shield className="h-3 w-3" /> 19-MODULE ADMIN CONTROL PANEL
          </Badge>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight sm:text-3xl">
            QURVANTA Administration
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Role-enforced backend APIs &bull; AES-256-GCM encrypted provider secrets &bull; Full audit trail
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => void downloadBackup()}>
          <Download className="h-3.5 w-3.5" /> Export Backup JSON
        </Button>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* 19-module sidebar menu */}
        <Card padding="p-2" className="h-fit lg:sticky lg:top-20 lg:col-span-3">
          <div className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
            {MODULES.map((m) => {
              const Icon = m.icon;
              const active = mod === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMod(m.id)}
                  className={`flex shrink-0 items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                    active
                      ? 'bg-[#063b2b] text-[#f8f5ee] dark:bg-[#0d6f52]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-[#e5c169]' : ''}`} />
                  <span className="truncate">{m.label}</span>
                </button>
              );
            })}
          </div>
        </Card>

        {/* Active Module Content */}
        <div className="space-y-4 lg:col-span-9">
          {/* 1. ANALYTICS */}
          {mod === 'analytics' && k && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <StatCard label="Total Users" value={Number(k.totalUsers || 0)} sub={`${k.activeUsers} active`} icon={<Users className="h-5 w-5" />} />
                <StatCard label="Lessons Published" value={`${k.publishedLessons}/${k.totalLessons}`} sub={`${k.levelsCount} levels`} icon={<BookOpen className="h-5 w-5" />} />
                <StatCard label="Quiz Attempts" value={Number(k.quizAttemptsCount || 0)} sub={`${k.avgQuizScore}% avg`} icon={<HelpCircle className="h-5 w-5" />} />
                <StatCard label="Pending Recitations" value={Number(k.pendingSubmissions || 0)} sub={`${k.recitationSubmissionsCount} total`} icon={<Activity className="h-5 w-5" />} />
                <StatCard label="Full Surahs Loaded" value={`${k.fullSurahsLoaded}/114`} sub={`${k.totalVersesLoaded} verses`} icon={<BookMarked className="h-5 w-5" />} accent="gold" />
                <StatCard label="Audio Assets" value={Number(k.audioAssetsCount || 0)} sub="Verified uploads" icon={<Volume2 className="h-5 w-5" />} />
                <StatCard label="Scholar Review Queue" value={Number(k.pendingScholarReview || 0)} sub="Tajweed / lessons" icon={<Award className="h-5 w-5" />} accent="gold" />
                <StatCard label="Emails Sent / Dry" value={`${k.emailsSent} / ${k.emailsDryRun}`} sub={`${k.emailsFailed} failed`} icon={<Mail className="h-5 w-5" />} />
              </div>
              <Card>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <strong>Active DataStore:</strong>{' '}
                    <Badge tone="emerald">{analytics.dataStoreMode}</Badge>
                  </div>
                  <div className="text-[var(--text-secondary)]">
                    Roles: {JSON.stringify(k.roleBreakdown)}
                  </div>
                </div>
              </Card>
            </div>
          )}

          {/* 2 & 3. USERS & TEACHERS */}
          {(mod === 'users' || mod === 'teachers') && (
            <Card className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-semibold">
                  {mod === 'teachers' ? 'Teacher Accounts' : 'User Management & RBAC'} ({users.length})
                </h2>
                <div className="flex flex-wrap gap-2">
                  {mod === 'users' && (
                    <input
                      type="search"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && void loadModule('users')}
                      placeholder="Filter name or email..."
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs"
                    />
                  )}
                  <Button
                    size="xs"
                    onClick={() => {
                      setNuRole(mod === 'teachers' ? 'teacher' : 'student');
                      setOpenCreateUser(true);
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" /> Add {mod === 'teachers' ? 'Teacher' : 'User'}
                  </Button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                    <tr>
                      <th className="py-2 pr-3">User</th>
                      <th className="py-2 pr-3">Role</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">XP / Streak</th>
                      <th className="py-2">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {users.map((u) => (
                      <tr key={u.id}>
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold">{u.displayName}</div>
                          <div className="text-[11px] text-[var(--text-secondary)]">{u.email}</div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <select
                            value={u.role}
                            disabled={u.id === currentUser?.id}
                            onChange={(e) => void updateUserRole(u.id, e.target.value as UserRole)}
                            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-xs"
                          >
                            {(['student', 'parent', 'teacher', 'admin', 'super_admin'] as const).map((r) => (
                              <option
                                key={r}
                                value={r}
                                disabled={r === 'super_admin' && currentUser?.role !== 'super_admin'}
                              >
                                {r}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 pr-3">
                          <Badge tone={u.status === 'active' ? 'emerald' : 'rose'}>{u.status}</Badge>
                        </td>
                        <td className="py-2.5 pr-3">
                          {u.xp} XP / {u.streakDays}d
                        </td>
                        <td className="py-2.5">
                          {u.id !== currentUser?.id && (
                            <Button size="xs" variant="ghost" onClick={() => void toggleUserStatus(u)}>
                              {u.status === 'active' ? 'Suspend' : 'Activate'}
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* 4. LANGUAGES */}
          {mod === 'languages' && (
            <Card className="space-y-3">
              <h2 className="text-base font-semibold">Supported UI &amp; Translation Languages (6)</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {languages.map((lang) => (
                  <div key={lang.id} className="surface-subtle flex items-center justify-between gap-3 rounded-xl p-3.5">
                    <div>
                      <div className="flex items-center gap-2 text-sm font-semibold">
                        <span>{lang.nameNative}</span>
                        <Badge tone="neutral">{lang.code.toUpperCase()}</Badge>
                        {lang.isDefault && <Badge tone="gold">Default</Badge>}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                        {lang.translationSource} &bull; {lang.completionPercent}%
                      </div>
                    </div>
                    <Button
                      size="xs"
                      variant={lang.enabled ? 'secondary' : 'outline'}
                      onClick={async () => {
                        await api.patch(`/api/admin/languages/${lang.id}`, { enabled: !lang.enabled });
                        toast.success(`${lang.nameEnglish} ${!lang.enabled ? 'enabled' : 'disabled'}.`);
                        await loadModule('languages');
                      }}
                    >
                      {lang.enabled ? 'Enabled' : 'Disabled'}
                    </Button>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* 5. COURSES */}
          {mod === 'courses' && (
            <Card className="space-y-4">
              <h2 className="text-base font-semibold">Courses &amp; 8 Curriculum Levels</h2>
              {courses.map((c) => (
                <div key={c.id} className="rounded-2xl border border-[#c89b3c]/35 bg-[#063b2b]/5 p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold">{loc(c.title)}</h3>
                    <Badge tone={c.published ? 'emerald' : 'amber'}>
                      {c.published ? 'Published' : 'Draft'}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">{loc(c.description)}</p>
                </div>
              ))}
              <div className="grid gap-2.5 sm:grid-cols-2">
                {levels.map((lv) => (
                  <div key={lv.id} className="surface-subtle flex items-center justify-between rounded-xl p-3 text-xs">
                    <div>
                      <span className="font-bold text-[#8d6a1a] dark:text-[#e5c169]">
                        L{String(lv.number).padStart(2, '0')}
                      </span>{' '}
                      <span className="font-semibold">{loc(lv.title)}</span>
                    </div>
                    <Badge tone="neutral">{lv.estimatedMinutes}m</Badge>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* 6. LESSONS */}
          {mod === 'lessons' && (
            <Card className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold">Lesson Management ({lessons.length})</h2>
                <Button size="xs" onClick={() => setOpenCreateLesson(true)}>
                  <Plus className="h-3.5 w-3.5" /> New Lesson
                </Button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                    <tr>
                      <th className="py-2 pr-3">Level</th>
                      <th className="py-2 pr-3">Title</th>
                      <th className="py-2 pr-3">Verification</th>
                      <th className="py-2 pr-3">Published</th>
                      <th className="py-2">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {lessons.map((ls) => (
                      <tr key={ls.id}>
                        <td className="py-2 pr-3 font-semibold">L{String(ls.levelNumber).padStart(2, '0')}</td>
                        <td className="py-2 pr-3 font-medium">{loc(ls.title)}</td>
                        <td className="py-2 pr-3">
                          <VerificationBadge status={ls.verificationStatus} labels={t.lesson} />
                        </td>
                        <td className="py-2 pr-3">
                          <Button
                            size="xs"
                            variant={ls.published ? 'secondary' : 'outline'}
                            onClick={async () => {
                              await api.patch(`/api/admin/lessons/${ls.id}`, { published: !ls.published });
                              await loadModule('lessons');
                            }}
                          >
                            {ls.published ? 'Live' : 'Draft'}
                          </Button>
                        </td>
                        <td className="py-2">
                          <Button
                            size="xs"
                            variant="ghost"
                            onClick={async () => {
                              if (!window.confirm(`Delete "${loc(ls.title)}"?`)) return;
                              await api.delete(`/api/admin/lessons/${ls.id}`);
                              toast.info('Lesson removed.');
                              await loadModule('lessons');
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* 7. ALPHABET */}
          {mod === 'alphabet' && (
            <Card className="space-y-3">
              <h2 className="text-base font-semibold">Arabic Alphabet Catalog ({alphabet.length} letters)</h2>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {alphabet.map((a) => (
                  <div key={a.id} className="surface-subtle rounded-xl p-3 text-center">
                    <div className="font-arabic-compact text-3xl">{a.arabic}</div>
                    <div className="text-xs font-semibold">{a.nameTranslit} ({a.phonetic})</div>
                    <div className="text-[10px] text-[var(--text-secondary)]">{a.makhrajCategory}</div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* 8. QURAN CONTENT */}
          {mod === 'quran' && (
            <Card className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold">Authentic Quran Catalog (114 Surahs)</h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Never AI-generated. Run <code>node scripts/extract-quran-data.mjs --all</code> to import all 6,236 verified Uthmani verses from QuranEnc/Tanzil.
                  </p>
                </div>
                <Badge tone="emerald">
                  {surahs.filter((s) => s.hasFullText).length} Full Text Ready
                </Badge>
              </div>
              <div className="max-h-96 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-[var(--bg-surface)] text-[var(--text-secondary)]">
                    <tr className="border-b border-[var(--border-subtle)]">
                      <th className="py-2 pr-2">#</th>
                      <th className="py-2 pr-2">Surah</th>
                      <th className="py-2 pr-2">Arabic</th>
                      <th className="py-2 pr-2">Verses</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {surahs.map((s) => (
                      <tr key={s.id}>
                        <td className="py-1.5 pr-2 font-semibold">{s.number}</td>
                        <td className="py-1.5 pr-2">{s.transliteration}</td>
                        <td className="font-arabic-compact py-1.5 pr-2 text-base">{s.nameArabic}</td>
                        <td className="py-1.5 pr-2">{s.totalVerses}</td>
                        <td className="py-1.5">
                          <Badge tone={s.hasFullText ? 'emerald' : 'neutral'}>
                            {s.hasFullText ? 'Loaded' : 'Header Only'}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* 9. AUDIO ASSETS */}
          {mod === 'audio' && (
            <div className="space-y-4">
              <Card>
                <form onSubmit={uploadAudio} className="space-y-3">
                  <h2 className="text-base font-semibold">Upload Verified &amp; Licensed Audio</h2>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      type="text"
                      required
                      value={audioTitle}
                      onChange={(e) => setAudioTitle(e.target.value)}
                      placeholder="Title (e.g. Surah Al-Fatihah 1:1)"
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                    />
                    <select
                      value={audioType}
                      onChange={(e) => setAudioType(e.target.value as 'letter' | 'word' | 'verse' | 'surah')}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                    >
                      <option value="letter">Letter</option>
                      <option value="word">Word</option>
                      <option value="verse">Verse</option>
                      <option value="surah">Complete Surah</option>
                    </select>
                    <input
                      type="text"
                      value={audioReciter}
                      onChange={(e) => setAudioReciter(e.target.value)}
                      placeholder="Reciter name (e.g. Sheikh Mahmoud Al-Husary)"
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      required
                      value={audioLicense}
                      onChange={(e) => setAudioLicense(e.target.value)}
                      placeholder="License attribution (required)"
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <input
                      type="file"
                      accept="audio/*"
                      required
                      onChange={(e) => setAudioFile(e.target.files?.[0] || null)}
                      className="text-xs"
                    />
                    <Button type="submit" size="sm" loading={uploadingAudio}>
                      <Upload className="h-3.5 w-3.5" /> Upload Audio
                    </Button>
                  </div>
                </form>
              </Card>

              <Card className="space-y-3">
                <h2 className="text-base font-semibold">Audio Library ({audioAssets.length})</h2>
                {audioAssets.length === 0 ? (
                  <p className="text-xs text-[var(--text-secondary)]">
                    No uploaded audio files yet. While empty, client previews fall back to explicitly labeled synthetic speech — upload properly licensed recordings above.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {audioAssets.map((a) => (
                      <div key={a.id} className="surface-subtle flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs">
                        <div>
                          <div className="font-semibold">{a.title}</div>
                          <div className="text-[var(--text-secondary)]">
                            {a.audioType} &bull; {a.reciterName || 'Unattributed'} &bull; {formatBytes(a.sizeBytes || 0)} &bull; {a.storageProvider}
                          </div>
                        </div>
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={async () => {
                            await api.delete(`/api/audio/${a.id}`);
                            toast.info('Audio deleted.');
                            await loadModule('audio');
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* 10. TRANSLATIONS */}
          {mod === 'translations' && (
            <Card className="space-y-3">
              <h2 className="text-base font-semibold">Scholarly Quran Translations ({translations.length})</h2>
              <div className="space-y-2.5">
                {translations.map((tr) => (
                  <div key={tr.id} className="surface-subtle flex flex-wrap items-center justify-between gap-3 rounded-xl p-3.5 text-xs">
                    <div>
                      <div className="flex items-center gap-2 font-semibold">
                        <Badge tone="gold">{tr.language.toUpperCase()}</Badge>
                        <span>{tr.editionKey}</span>
                      </div>
                      <div className="mt-0.5 text-[var(--text-secondary)]">
                        {tr.translatorName} &bull; {tr.license}
                      </div>
                    </div>
                    <Badge tone="emerald">
                      <CheckCircle2 className="h-3 w-3" /> {tr.verificationStatus}
                    </Badge>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* 11. TAJWEED REVIEW WORKFLOW */}
          {mod === 'tajweed' && (
            <Card className="space-y-3">
              <h2 className="text-base font-semibold">Tajweed Scholarly Sign-Off Queue ({tajweed.length})</h2>
              <div className="space-y-2.5">
                {tajweed.map((r) => (
                  <div key={r.id} className="surface-subtle flex flex-wrap items-center justify-between gap-3 rounded-xl p-3.5 text-xs">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold">{loc(r.title)}</span>
                        <VerificationBadge status={r.verificationStatus} labels={t.lesson} />
                      </div>
                      <div className="mt-0.5 text-[var(--text-secondary)]">{r.sourceCitation}</div>
                    </div>
                    <Button
                      size="xs"
                      variant={r.verificationStatus === 'scholar_verified' ? 'secondary' : 'primary'}
                      onClick={async () => {
                        const next =
                          r.verificationStatus === 'scholar_verified'
                            ? 'pending_review'
                            : 'scholar_verified';
                        await api.patch(`/api/admin/tajweed/${r.id}`, {
                          verificationStatus: next,
                          reviewedBy: currentUser?.displayName,
                        });
                        toast.success(`Tajweed rule marked ${next}.`);
                        await loadModule('tajweed');
                      }}
                    >
                      {r.verificationStatus === 'scholar_verified' ? 'Revoke Approval' : 'Approve as Scholar'}
                    </Button>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* 12. QUIZZES */}
          {mod === 'quizzes' && (
            <Card className="space-y-3">
              <h2 className="text-base font-semibold">Quizzes &amp; Assessments ({quizzes.length})</h2>
              <div className="space-y-2">
                {quizzes.map((q) => (
                  <div key={q.id} className="surface-subtle flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-xs">
                    <div>
                      <span className="font-semibold">{loc(q.title)}</span>
                      <span className="ml-2 text-[var(--text-secondary)]">
                        L{String(q.levelNumber).padStart(2, '0')} &bull; {q.questions.length} Qs &bull; +{q.xpReward} XP
                      </span>
                    </div>
                    <Badge tone={q.published ? 'emerald' : 'amber'}>
                      {q.published ? 'Published' : 'Draft'}
                    </Badge>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* 13. STUDENT PROGRESS REPORTS */}
          {mod === 'progress' && (
            <Card className="space-y-3">
              <h2 className="text-base font-semibold">Learner Progress Reports ({progressRows.length})</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                    <tr>
                      <th className="py-2 pr-3">Learner</th>
                      <th className="py-2 pr-3">Role</th>
                      <th className="py-2 pr-3">Completed</th>
                      <th className="py-2 pr-3">Avg Quiz</th>
                      <th className="py-2 pr-3">XP / Streak</th>
                      <th className="py-2">Minutes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {progressRows.map((row) => (
                      <tr key={row.userId}>
                        <td className="py-2 pr-3">
                          <div className="font-semibold">{row.displayName}</div>
                          <div className="text-[10px] text-[var(--text-secondary)]">{row.email}</div>
                        </td>
                        <td className="py-2 pr-3 capitalize">{row.role}</td>
                        <td className="py-2 pr-3">
                          {row.completedLessons}/{row.totalLessons} ({row.completionPercent}%)
                        </td>
                        <td className="py-2 pr-3">
                          {row.avgQuizScore}% ({row.quizAttempts})
                        </td>
                        <td className="py-2 pr-3">
                          {row.xp} XP / {row.streakDays}d
                        </td>
                        <td className="py-2">{row.totalMinutesStudied}m</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* 14. STORAGE GATEWAY CONFIG */}
          {mod === 'storage' && storageConfig && (
            <Card>
              <form onSubmit={saveStorage} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold">Pluggable Storage Adapter Configuration</h2>
                    <p className="text-xs text-[var(--text-secondary)]">
                      No custom gateway endpoints are invented or hardcoded. Supply your verified gateway specification below or keep Local Disk / Firebase active.
                    </p>
                  </div>
                  <Badge tone="emerald">
                    <Database className="h-3 w-3" /> Active: {storageConfig.provider}
                  </Badge>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium">Primary Provider</label>
                    <select
                      value={storageConfig.provider}
                      onChange={(e) =>
                        setStorageConfig({
                          ...storageConfig,
                          provider: e.target.value as 'local' | 'custom_gateway' | 'firebase',
                        })
                      }
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                    >
                      <option value="local">Local Disk (Windows PC / Self-Hosted)</option>
                      <option value="custom_gateway">Custom Storage Gateway</option>
                      <option value="firebase">Firebase Cloud Storage</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Automatic Fallback</label>
                    <select
                      value={storageConfig.fallbackProvider}
                      onChange={(e) =>
                        setStorageConfig({
                          ...storageConfig,
                          fallbackProvider: e.target.value as 'local' | 'firebase',
                        })
                      }
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                    >
                      <option value="local">Local Disk</option>
                      <option value="firebase">Firebase Cloud Storage</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Custom Gateway Base URL</label>
                    <input
                      type="url"
                      value={storageConfig.customGatewayBaseUrl || ''}
                      onChange={(e) =>
                        setStorageConfig({ ...storageConfig, customGatewayBaseUrl: e.target.value })
                      }
                      placeholder="https://storage.yourdomain.com"
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">
                      Gateway API Key / Token{' '}
                      {storageConfig.hasCustomGatewayApiKey && (
                        <span className="text-emerald-600">(encrypted stored)</span>
                      )}
                    </label>
                    <input
                      type="password"
                      value={gwApiKeyInput}
                      onChange={(e) => setGwApiKeyInput(e.target.value)}
                      placeholder="Leave blank to keep existing key"
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Upload Path</label>
                    <input
                      type="text"
                      value={storageConfig.customGatewayUploadPath || ''}
                      onChange={(e) =>
                        setStorageConfig({ ...storageConfig, customGatewayUploadPath: e.target.value })
                      }
                      placeholder="e.g. /v1/objects/upload"
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Download Path</label>
                    <input
                      type="text"
                      value={storageConfig.customGatewayDownloadPath || ''}
                      onChange={(e) =>
                        setStorageConfig({ ...storageConfig, customGatewayDownloadPath: e.target.value })
                      }
                      placeholder="e.g. /v1/objects/:key"
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Delete Path</label>
                    <input
                      type="text"
                      value={storageConfig.customGatewayDeletePath || ''}
                      onChange={(e) =>
                        setStorageConfig({ ...storageConfig, customGatewayDeletePath: e.target.value })
                      }
                      placeholder="e.g. /v1/objects/:key"
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Health Check Path</label>
                    <input
                      type="text"
                      value={storageConfig.customGatewayHealthPath || ''}
                      onChange={(e) =>
                        setStorageConfig({ ...storageConfig, customGatewayHealthPath: e.target.value })
                      }
                      placeholder="e.g. /health"
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                {storageHealth && (
                  <pre className="overflow-x-auto rounded-xl bg-[var(--bg-subtle)] p-3 text-[11px]">
                    {JSON.stringify(storageHealth, null, 2)}
                  </pre>
                )}

                <Button type="submit" size="sm" loading={saving}>
                  Save Storage Config
                </Button>
              </form>
            </Card>
          )}

          {/* 15, 16, 17. EMAIL CONFIG, SMTP, RESEND */}
          {(mod === 'email' || mod === 'smtp' || mod === 'resend') && emailConfig && (
            <div className="space-y-4">
              <Card>
                <form onSubmit={saveEmail} className="space-y-4">
                  <h2 className="text-base font-semibold">
                    {mod === 'smtp'
                      ? 'Custom SMTP (Nodemailer) Configuration'
                      : mod === 'resend'
                        ? 'Resend API (Primary) Configuration'
                        : 'Email Provider Selection & Sender Identity'}
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Secrets are encrypted server-side with AES-256-GCM and never returned to the browser.
                  </p>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium">Active Email Provider</label>
                      <select
                        value={emailConfig.provider}
                        onChange={(e) =>
                          setEmailConfig({
                            ...emailConfig,
                            provider: e.target.value as 'resend' | 'smtp' | 'console',
                          })
                        }
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                      >
                        <option value="resend">Resend API (Primary)</option>
                        <option value="smtp">Custom SMTP / Nodemailer (Secondary)</option>
                        <option value="console">Console Dry-Run (Local Development)</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium">Sender Display Name</label>
                      <input
                        type="text"
                        required
                        value={emailConfig.fromName}
                        onChange={(e) => setEmailConfig({ ...emailConfig, fromName: e.target.value })}
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium">From Email Address</label>
                      <input
                        type="email"
                        required
                        value={emailConfig.fromAddress}
                        onChange={(e) => setEmailConfig({ ...emailConfig, fromAddress: e.target.value })}
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                      />
                    </div>
                    <label className="flex items-center gap-2 self-end pb-2 text-xs font-medium">
                      <input
                        type="checkbox"
                        checked={emailConfig.verificationRequired}
                        onChange={(e) =>
                          setEmailConfig({ ...emailConfig, verificationRequired: e.target.checked })
                        }
                      />
                      Require email verification on signup
                    </label>
                  </div>

                  {(mod === 'resend' || mod === 'email') && (
                    <div className="surface-subtle space-y-2 rounded-xl p-3.5">
                      <label className="block text-xs font-semibold">
                        Resend API Key{' '}
                        {emailConfig.hasResendApiKey && (
                          <span className="font-normal text-emerald-600">
                            (Stored: {emailConfig.resendApiKeyMasked || 'encrypted'})
                          </span>
                        )}
                      </label>
                      <input
                        type="password"
                        value={resendKeyInput}
                        onChange={(e) => setResendKeyInput(e.target.value)}
                        placeholder="re_... (leave blank to keep stored key)"
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                      />
                    </div>
                  )}

                  {(mod === 'smtp' || mod === 'email') && (
                    <div className="surface-subtle grid gap-3 rounded-xl p-3.5 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-medium">SMTP Host</label>
                        <input
                          type="text"
                          value={emailConfig.smtpHost || ''}
                          onChange={(e) => setEmailConfig({ ...emailConfig, smtpHost: e.target.value })}
                          placeholder="smtp.mailgun.org"
                          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium">Port &amp; Encryption</label>
                        <div className="flex gap-2">
                          <input
                            type="number"
                            value={emailConfig.smtpPort || 587}
                            onChange={(e) =>
                              setEmailConfig({ ...emailConfig, smtpPort: Number(e.target.value) })
                            }
                            className="w-24 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                          />
                          <select
                            value={emailConfig.smtpEncryption || 'starttls'}
                            onChange={(e) =>
                              setEmailConfig({
                                ...emailConfig,
                                smtpEncryption: e.target.value as 'tls' | 'starttls' | 'none',
                              })
                            }
                            className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                          >
                            <option value="starttls">STARTTLS (587)</option>
                            <option value="tls">TLS / SSL (465)</option>
                            <option value="none">None</option>
                          </select>
                        </div>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium">SMTP Username</label>
                        <input
                          type="text"
                          value={emailConfig.smtpUsername || ''}
                          onChange={(e) =>
                            setEmailConfig({ ...emailConfig, smtpUsername: e.target.value })
                          }
                          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium">
                          SMTP Password{' '}
                          {emailConfig.hasSmtpPassword && (
                            <span className="text-emerald-600">(encrypted stored)</span>
                          )}
                        </label>
                        <input
                          type="password"
                          value={smtpPassInput}
                          onChange={(e) => setSmtpPassInput(e.target.value)}
                          placeholder="Leave blank to keep stored password"
                          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" size="sm" loading={saving}>
                      Save Encrypted Config
                    </Button>
                    {mod === 'smtp' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          const r = await api.post<{ ok: boolean; message?: string }>(
                            '/api/admin/email/verify-smtp',
                          );
                          if (r.ok) toast.success('SMTP handshake verified!');
                          else toast.error(r.message || 'SMTP verification failed.');
                        }}
                      >
                        Verify SMTP Connection
                      </Button>
                    )}
                  </div>
                </form>
              </Card>

              {/* Test Email Sender */}
              <Card className="space-y-3">
                <h3 className="text-sm font-semibold">Send Test Email</h3>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="email"
                    value={testEmailTo}
                    onChange={(e) => setTestEmailTo(e.target.value)}
                    placeholder="recipient@example.com"
                    className="w-full min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs sm:min-w-[200px] sm:w-auto"
                  />
                  <select
                    value={testTemplate}
                    onChange={(e) =>
                      setTestTemplate(
                        e.target.value as 'welcome' | 'verification' | 'password_reset' | 'reminder' | 'custom',
                      )
                    }
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                  >
                    <option value="custom">Custom Test</option>
                    <option value="welcome">Welcome</option>
                    <option value="verification">Email Verification</option>
                    <option value="password_reset">Password Reset</option>
                    <option value="reminder">Study Reminder</option>
                  </select>
                  <Button size="sm" variant="gold" loading={saving} onClick={() => void sendTestEmail()}>
                    <Send className="h-3.5 w-3.5" /> Send Test
                  </Button>
                </div>
              </Card>

              {/* Delivery Logs */}
              <Card className="space-y-3">
                <h3 className="text-sm font-semibold">Recent Email Delivery Logs ({emailLogs.length})</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                      <tr>
                        <th className="py-1.5 pr-3">To</th>
                        <th className="py-1.5 pr-3">Template</th>
                        <th className="py-1.5 pr-3">Provider</th>
                        <th className="py-1.5 pr-3">Status</th>
                        <th className="py-1.5">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {emailLogs.slice(0, 15).map((log) => (
                        <tr key={log.id}>
                          <td className="py-2 pr-3 font-medium">{log.to}</td>
                          <td className="py-2 pr-3">{log.template}</td>
                          <td className="py-2 pr-3 uppercase">{log.provider}</td>
                          <td className="py-2 pr-3">
                            <Badge
                              tone={
                                log.status === 'sent'
                                  ? 'emerald'
                                  : log.status === 'failed'
                                    ? 'rose'
                                    : 'amber'
                              }
                            >
                              {log.status}
                            </Badge>
                          </td>
                          <td className="py-2 text-[var(--text-secondary)]">
                            {new Date(log.createdAt).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}

          {/* 18. SYSTEM SETTINGS */}
          {mod === 'settings' && (
            <Card className="space-y-4">
              <h2 className="text-base font-semibold">System Settings &amp; Backup</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="surface-subtle flex items-center justify-between rounded-xl p-3.5 text-xs font-medium">
                  <span>Allow Public Registration</span>
                  <input
                    type="checkbox"
                    checked={settings.registrationEnabled !== false}
                    onChange={(e) =>
                      setSettings({ ...settings, registrationEnabled: e.target.checked })
                    }
                  />
                </label>
                <label className="surface-subtle flex items-center justify-between rounded-xl p-3.5 text-xs font-medium">
                  <span>Maintenance Mode</span>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.maintenanceMode)}
                    onChange={(e) => setSettings({ ...settings, maintenanceMode: e.target.checked })}
                  />
                </label>
                <div>
                  <label className="mb-1 block text-xs font-medium">Institution / Support Email</label>
                  <input
                    type="email"
                    value={String(settings.supportEmail || '')}
                    onChange={(e) => setSettings({ ...settings, supportEmail: e.target.value })}
                    placeholder="support@qurvanta.org"
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Default Daily Goal (minutes)</label>
                  <input
                    type="number"
                    min={5}
                    max={120}
                    value={Number(settings.defaultDailyGoalMinutes || 15)}
                    onChange={(e) =>
                      setSettings({ ...settings, defaultDailyGoalMinutes: Number(e.target.value) })
                    }
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  onClick={async () => {
                    await api.put('/api/admin/settings', settings);
                    toast.success('System settings saved.');
                  }}
                >
                  Save Settings
                </Button>
                <Button size="sm" variant="secondary" onClick={() => void downloadBackup()}>
                  <Download className="h-3.5 w-3.5" /> Download Secret-Redacted Backup
                </Button>
              </div>
            </Card>
          )}

          {/* 19. AUDIT LOGS */}
          {mod === 'audit' && (
            <Card className="space-y-3">
              <h2 className="text-base font-semibold">Security &amp; Admin Audit Logs ({auditLogs.length})</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                    <tr>
                      <th className="py-1.5 pr-3">Time</th>
                      <th className="py-1.5 pr-3">Actor</th>
                      <th className="py-1.5 pr-3">Action</th>
                      <th className="py-1.5 pr-3">Summary</th>
                      <th className="py-1.5">IP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {auditLogs.map((a) => (
                      <tr key={a.id}>
                        <td className="whitespace-nowrap py-2 pr-3 text-[var(--text-secondary)]">
                          {new Date(a.createdAt).toLocaleString()}
                        </td>
                        <td className="py-2 pr-3">
                          <div className="font-medium">{a.actorEmail}</div>
                          <div className="text-[10px] uppercase text-[var(--text-secondary)]">
                            {a.actorRole}
                          </div>
                        </td>
                        <td className="py-2 pr-3 font-mono text-[11px]">{a.action}</td>
                        <td className="py-2 pr-3">{a.summary}</td>
                        <td className="py-2 text-[11px] text-[var(--text-secondary)]">
                          {a.ipAddress || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      </div>

      {/* Create User Modal */}
      <Modal open={openCreateUser} onClose={() => setOpenCreateUser(false)} title="Create Account">
        <form onSubmit={createUser} className="space-y-3">
          <input
            type="text"
            required
            placeholder="Full name"
            value={nuName}
            onChange={(e) => setNuName(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
          <input
            type="email"
            required
            placeholder="Email address"
            value={nuEmail}
            onChange={(e) => setNuEmail(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
          <input
            type="password"
            required
            minLength={8}
            placeholder="Temporary password (min 8 chars)"
            value={nuPass}
            onChange={(e) => setNuPass(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
          <select
            value={nuRole}
            onChange={(e) => setNuRole(e.target.value as UserRole)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          >
            <option value="student">Student</option>
            <option value="parent">Parent</option>
            <option value="teacher">Teacher</option>
            <option value="admin">Admin</option>
          </select>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpenCreateUser(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Create User
            </Button>
          </div>
        </form>
      </Modal>

      {/* Create Lesson Modal */}
      <Modal open={openCreateLesson} onClose={() => setOpenCreateLesson(false)} title="Create New Lesson">
        <form onSubmit={createLesson} className="space-y-3">
          <select
            value={nlLevelId}
            onChange={(e) => setNlLevelId(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          >
            {levels.map((lv) => (
              <option key={lv.id} value={lv.id}>
                Level {lv.number}: {loc(lv.title)}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            placeholder="Lesson title"
            value={nlTitle}
            onChange={(e) => setNlTitle(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
          <textarea
            rows={3}
            placeholder="Summary description"
            value={nlSummary}
            onChange={(e) => setNlSummary(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpenCreateLesson(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Create Draft
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
