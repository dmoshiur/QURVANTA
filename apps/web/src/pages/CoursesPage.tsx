import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  HelpCircle,
  Trophy,
} from 'lucide-react';
import type { CourseEntity, LearningProgressEntity, LevelEntity, LocalizedText } from '@qurvanta/shared';
import { useAuth } from '../contexts/AuthContext';
import { useOffline } from '../contexts/OfflineContext';
import { useI18n } from '../i18n';
import { api } from '../lib/api';
import { Badge, Button, Card, ProgressBar, Skeleton, VerificationBadge } from '../components/ui/Primitives';

interface LevelWithLessons extends LevelEntity {
  lessons: {
    id: string;
    order: number;
    type: string;
    title: LocalizedText;
    summary: LocalizedText;
    durationMinutes: number;
    xpReward: number;
    published: boolean;
    verificationStatus: string;
    relatedQuizId?: string;
    sectionCount: number;
  }[];
}

export default function CoursesPage() {
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { t, loc } = useI18n();
  const { isLevelDownloaded, downloadingLevelId, downloadLevelPackage } = useOffline();

  const [course, setCourse] = useState<CourseEntity | null>(null);
  const [levels, setLevels] = useState<LevelWithLessons[]>([]);
  const [progressMap, setProgressMap] = useState<Map<string, LearningProgressEntity>>(new Map());
  const [expanded, setExpanded] = useState<Set<number>>(() => {
    const q = Number(params.get('level'));
    return new Set(q >= 1 && q <= 8 ? [q] : [1, 2]);
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await api.get<{ courses: CourseEntity[]; levels: LevelWithLessons[] }>(
          '/api/curriculum/courses',
        );
        if (active) {
          setCourse(res.courses[0] || null);
          setLevels(res.levels);
        }
        if (user) {
          const prog = await api.get<{ progress: LearningProgressEntity[] }>('/api/progress');
          if (active) setProgressMap(new Map(prog.progress.map((p) => [p.lessonId, p])));
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [user]);

  const toggleLevel = (num: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(num)) next.delete(num);
      else next.add(num);
      return next;
    });
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32 w-full rounded-2xl" />
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24 w-full rounded-2xl" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Course Banner */}
      <div className="pattern-islamic rounded-3xl border border-[#c89b3c]/35 bg-[#063b2b] p-6 text-[#f8f5ee] sm:p-8">
        <Badge tone="gold" className="border-[#e5c169]/40 bg-[#04281d] text-[#e5c169]">
          8-LEVEL LMS CURRICULUM
        </Badge>
        <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
          {course ? loc(course.title) : t.nav.courses}
        </h1>
        {course && (
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-emerald-100/80">
            {loc(course.description)}
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="gold"
            onClick={() => setExpanded(new Set(levels.map((l) => l.number)))}
          >
            Expand All Levels
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="border-white/25 text-white hover:bg-white/10"
            onClick={() => setExpanded(new Set())}
          >
            Collapse All
          </Button>
        </div>
      </div>

      {/* Levels Accordion */}
      <div className="space-y-4">
        {levels.map((lvl) => {
          const isOpen = expanded.has(lvl.number);
          const doneCount = lvl.lessons.filter(
            (l) => progressMap.get(l.id)?.status === 'completed',
          ).length;
          const pct = lvl.lessons.length
            ? Math.round((doneCount / lvl.lessons.length) * 100)
            : 0;
          const downloaded = isLevelDownloaded(lvl.id);

          return (
            <Card key={lvl.id} padding="p-0" className="overflow-hidden">
              <div
                onClick={() => toggleLevel(lvl.number)}
                className="flex cursor-pointer flex-wrap items-center justify-between gap-4 p-5 hover:bg-[var(--bg-subtle)]/50"
              >
                <div className="flex min-w-0 flex-1 items-start gap-4">
                  <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-2xl border border-[#c89b3c]/40 bg-[#063b2b] text-[#e5c169]">
                    <span className="text-[9px] font-semibold tracking-wider opacity-80">LVL</span>
                    <span className="text-base font-bold leading-none">
                      {String(lvl.number).padStart(2, '0')}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold">{loc(lvl.title)}</h2>
                      {pct === 100 && <Badge tone="emerald">Completed</Badge>}
                      {downloaded && (
                        <Badge tone="gold">
                          <Check className="h-3 w-3" /> {t.lesson.savedOffline}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      {loc(lvl.subtitle)}
                    </p>
                    <div className="mt-2.5 flex max-w-md items-center gap-3">
                      <ProgressBar value={pct} height="h-1.5" />
                      <span className="shrink-0 text-xs font-medium tabular-nums text-[var(--text-secondary)]">
                        {doneCount}/{lvl.lessons.length}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    size="xs"
                    variant={downloaded ? 'secondary' : 'outline'}
                    loading={downloadingLevelId === lvl.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      void downloadLevelPackage(lvl.id);
                    }}
                  >
                    {downloaded ? <Check className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
                    <span className="hidden sm:inline">
                      {downloaded ? t.lesson.savedOffline : t.lesson.saveOffline}
                    </span>
                  </Button>
                  <div className="rounded-lg p-1.5 text-[var(--text-secondary)]">
                    {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </div>
                </div>
              </div>

              {isOpen && (
                <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 p-4 sm:p-5">
                  <p className="mb-4 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {loc(lvl.description)}
                  </p>

                  <div className="grid gap-3 md:grid-cols-2">
                    {lvl.lessons.map((lesson) => {
                      const p = progressMap.get(lesson.id);
                      const isDone = p?.status === 'completed';
                      return (
                        <div
                          key={lesson.id}
                          className="surface-card flex flex-col justify-between gap-3 rounded-xl p-4"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#0b6b4f] dark:text-[#e5c169]">
                                Lesson {lvl.number}.{lesson.order}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <VerificationBadge
                                  status={lesson.verificationStatus}
                                  labels={t.lesson}
                                />
                                {isDone && (
                                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                                )}
                              </div>
                            </div>
                            <h3 className="mt-1 text-sm font-semibold">{loc(lesson.title)}</h3>
                            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                              {loc(lesson.summary)}
                            </p>
                          </div>

                          <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
                            <div className="flex items-center gap-3 text-[11px] text-[var(--text-secondary)]">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3 w-3" /> {lesson.durationMinutes}m
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <Trophy className="h-3 w-3 text-[#c89b3c]" /> +{lesson.xpReward} XP
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {lesson.relatedQuizId && (
                                <Link to={`/quizzes?start=${lesson.relatedQuizId}`}>
                                  <Button size="xs" variant="ghost">
                                    <HelpCircle className="h-3.5 w-3.5" /> Quiz
                                  </Button>
                                </Link>
                              )}
                              <Link to={`/lessons/${lesson.id}`}>
                                <Button size="xs" variant={isDone ? 'secondary' : 'primary'}>
                                  <BookOpen className="h-3 w-3" />
                                  {isDone ? 'Review' : 'Start'}
                                  <ArrowRight className="h-3 w-3" />
                                </Button>
                              </Link>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
