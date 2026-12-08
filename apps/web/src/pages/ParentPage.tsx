import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, Flame, Link2, Users } from 'lucide-react';
import type {
  LocalizedText,
  QuizAttemptEntity,
  RecitationSubmissionEntity,
  SafeUser,
} from '@qurvanta/shared';
import { useToast } from '../contexts/ToastContext';
import { useI18n } from '../i18n';
import { api } from '../lib/api';
import { Badge, Button, Card, EmptyState, ProgressBar } from '../components/ui/Primitives';

interface ChildReport {
  student: SafeUser;
  profile: {
    currentLevelNumber: number;
    xp: number;
    streakDays: number;
    dailyGoalMinutes: number;
    todayMinutesStudied: number;
    totalMinutesStudied: number;
    lastStudyDate?: string;
  };
  completedLessonsCount: number;
  totalLessonsCount: number;
  completionPercent: number;
  completedLessons: Array<{
    lessonId: string;
    levelNumber: number;
    title?: LocalizedText;
    completedAt?: string;
    masteryScore: number;
  }>;
  quizAttempts: QuizAttemptEntity[];
  teacherFeedback: RecitationSubmissionEntity[];
}

export default function ParentPage() {
  const toast = useToast();
  const { loc } = useI18n();
  const [children, setChildren] = useState<ChildReport[]>([]);
  const [studentEmail, setStudentEmail] = useState('');
  const [linking, setLinking] = useState(false);

  const load = async () => {
    const res = await api
      .get<{ children: ChildReport[] }>('/api/parent/children')
      .catch(() => ({ children: [] }));
    setChildren(res.children);
  };

  useEffect(() => {
    void load();
  }, []);

  const linkChild = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentEmail.trim()) return;
    setLinking(true);
    try {
      await api.post('/api/parent/children/link', { studentEmail: studentEmail.trim() });
      toast.success('Student profile linked to your family dashboard.');
      setStudentEmail('');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to link student email.');
    } finally {
      setLinking(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <Badge tone="gold">
          <Users className="h-3 w-3" /> PARENT PORTAL
        </Badge>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
          Family Learning Progress
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Monitor your children’s completed Quran lessons, daily streaks, quiz performance, and teacher recitation feedback.
        </p>
      </div>

      <Card>
        <form onSubmit={linkChild} className="flex flex-wrap items-end gap-3">
          <div className="w-full min-w-0 flex-1 sm:min-w-[220px] sm:w-auto">
            <label className="mb-1 block text-xs font-medium">
              Link a Student Account by Email
            </label>
            <input
              type="email"
              required
              value={studentEmail}
              onChange={(e) => setStudentEmail(e.target.value)}
              placeholder="child@example.com"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm"
            />
          </div>
          <Button type="submit" loading={linking}>
            <Link2 className="h-4 w-4" /> Link Child
          </Button>
        </form>
      </Card>

      {children.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="No linked child profiles yet"
          description="Enter your child’s registered student email above to view their live learning reports and teacher feedback."
        />
      ) : (
        <div className="space-y-5">
          {children.map((rep) => (
            <Card key={rep.student.id} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                <div>
                  <h2 className="text-lg font-bold">{rep.student.displayName}</h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {rep.student.email} &bull; Level {rep.profile.currentLevelNumber} &bull;{' '}
                    {rep.profile.totalMinutesStudied}m studied total
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Badge tone="emerald">
                    <CheckCircle2 className="h-3 w-3" /> {rep.completedLessonsCount}/
                    {rep.totalLessonsCount} Lessons
                  </Badge>
                  <Badge tone="gold">
                    <Award className="h-3 w-3" /> {rep.profile.xp} XP
                  </Badge>
                  <Badge tone="amber">
                    <Flame className="h-3 w-3" /> {rep.profile.streakDays}d Streak
                  </Badge>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">Overall Curriculum Progress</span>
                  <span className="font-semibold">{rep.completionPercent}%</span>
                </div>
                <ProgressBar value={rep.completionPercent} max={100} />
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Completed Lessons
                  </h3>
                  {rep.completedLessons.length === 0 ? (
                    <p className="text-xs text-[var(--text-secondary)]">No completed lessons yet.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {rep.completedLessons.slice(0, 6).map((l) => (
                        <div
                          key={l.lessonId}
                          className="surface-subtle flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs"
                        >
                          <span className="truncate font-medium">
                            {l.title ? loc(l.title) : l.lessonId}
                          </span>
                          <span className="shrink-0 text-[10px] text-emerald-700 dark:text-emerald-300">
                            L{l.levelNumber}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Recent Quizzes
                  </h3>
                  {rep.quizAttempts.length === 0 ? (
                    <p className="text-xs text-[var(--text-secondary)]">No quiz attempts yet.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {rep.quizAttempts.slice(0, 6).map((q) => (
                        <div
                          key={q.id}
                          className="surface-subtle flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs"
                        >
                          <span className="truncate font-medium">{q.quizId}</span>
                          <Badge tone={q.passed ? 'emerald' : 'amber'}>{q.scorePercent}%</Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Teacher Feedback
                  </h3>
                  {rep.teacherFeedback.length === 0 ? (
                    <p className="text-xs text-[var(--text-secondary)]">
                      No reviewed recitations yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {rep.teacherFeedback.slice(0, 4).map((r) => (
                        <div key={r.id} className="surface-subtle rounded-lg p-2.5 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold">{r.title}</span>
                            <Badge tone={r.status === 'approved' ? 'emerald' : 'neutral'}>
                              {r.status}
                            </Badge>
                          </div>
                          {r.teacherFeedback && (
                            <p className="mt-1 text-[var(--text-secondary)]">{r.teacherFeedback}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
