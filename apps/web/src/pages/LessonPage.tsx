import React, { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Circle,
  Clock,
  HelpCircle,
  Info,
  Trophy,
} from 'lucide-react';
import type {
  AudioAssetEntity,
  LearningProgressEntity,
  LessonEntity,
  LevelEntity,
  LocalizedText,
  QuranVerseEntity,
} from '@qurvanta/shared';
import { useAuth } from '../contexts/AuthContext';
import { useOffline } from '../contexts/OfflineContext';
import { useToast } from '../contexts/ToastContext';
import { useI18n } from '../i18n';
import { api, ApiClientError } from '../lib/api';
import { offlineDb } from '../lib/db';
import { enqueueOfflineMutation, makeMutationId } from '../lib/sync';
import { PlayAudioButton } from '../components/audio/PlayAudioButton';
import { VoiceRecorder } from '../components/recorder/VoiceRecorder';
import {
  Badge,
  Button,
  Card,
  ProgressBar,
  Skeleton,
  VerificationBadge,
} from '../components/ui/Primitives';

interface LessonResponse {
  lesson: LessonEntity;
  level: LevelEntity | null;
  siblingLessons: { id: string; order: number; title: LocalizedText; durationMinutes: number }[];
  referencedVerses: Record<number, QuranVerseEntity[]>;
  audioAssets: AudioAssetEntity[];
}

export default function LessonPage() {
  const { lessonId = '' } = useParams();
  const { user } = useAuth();
  const { t, loc, language } = useI18n();
  const { refreshStats } = useOffline();
  const toast = useToast();

  const startedAtRef = useRef<number>(Date.now());
  const [data, setData] = useState<LessonResponse | null>(null);
  const [completedSections, setCompletedSections] = useState<Set<string>>(new Set());
  const [lessonCompleted, setLessonCompleted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [fromOffline, setFromOffline] = useState(false);

  useEffect(() => {
    startedAtRef.current = Date.now();
    let active = true;
    const load = async () => {
      setLoading(true);
      setFromOffline(false);
      try {
        const res = await api.get<LessonResponse>(`/api/curriculum/lessons/${lessonId}`);
        if (!active) return;
        setData(res);
        // Save silently to IndexedDB for fast offline revisit
        await offlineDb.put('lessons', res.lesson).catch(() => undefined);

        if (user) {
          const pRes = await api.get<{ progress: LearningProgressEntity[] }>('/api/progress').catch(() => null);
          const match = pRes?.progress.find((p) => p.lessonId === lessonId);
          if (match && active) {
            setCompletedSections(new Set(match.completedSectionIds || []));
            setLessonCompleted(match.status === 'completed');
          } else if (active) {
            setCompletedSections(new Set());
            setLessonCompleted(false);
          }
        }
      } catch {
        // Attempt IndexedDB offline fallback
        const cached = await offlineDb.get<LessonEntity>('lessons', lessonId);
        if (cached && active) {
          const refVerses: Record<number, QuranVerseEntity[]> = {};
          for (const s of cached.sections) {
            if (s.surahNumber) {
              const sc = await offlineDb.get<{ verses: QuranVerseEntity[] }>('surahs', s.surahNumber);
              if (sc?.verses) refVerses[s.surahNumber] = sc.verses;
            }
          }
          setData({
            lesson: cached,
            level: null,
            siblingLessons: [],
            referencedVerses: refVerses,
            audioAssets: [],
          });
          setFromOffline(true);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [lessonId, user]);

  const toggleSection = (secId: string) => {
    setCompletedSections((prev) => {
      const next = new Set(prev);
      if (next.has(secId)) next.delete(secId);
      else next.add(secId);
      return next;
    });
  };

  const persistProgress = async (markComplete: boolean) => {
    if (!data) return;
    if (!user) {
      toast.info('Sign in to save your lesson progress, XP, and streaks.');
      return;
    }

    setSaving(true);
    const allIds = data.lesson.sections.map((s) => s.id);
    const nextSections = markComplete ? allIds : Array.from(completedSections);
    const pct = markComplete
      ? 100
      : allIds.length
        ? Math.round((nextSections.length / allIds.length) * 100)
        : 50;
    const elapsedSec = Math.max(15, Math.round((Date.now() - startedAtRef.current) / 1000));
    const mutationId = makeMutationId('prog');

    const payload = {
      lessonId: data.lesson.id,
      status: markComplete ? ('completed' as const) : ('in_progress' as const),
      progressPercent: pct,
      completedSectionIds: nextSections,
      timeSpentDeltaSeconds: elapsedSec,
      clientUpdatedAt: new Date().toISOString(),
      clientMutationId: mutationId,
    };

    try {
      const res = await api.post<{
        newlyCompleted: boolean;
        xpAwarded: number;
      }>('/api/progress/lesson', payload);
      setCompletedSections(new Set(nextSections));
      if (markComplete) setLessonCompleted(true);
      startedAtRef.current = Date.now();
      toast.success(
        res.newlyCompleted
          ? `Lesson completed! +${res.xpAwarded} XP earned.`
          : 'Lesson progress saved.',
      );
    } catch (err) {
      if (err instanceof ApiClientError && err.isNetworkError) {
        await enqueueOfflineMutation('progress_update', payload, mutationId);
        await refreshStats();
        setCompletedSections(new Set(nextSections));
        if (markComplete) setLessonCompleted(true);
        toast.info('Saved offline — will automatically sync when internet returns.');
      } else {
        toast.error(err instanceof Error ? err.message : 'Could not save progress.');
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-36 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (!data) {
    return (
      <Card className="space-y-3 py-12 text-center">
        <h2 className="text-lg font-semibold">Lesson unavailable offline</h2>
        <p className="text-sm text-[var(--text-secondary)]">
          Connect to the internet or download this level package from the Offline &amp; Sync page.
        </p>
        <Link to="/courses">
          <Button variant="primary">{t.lesson.backToCurriculum}</Button>
        </Link>
      </Card>
    );
  }

  const { lesson, level, siblingLessons, referencedVerses, audioAssets } = data;
  const currentIdx = siblingLessons.findIndex((s) => s.id === lesson.id);
  const nextLesson = currentIdx >= 0 ? siblingLessons[currentIdx + 1] : undefined;
  const pct = lessonCompleted
    ? 100
    : lesson.sections.length
      ? Math.round((completedSections.size / lesson.sections.length) * 100)
      : 0;

  // Build default Arabic prompt for Voice Recorder
  const recorderArabic = (() => {
    for (const s of lesson.sections) {
      if (s.surahNumber && referencedVerses[s.surahNumber]?.length) {
        return referencedVerses[s.surahNumber]![0]!.textArabic;
      }
      if (s.items?.length) {
        return s.items
          .slice(0, 4)
          .map((i) => i.arabic)
          .join('  •  ');
      }
    }
    return '';
  })();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to={`/courses?level=${lesson.levelNumber}`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[#063b2b] dark:hover:text-[#e5c169]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {level ? `${level.code}: ${loc(level.title)}` : t.lesson.backToCurriculum}
        </Link>
        <div className="flex items-center gap-2">
          {fromOffline && <Badge tone="amber">Offline Cache</Badge>}
          <VerificationBadge status={lesson.verificationStatus} labels={t.lesson} />
          {lessonCompleted && <Badge tone="emerald">{t.lesson.completed}</Badge>}
        </div>
      </div>

      {/* Header Card */}
      <div className="pattern-islamic rounded-3xl border border-[#c89b3c]/35 bg-[#063b2b] p-6 text-[#f8f5ee]">
        <div className="flex flex-wrap items-center gap-3 text-xs text-[#e5c169]">
          <span className="font-bold tracking-wider">
            LEVEL {String(lesson.levelNumber).padStart(2, '0')} &bull; LESSON {lesson.order}
          </span>
          <span className="inline-flex items-center gap-1 text-emerald-100/80">
            <Clock className="h-3.5 w-3.5" /> {lesson.durationMinutes} min
          </span>
          <span className="inline-flex items-center gap-1 text-emerald-100/80">
            <Trophy className="h-3.5 w-3.5 text-[#e5c169]" /> +{lesson.xpReward} XP
          </span>
        </div>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">{loc(lesson.title)}</h1>
        <p className="mt-1.5 text-sm text-emerald-100/85">{loc(lesson.summary)}</p>
        <div className="mt-4 flex items-center gap-3">
          <ProgressBar value={pct} tone="gold" height="h-2" className="bg-white/15" />
          <span className="text-xs font-semibold tabular-nums text-[#e5c169]">{pct}%</span>
        </div>
      </div>

      {/* Uploaded Verified Lesson Audio Assets (if any) */}
      {audioAssets.length > 0 && (
        <Card className="space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Verified Lesson Audio Recordings
          </h3>
          <div className="flex flex-wrap gap-2">
            {audioAssets.map((a) => (
              <PlayAudioButton
                key={a.id}
                label={`${a.title} (${a.reciterName})`}
                size="md"
                track={{
                  id: a.id,
                  title: a.title,
                  reciterName: a.reciterName,
                  audioType: a.audioType,
                  url: a.storageUrl,
                  mimeType: a.mimeType,
                }}
              />
            ))}
          </div>
        </Card>
      )}

      {/* Interactive Sections */}
      {lesson.sections.map((sec, idx) => {
        const done = completedSections.has(sec.id) || lessonCompleted;
        const versesForSec = sec.surahNumber
          ? (referencedVerses[sec.surahNumber] || []).filter((v) => {
              if (!sec.verseRange) return true;
              return v.verseNumber >= sec.verseRange[0] && v.verseNumber <= sec.verseRange[1];
            })
          : [];

        return (
          <Card key={sec.id} className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#0b6b4f] dark:text-[#e5c169]">
                  Step {idx + 1} &bull; {sec.type.replace('_', ' ')}
                </div>
                <h2 className="mt-0.5 text-lg font-bold">{loc(sec.title)}</h2>
              </div>
              <button
                type="button"
                onClick={() => toggleSection(sec.id)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
              >
                {done ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <Circle className="h-4 w-4" />
                )}
                <span>{done ? 'Done' : 'Check'}</span>
              </button>
            </div>

            {sec.type === 'tip' ? (
              <div className="flex items-start gap-2.5 rounded-xl border border-[#c89b3c]/35 bg-[#c89b3c]/10 p-3.5 text-sm">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#8d6a1a] dark:text-[#e5c169]" />
                <p className="leading-relaxed">{loc(sec.body)}</p>
              </div>
            ) : (
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{loc(sec.body)}</p>
            )}

            {/* Interactive Drill Cards */}
            {sec.items && sec.items.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2">
                {sec.items.map((item) => (
                  <div
                    key={item.id}
                    className="surface-subtle flex flex-col justify-between gap-3 rounded-2xl p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <PlayAudioButton
                        size="xs"
                        label={t.lesson.listen}
                        track={{
                          id: `drill-${lesson.id}-${item.id}`,
                          title: item.transliteration,
                          subtitle: loc(lesson.title),
                          arabicText: item.arabic.replace(/[•⇄]/g, '، '),
                          audioType: lesson.type === 'alphabet' ? 'letter' : 'word',
                        }}
                      />
                      <div className="font-arabic text-right text-3xl text-[#063b2b] dark:text-[#f4e4b8]">
                        {item.arabic}
                      </div>
                    </div>

                    {item.breakdown && item.breakdown.length > 0 && (
                      <div
                        dir="rtl"
                        className="flex flex-wrap items-center gap-1.5 rounded-xl bg-[var(--bg-surface)] px-3 py-2"
                      >
                        {item.breakdown.map((chunk, ci) => (
                          <span
                            key={ci}
                            className="font-arabic-compact rounded-lg border border-[#c89b3c]/35 bg-[#c89b3c]/10 px-2.5 py-0.5 text-lg font-semibold"
                          >
                            {chunk}
                          </span>
                        ))}
                      </div>
                    )}

                    {item.forms && (
                      <div className="grid grid-cols-4 gap-1.5 text-center text-[10px]">
                        {(
                          [
                            ['Isolated', item.forms.isolated],
                            ['Initial', item.forms.initial],
                            ['Medial', item.forms.medial],
                            ['Final', item.forms.final],
                          ] as const
                        ).map(([lbl, glyph]) => (
                          <div key={lbl} className="rounded-lg bg-[var(--bg-surface)] py-1.5">
                            <div className="font-arabic-compact text-lg font-semibold">{glyph}</div>
                            <div className="text-[var(--text-secondary)]">{lbl}</div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="border-t border-[var(--border-subtle)] pt-2">
                      <div className="text-sm font-semibold">{item.transliteration}</div>
                      <div className="text-xs text-[var(--text-secondary)]">{loc(item.meaning)}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Embedded Verified Uthmani Quran Verses */}
            {versesForSec.length > 0 && (
              <div className="space-y-3">
                {versesForSec.map((v) => (
                  <div
                    key={v.id}
                    className="rounded-2xl border border-[#e5ddd0] bg-[#faf7f1] p-4 dark:border-[#1c3a30] dark:bg-[#091a14]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone="gold">{v.verseKey}</Badge>
                      <PlayAudioButton
                        size="xs"
                        label={t.lesson.listen}
                        track={{
                          id: `verse-${v.verseKey}`,
                          title: `Surah ${v.surahNumber}, Ayah ${v.verseNumber}`,
                          arabicText: v.textArabic,
                          audioType: 'verse',
                          verseKey: v.verseKey,
                        }}
                      />
                    </div>
                    <div className="font-arabic mt-3 text-right text-2xl sm:text-3xl">
                      {v.textArabic}
                    </div>
                    <div className="mt-2 text-xs italic text-[#0b6b4f] dark:text-[#e2be69]">
                      {v.transliteration}
                    </div>
                    <div className="mt-1 text-sm leading-relaxed text-[var(--text-primary)]">
                      {v.translations[language] || v.translations.en}
                    </div>
                  </div>
                ))}
                <div className="text-right">
                  <Link
                    to={`/quran?surah=${sec.surahNumber}`}
                    className="text-xs font-medium text-[#0b6b4f] hover:underline dark:text-[#e5c169]"
                  >
                    Open full Surah in Quran Reader →
                  </Link>
                </div>
              </div>
            )}
          </Card>
        );
      })}

      {/* Built-in Recitation Voice Recorder */}
      <VoiceRecorder
        title={loc(lesson.title)}
        targetArabic={recorderArabic}
        lessonId={lesson.id}
        surahNumber={lesson.surahNumber}
      />

      {/* Sticky Action Bar */}
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={() => void persistProgress(true)}
            loading={saving}
            variant={lessonCompleted ? 'secondary' : 'primary'}
            size="md"
          >
            <CheckCircle2 className="h-4 w-4" />
            {lessonCompleted ? t.lesson.completed : t.lesson.markComplete}
          </Button>
          {!lessonCompleted && completedSections.size > 0 && (
            <Button onClick={() => void persistProgress(false)} variant="outline" size="md">
              Save Progress ({pct}%)
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {lesson.relatedQuizId && (
            <Link to={`/quizzes?start=${lesson.relatedQuizId}`}>
              <Button variant="gold" size="md">
                <HelpCircle className="h-4 w-4" />
                {t.lesson.takeQuiz}
              </Button>
            </Link>
          )}
          {nextLesson && (
            <Link to={`/lessons/${nextLesson.id}`}>
              <Button variant="secondary" size="md">
                {t.lesson.nextLesson}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          )}
        </div>
      </Card>
    </div>
  );
}
