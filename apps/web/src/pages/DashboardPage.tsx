import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  Flame,
  GraduationCap,
  HelpCircle,
  RefreshCw,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import type {
  AchievementDefinition,
  LocalizedText,
  TeacherAssignmentEntity,
  UserAchievementEntity,
} from '@qurvanta/shared';
import { useAuth } from '../contexts/AuthContext';
import { useOffline } from '../contexts/OfflineContext';
import { useI18n } from '../i18n';
import { api } from '../lib/api';
import {
  Badge,
  Button,
  Card,
  ProgressBar,
  Skeleton,
  StatCard,
  formatBytes,
} from '../components/ui/Primitives';

interface DashboardPayload {
  summary: {
    currentLevelNumber: number;
    overallPercent: number;
    completedLessonsCount: number;
    totalLessonsCount: number;
    xp: number;
    streakDays: number;
    longestStreakDays: number;
    dailyGoalMinutes: number;
    todayMinutesStudied: number;
    totalMinutesStudied: number;
    quizAveragePercent: number;
  };
  continueLesson: {
    id: string;
    levelNumber: number;
    title: LocalizedText;
    summary: LocalizedText;
    durationMinutes: number;
    progressPercent: number;
  } | null;
  levelProgress: {
    levelId: string;
    levelNumber: number;
    code: string;
    title: LocalizedText;
    totalLessons: number;
    completedLessons: number;
    percent: number;
  }[];
  revisionRecommendations: {
    lessonId: string;
    levelNumber: number;
    title?: LocalizedText;
    masteryScore: number;
    nextReviewAt?: string;
    reviewCount: number;
  }[];
  recentActivities: {
    id: string;
    type: string;
    title: string;
    detail: string;
    timestamp: string;
    link: string;
  }[];
  achievements: UserAchievementEntity[];
  allAchievements: AchievementDefinition[];
  assignments: TeacherAssignmentEntity[];
}

export default function DashboardPage() {
  const { user, resendVerification } = useAuth();
  const { t, loc } = useI18n();
  const { stats: offlineStats } = useOffline();
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [verifySentMsg, setVerifySentMsg] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<DashboardPayload>('/api/progress/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleResendVerify = async () => {
    const res = await resendVerification();
    if (res.devVerificationToken) {
      setVerifySentMsg(`Dev verification token: ${res.devVerificationToken}`);
    } else {
      setVerifySentMsg('Verification email sent! Please check your inbox.');
    }
  };

  if (loading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-40 w-full rounded-2xl" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <Card className="space-y-3 text-center">
        <p className="text-sm text-[var(--text-secondary)]">{error || 'Offline snapshot unavailable.'}</p>
        <div className="flex justify-center gap-2">
          <Button onClick={load} variant="primary" size="sm">
            <RefreshCw className="h-3.5 w-3.5" /> {t.common.retry}
          </Button>
          <Link to="/offline">
            <Button variant="secondary" size="sm">
              {t.dashboard.manageOffline}
            </Button>
          </Link>
        </div>
      </Card>
    );
  }

  const { summary, continueLesson } = data;
  const dailyPct = summary.dailyGoalMinutes
    ? Math.min(100, Math.round((summary.todayMinutesStudied / summary.dailyGoalMinutes) * 100))
    : 0;
  const unlockedCodes = new Set(data.achievements.map((a) => a.code));

  return (
    <div className="space-y-6">
      {/* Unverified email gentle banner */}
      {user && !user.emailVerified && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#c89b3c]/40 bg-[#c89b3c]/12 px-4 py-3 text-xs">
          <div>
            <span className="font-semibold">Verify your email address:</span> Confirm{' '}
            <span className="font-medium">{user.email}</span> to receive learning reminders & teacher feedback alerts.
            {verifySentMsg && (
              <div className="mt-1 font-mono text-[11px] text-[#063b2b] dark:text-[#ecd088]">
                {verifySentMsg}{' '}
                <Link to="/auth?mode=verify" className="underline">
                  Verify now →
                </Link>
              </div>
            )}
          </div>
          <Button size="xs" variant="secondary" onClick={handleResendVerify}>
            Resend Verification
          </Button>
        </div>
      )}

      {/* Hero Greeting + Continue Learning */}
      <div className="pattern-islamic overflow-hidden rounded-3xl border border-[#c89b3c]/35 bg-[#063b2b] p-6 text-[#f8f5ee] shadow-md sm:p-8">
        <div className="grid items-center gap-6 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-7">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#e5c169]">
              <Sparkles className="h-3.5 w-3.5" />
              {t.dashboard.greeting}, {user?.displayName}
            </div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {continueLesson ? loc(continueLesson.title) : t.dashboard.continueLearning}
            </h1>
            {continueLesson && (
              <p className="max-w-xl text-sm text-emerald-100/80">{loc(continueLesson.summary)}</p>
            )}
            <div className="flex flex-wrap items-center gap-3 pt-3">
              {continueLesson && (
                <Link to={`/lessons/${continueLesson.id}`}>
                  <Button variant="gold" size="md">
                    {t.dashboard.resumeLesson}
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              )}
              <Link to="/quizzes?start=quiz-daily-challenge">
                <Button
                  variant="outline"
                  size="md"
                  className="border-white/25 text-white hover:bg-white/10"
                >
                  <HelpCircle className="h-4 w-4" />
                  {t.dashboard.takeDailyChallenge}
                </Button>
              </Link>
            </div>
          </div>

          <div className="rounded-2xl border border-white/15 bg-[#04281d]/70 p-4 lg:col-span-5">
            <div className="flex items-center justify-between text-xs text-emerald-100/80">
              <span>{t.dashboard.dailyGoal}</span>
              <span className="font-semibold text-[#e5c169]">
                {Math.round(summary.todayMinutesStudied)} / {summary.dailyGoalMinutes} {t.dashboard.minutes}
              </span>
            </div>
            <ProgressBar value={dailyPct} tone="gold" height="h-2.5" className="mt-2 bg-white/15" />
            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-white/6 px-3 py-2">
                <div className="text-emerald-200/70">{t.dashboard.currentLevel}</div>
                <div className="mt-0.5 text-base font-bold text-white">
                  LEVEL {String(summary.currentLevelNumber).padStart(2, '0')}
                </div>
              </div>
              <div className="rounded-xl bg-white/6 px-3 py-2">
                <div className="text-emerald-200/70">{t.dashboard.overallProgress}</div>
                <div className="mt-0.5 text-base font-bold text-[#e5c169]">
                  {summary.overallPercent}%
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* KPI Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={t.dashboard.completedLessons}
          value={`${summary.completedLessonsCount} / ${summary.totalLessonsCount}`}
          sub={`${summary.overallPercent}% overall`}
          icon={<BookOpen className="h-5 w-5" />}
        />
        <StatCard
          label={t.dashboard.learningStreak}
          value={`${summary.streakDays} ${t.dashboard.days}`}
          sub={`Best: ${summary.longestStreakDays} ${t.dashboard.days}`}
          icon={<Flame className="h-5 w-5" />}
          accent="gold"
        />
        <StatCard
          label={t.dashboard.xpPoints}
          value={summary.xp.toLocaleString()}
          sub={`Quiz avg: ${summary.quizAveragePercent}%`}
          icon={<Trophy className="h-5 w-5" />}
          accent="gold"
        />
        <StatCard
          label={t.dashboard.downloadedTitle}
          value={`${offlineStats.packages.length} levels`}
          sub={`${formatBytes(offlineStats.usageBytes)} cached`}
          icon={<Download className="h-5 w-5" />}
        />
      </div>

      {/* 8-Level Progress Roadmap */}
      <Card>
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold">{t.dashboard.levelJourney}</h2>
          <Link
            to="/courses"
            className="text-xs font-medium text-[#0b6b4f] hover:underline dark:text-[#e5c169]"
          >
            {t.lesson.backToCurriculum} →
          </Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {data.levelProgress.map((lp) => (
            <Link
              key={lp.levelId}
              to={`/courses?level=${lp.levelNumber}`}
              className="surface-subtle block rounded-xl p-3.5 transition-colors hover:border-[#0b6b4f]/50"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold tracking-wider text-[#0b6b4f] dark:text-[#e5c169]">
                  {lp.code}
                </span>
                {lp.percent === 100 ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <span className="text-[11px] font-semibold tabular-nums">{lp.percent}%</span>
                )}
              </div>
              <div className="mt-1.5 truncate text-sm font-semibold">{loc(lp.title)}</div>
              <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                {lp.completedLessons}/{lp.totalLessons} lessons
              </div>
              <ProgressBar
                value={lp.percent}
                tone={lp.percent === 100 ? 'gold' : 'emerald'}
                height="h-1.5"
                className="mt-2.5"
              />
            </Link>
          ))}
        </div>
      </Card>

      {/* Two-column activity / revision / homework / offline */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          {/* Recent Activity */}
          <Card>
            <h2 className="mb-3 flex items-center gap-2 text-base font-semibold">
              <Clock className="h-4 w-4 text-[#0b6b4f] dark:text-[#e5c169]" />
              {t.dashboard.recentActivity}
            </h2>
            {data.recentActivities.length === 0 ? (
              <p className="py-4 text-sm text-[var(--text-secondary)]">{t.dashboard.noActivity}</p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {data.recentActivities.map((act) => (
                  <Link
                    key={act.id}
                    to={act.link}
                    className="flex items-center justify-between gap-3 py-2.5 text-sm hover:opacity-80"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">{act.title}</div>
                      <div className="text-xs text-[var(--text-secondary)]">{act.detail}</div>
                    </div>
                    <span className="shrink-0 text-[11px] text-[var(--text-secondary)]">
                      {new Date(act.timestamp).toLocaleDateString()}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </Card>

          {/* Teacher Assignments */}
          {data.assignments.length > 0 && (
            <Card>
              <h2 className="mb-3 flex items-center gap-2 text-base font-semibold">
                <GraduationCap className="h-4 w-4 text-[#0b6b4f] dark:text-[#e5c169]" />
                {t.dashboard.assignmentsTitle}
              </h2>
              <div className="space-y-2.5">
                {data.assignments.map((asg) => (
                  <div
                    key={asg.id}
                    className="surface-subtle flex flex-wrap items-center justify-between gap-3 rounded-xl p-3"
                  >
                    <div>
                      <div className="text-sm font-semibold">{asg.title}</div>
                      <div className="text-xs text-[var(--text-secondary)]">
                        {asg.teacherName} &bull; Due {asg.dueDate}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge
                        tone={
                          asg.status === 'completed'
                            ? 'emerald'
                            : asg.status === 'submitted'
                              ? 'sky'
                              : 'gold'
                        }
                      >
                        {asg.status}
                      </Badge>
                      <Link to={asg.lessonId ? `/lessons/${asg.lessonId}` : '/recordings'}>
                        <Button size="xs" variant="secondary">
                          {t.common.open}
                        </Button>
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-5 lg:col-span-5">
          {/* Revision Recommendations */}
          <Card>
            <h2 className="mb-3 flex items-center gap-2 text-base font-semibold">
              <Target className="h-4 w-4 text-[#c89b3c]" />
              {t.dashboard.revisionTitle}
            </h2>
            {data.revisionRecommendations.length === 0 ? (
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                {t.dashboard.noRevision}
              </p>
            ) : (
              <div className="space-y-2">
                {data.revisionRecommendations.map((r) => (
                  <Link
                    key={r.lessonId}
                    to={`/lessons/${r.lessonId}`}
                    className="surface-subtle flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs hover:border-[#0b6b4f]/50"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold">
                        {r.title ? loc(r.title) : r.lessonId}
                      </div>
                      <div className="text-[var(--text-secondary)]">
                        Level {r.levelNumber} &bull; Mastery {r.masteryScore}%
                      </div>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#0b6b4f]" />
                  </Link>
                ))}
              </div>
            )}
          </Card>

          {/* Achievements */}
          <Card>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-semibold">
                <Award className="h-4 w-4 text-[#c89b3c]" />
                {t.dashboard.achievementsTitle}
              </h2>
              <Badge tone="gold">
                {data.achievements.length}/{data.allAchievements.length}
              </Badge>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {data.allAchievements.map((def) => {
                const earned = unlockedCodes.has(def.code);
                return (
                  <div
                    key={def.code}
                    className={`rounded-xl border p-2.5 text-xs ${
                      earned
                        ? 'border-[#c89b3c]/45 bg-[#c89b3c]/10'
                        : 'border-[var(--border-subtle)] opacity-55'
                    }`}
                  >
                    <div className="font-semibold leading-snug">{loc(def.title)}</div>
                    <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      +{def.xpBonus} XP
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Downloaded Offline Quick Card */}
          <Card>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">{t.dashboard.downloadedTitle}</h2>
              <Link
                to="/offline"
                className="text-xs font-medium text-[#0b6b4f] hover:underline dark:text-[#e5c169]"
              >
                {t.dashboard.manageOffline}
              </Link>
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {offlineStats.packages.length > 0
                ? `${offlineStats.lessonsCount} lessons, ${offlineStats.surahsCount} Surahs, and ${offlineStats.audioCount} audio file(s) ready offline.`
                : 'No levels downloaded yet. Save Level 01 for offline study anywhere.'}
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
