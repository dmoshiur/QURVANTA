import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  HelpCircle,
  RotateCcw,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import type { PartialLocalizedText, QuizAttemptEntity, QuizEntity, QuizMatchPair } from '@qurvanta/shared';
import { useAuth } from '../contexts/AuthContext';
import { useOffline } from '../contexts/OfflineContext';
import { useToast } from '../contexts/ToastContext';
import { useI18n } from '../i18n';
import { api, ApiClientError } from '../lib/api';
import { offlineDb } from '../lib/db';
import { enqueueOfflineMutation, makeMutationId } from '../lib/sync';
import { PlayAudioButton } from '../components/audio/PlayAudioButton';
import { Badge, Button, Card, ProgressBar, Skeleton } from '../components/ui/Primitives';

interface QuizListItem extends QuizEntity {
  userBest: { scorePercent: number; passed: boolean; attempts: number } | null;
}

interface ReviewItem {
  questionId: string;
  correctOptionId?: string;
  pairs?: QuizMatchPair[];
  explanation: PartialLocalizedText;
}

export default function QuizzesPage() {
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const { t, loc } = useI18n();
  const { refreshStats } = useOffline();
  const toast = useToast();

  const [quizzes, setQuizzes] = useState<QuizListItem[]>([]);
  const [history, setHistory] = useState<QuizAttemptEntity[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeQuiz, setActiveQuiz] = useState<QuizEntity | null>(null);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [matchedPairs, setMatchedPairs] = useState<Record<string, Record<string, string>>>({});
  const [pickedLeft, setPickedLeft] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
    attempt: QuizAttemptEntity;
    reviewKey: ReviewItem[];
  } | null>(null);
  const startedAtRef = useRef<number>(Date.now());

  const loadQuizzes = async () => {
    setLoading(true);
    try {
      const res = await api.get<{ quizzes: QuizListItem[] }>('/api/quizzes');
      setQuizzes(res.quizzes);
      await offlineDb.putMany('quizzes', res.quizzes).catch(() => undefined);
      if (user) {
        const h = await api.get<{ attempts: QuizAttemptEntity[] }>('/api/quizzes/attempts/me');
        setHistory(h.attempts);
      }
      const startId = params.get('start');
      if (startId) {
        const found = res.quizzes.find((q) => q.id === startId);
        if (found) beginQuiz(found);
      }
    } catch {
      const cached = await offlineDb.getAll<QuizListItem>('quizzes');
      setQuizzes(cached);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadQuizzes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const beginQuiz = (quiz: QuizEntity) => {
    setActiveQuiz(quiz);
    setSelectedOptions({});
    setMatchedPairs({});
    setPickedLeft(null);
    setResult(null);
    startedAtRef.current = Date.now();
  };

  const exitQuiz = () => {
    setActiveQuiz(null);
    setResult(null);
    if (params.get('start')) setParams({});
    void loadQuizzes();
  };

  const shuffledRightByQ = useMemo(() => {
    const out: Record<string, string[]> = {};
    if (!activeQuiz) return out;
    for (const q of activeQuiz.questions) {
      if (q.pairs?.length) {
        // Deterministic shuffle so answers don't shift on re-render
        const rights = q.pairs.map((p) => p.right);
        out[q.id] = [...rights].sort((a, b) => a.localeCompare(b));
      }
    }
    return out;
  }, [activeQuiz]);

  const handleMatchClick = (qId: string, side: 'left' | 'right', value: string) => {
    if (side === 'left') {
      setPickedLeft((prev) => (prev === value ? null : value));
      return;
    }
    if (!pickedLeft) return;
    setMatchedPairs((prev) => ({
      ...prev,
      [qId]: { ...(prev[qId] || {}), [pickedLeft]: value },
    }));
    setPickedLeft(null);
  };

  const handleSubmit = async () => {
    if (!activeQuiz) return;
    if (!user) {
      toast.info('Sign in to submit quizzes and earn XP & achievements.');
      return;
    }

    const durationSeconds = Math.max(5, Math.round((Date.now() - startedAtRef.current) / 1000));
    const answers = activeQuiz.questions.map((q) => {
      if (q.pairs?.length) {
        const map = matchedPairs[q.id] || {};
        return {
          questionId: q.id,
          matchedPairs: Object.entries(map).map(([left, right]) => ({ left, right })),
        };
      }
      return {
        questionId: q.id,
        selectedOptionId: selectedOptions[q.id],
      };
    });

    const mutationId = makeMutationId('quiz');
    setSubmitting(true);
    try {
      const res = await api.post<{
        attempt: QuizAttemptEntity;
        reviewKey: ReviewItem[];
      }>(`/api/quizzes/${activeQuiz.id}/submit`, {
        durationSeconds,
        clientMutationId: mutationId,
        answers,
      });
      setResult(res);
      toast.success(
        res.attempt.passed
          ? `Passed with ${res.attempt.scorePercent}% (+${res.attempt.xpAwarded} XP)!`
          : `Score: ${res.attempt.scorePercent}% (+${res.attempt.xpAwarded} XP practice).`,
      );
    } catch (err) {
      if (err instanceof ApiClientError && err.isNetworkError) {
        await enqueueOfflineMutation(
          'quiz_attempt',
          { quizId: activeQuiz.id, durationSeconds, answers },
          mutationId,
        );
        await refreshStats();
        toast.info('Quiz queued offline — will be graded & synced automatically when online.');
        exitQuiz();
      } else {
        toast.error(err instanceof Error ? err.message : 'Quiz submission failed.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full rounded-2xl" />
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-44 rounded-2xl" />
          <Skeleton className="h-44 rounded-2xl" />
        </div>
      </div>
    );
  }

  // Active Quiz Runner View
  if (activeQuiz) {
    const answeredCount = activeQuiz.questions.filter((q) =>
      q.pairs?.length
        ? Object.keys(matchedPairs[q.id] || {}).length === q.pairs.length
        : Boolean(selectedOptions[q.id]),
    ).length;

    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <button
          type="button"
          onClick={exitQuiz}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to all quizzes
        </button>

        <div className="pattern-islamic rounded-3xl border border-[#c89b3c]/35 bg-[#063b2b] p-6 text-[#f8f5ee]">
          <Badge tone="gold" className="border-[#e5c169]/40 bg-[#04281d] text-[#e5c169]">
            LEVEL {String(activeQuiz.levelNumber).padStart(2, '0')} &bull; PASSING{' '}
            {activeQuiz.passingScorePercent}%
          </Badge>
          <h1 className="mt-2 text-2xl font-bold">{loc(activeQuiz.title)}</h1>
          <p className="mt-1 text-xs text-emerald-100/80">{loc(activeQuiz.description)}</p>
          <div className="mt-4 flex items-center gap-3">
            <ProgressBar
              value={answeredCount}
              max={activeQuiz.questions.length}
              tone="gold"
              className="bg-white/15"
            />
            <span className="text-xs font-semibold tabular-nums text-[#e5c169]">
              {answeredCount}/{activeQuiz.questions.length}
            </span>
          </div>
        </div>

        {/* Result summary card */}
        {result && (
          <Card
            className={`space-y-3 border-2 ${
              result.attempt.passed ? 'border-emerald-600/50' : 'border-amber-500/50'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {result.attempt.passed ? (
                  <CheckCircle2 className="h-10 w-10 text-emerald-600" />
                ) : (
                  <XCircle className="h-10 w-10 text-amber-600" />
                )}
                <div>
                  <h2 className="text-xl font-bold">
                    Score: {result.attempt.scorePercent}% ({result.attempt.earnedPoints}/
                    {result.attempt.totalPoints} pts)
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {result.attempt.passed ? 'Passed! Excellent effort.' : 'Keep practicing and try again.'}{' '}
                    &bull; <strong>+{result.attempt.xpAwarded} XP</strong> awarded
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => beginQuiz(activeQuiz)}>
                  <RotateCcw className="h-3.5 w-3.5" /> Retake
                </Button>
                <Button size="sm" onClick={exitQuiz}>
                  Done
                </Button>
              </div>
            </div>
          </Card>
        )}

        {/* Questions */}
        {activeQuiz.questions.map((q, idx) => {
          const graded = result?.attempt.answers.find((a) => a.questionId === q.id);
          const review = result?.reviewKey.find((r) => r.questionId === q.id);
          const currentMatches = matchedPairs[q.id] || {};

          return (
            <Card key={q.id} className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#0b6b4f] dark:text-[#e5c169]">
                  Question {idx + 1} &bull; {q.type.replace('_', ' ')} &bull; {q.points} pts
                </div>
                {graded && (
                  <Badge tone={graded.correct ? 'emerald' : 'rose'}>
                    {graded.correct ? 'Correct' : 'Review'}
                  </Badge>
                )}
              </div>

              <h3 className="text-base font-semibold">{loc(q.prompt)}</h3>

              {q.arabicPrompt && (
                <div className="font-arabic rounded-2xl bg-[var(--bg-subtle)] py-4 text-center text-4xl text-[#063b2b] dark:text-[#f2d68a]">
                  {q.arabicPrompt}
                </div>
              )}

              {q.audioTextFallback && (
                <PlayAudioButton
                  size="md"
                  label="Play Audio Prompt"
                  track={{
                    id: `quiz-audio-${q.id}`,
                    title: `Question ${idx + 1} audio prompt`,
                    arabicText: q.audioTextFallback,
                    audioType: 'letter',
                  }}
                />
              )}

              {/* Multiple choice options */}
              {q.options && q.options.length > 0 && (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {q.options.map((opt) => {
                    const picked = selectedOptions[q.id] === opt.id;
                    const isRight = review?.correctOptionId === opt.id;
                    let cls =
                      'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[#0b6b4f]/50';
                    if (result) {
                      if (isRight) cls = 'border-emerald-600 bg-emerald-600/12';
                      else if (picked && !isRight) cls = 'border-rose-600 bg-rose-600/12';
                    } else if (picked) {
                      cls = 'border-[#063b2b] bg-[#063b2b] text-white dark:bg-[#0d6f52]';
                    }
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={Boolean(result)}
                        onClick={() => setSelectedOptions((prev) => ({ ...prev, [q.id]: opt.id }))}
                        className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm font-medium transition-colors ${cls}`}
                      >
                        <span>{opt.label}</span>
                        {opt.arabic && (
                          <span className="font-arabic-compact text-2xl">{opt.arabic}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Matching pairs UI */}
              {q.pairs && q.pairs.length > 0 && (
                <div className="space-y-3">
                  <p className="text-xs text-[var(--text-secondary)]">
                    Tap an Arabic item on the left, then tap its matching label on the right.
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-2">
                      {q.pairs.map((p) => {
                        const isPicked = pickedLeft === p.left;
                        const assigned = currentMatches[p.left];
                        return (
                          <button
                            key={p.left}
                            type="button"
                            disabled={Boolean(result)}
                            onClick={() => handleMatchClick(q.id, 'left', p.left)}
                            className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-sm ${
                              isPicked
                                ? 'border-[#c89b3c] bg-[#c89b3c]/20'
                                : assigned
                                  ? 'border-emerald-600/50 bg-emerald-600/10'
                                  : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
                            }`}
                          >
                            <span className="font-arabic-compact text-2xl font-semibold">
                              {p.left}
                            </span>
                            {assigned && (
                              <span className="truncate text-[11px] font-medium text-[#0b6b4f] dark:text-[#e5c169]">
                                → {assigned}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                    <div className="space-y-2">
                      {(shuffledRightByQ[q.id] || []).map((rLabel) => {
                        const used = Object.values(currentMatches).includes(rLabel);
                        return (
                          <button
                            key={rLabel}
                            type="button"
                            disabled={Boolean(result)}
                            onClick={() => handleMatchClick(q.id, 'right', rLabel)}
                            className={`w-full rounded-xl border px-3 py-3 text-left text-xs font-medium ${
                              used
                                ? 'border-emerald-600/40 bg-emerald-600/8 opacity-75'
                                : pickedLeft
                                  ? 'border-[#0b6b4f]/50 bg-[var(--bg-canvas)] hover:bg-[#0b6b4f]/10'
                                  : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
                            }`}
                          >
                            <span className={/[\u0600-\u06FF]/.test(rLabel) ? 'font-arabic-compact text-xl' : ''}>
                              {rLabel}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {review && (
                <div className="rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs leading-relaxed">
                  <strong>Explanation:</strong> {loc(review.explanation)}
                </div>
              )}
            </Card>
          );
        })}

        {!result && (
          <div className="flex justify-end">
            <Button
              size="lg"
              variant="primary"
              loading={submitting}
              disabled={answeredCount < activeQuiz.questions.length}
              onClick={() => void handleSubmit()}
            >
              Submit Answers ({answeredCount}/{activeQuiz.questions.length})
            </Button>
          </div>
        )}
      </div>
    );
  }

  // Quiz Directory View
  return (
    <div className="space-y-6">
      <div>
        <Badge tone="gold">
          <HelpCircle className="h-3 w-3" /> INTERACTIVE ASSESSMENTS
        </Badge>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{t.nav.quizzes}</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Graded server-side against real curriculum records: multiple-choice, audio identification, letter &amp; word matching, Harakat drills, and daily revision challenges.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {quizzes.map((q) => (
          <Card key={q.id} className="flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <Badge tone={q.category === 'daily_challenge' ? 'gold' : 'emerald'}>
                  {q.category === 'daily_challenge' ? (
                    <>
                      <Sparkles className="h-3 w-3" /> Daily Challenge
                    </>
                  ) : (
                    `LEVEL ${String(q.levelNumber).padStart(2, '0')}`
                  )}
                </Badge>
                {q.userBest && (
                  <Badge tone={q.userBest.passed ? 'emerald' : 'amber'}>
                    Best: {q.userBest.scorePercent}%
                  </Badge>
                )}
              </div>
              <h2 className="mt-3 text-base font-bold">{loc(q.title)}</h2>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                {loc(q.description)}
              </p>
            </div>
            <div className="space-y-3 border-t border-[var(--border-subtle)] pt-3">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" /> {q.questions.length} Qs &bull; ~
                  {q.estimatedMinutes}m
                </span>
                <span className="inline-flex items-center gap-1 font-medium text-[#8d6a1a] dark:text-[#e5c169]">
                  <Trophy className="h-3.5 w-3.5" /> +{q.xpReward} XP
                </span>
              </div>
              <Button className="w-full" onClick={() => beginQuiz(q)}>
                {q.userBest ? 'Retake Quiz' : 'Start Quiz'}
              </Button>
            </div>
          </Card>
        ))}
      </div>

      {history.length > 0 && (
        <Card>
          <h2 className="mb-3 text-base font-semibold">Recent Quiz Attempts</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                <tr>
                  <th className="py-2 pr-3">Quiz</th>
                  <th className="py-2 pr-3">Score</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">XP</th>
                  <th className="py-2">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {history.slice(0, 10).map((a) => {
                  const q = quizzes.find((x) => x.id === a.quizId);
                  return (
                    <tr key={a.id}>
                      <td className="py-2.5 pr-3 font-medium">
                        {q ? loc(q.title) : a.quizId}
                      </td>
                      <td className="py-2.5 pr-3 font-semibold">{a.scorePercent}%</td>
                      <td className="py-2.5 pr-3">
                        <Badge tone={a.passed ? 'emerald' : 'amber'}>
                          {a.passed ? 'Passed' : 'Practice'}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-3 text-[#8d6a1a] dark:text-[#e5c169]">
                        +{a.xpAwarded}
                      </td>
                      <td className="py-2.5 text-[var(--text-secondary)]">
                        {new Date(a.submittedAt).toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
