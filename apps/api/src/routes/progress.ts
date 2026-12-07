import { Router } from 'express';
import {
  offlineSyncBatchSchema,
  progressUpdateSchema,
  type LearningProgressEntity,
  type LessonEntity,
  type LevelEntity,
  type QuizAttemptEntity,
  type RecitationSubmissionEntity,
  type TeacherAssignmentEntity,
  type UserAchievementEntity,
  type UserProfileEntity,
} from '@qurvanta/shared';
import { getStore } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import {
  awardXpAndStreak,
  ensureUserProfile,
  gradeQuizAttempt,
  upsertLessonProgress,
} from '../services/progressService.js';
import { ACHIEVEMENT_DEFINITIONS } from '../db/data/quizzes.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

export const progressRouter = Router();

progressRouter.use(requireAuth);

progressRouter.get(
  '/dashboard',
  asyncHandler(async (req, res) => {
    const store = getStore();
    const uid = req.user!.id;

    const [profile, levels, lessons, progressList, attempts, achievements, assignments, recordings] =
      await Promise.all([
        ensureUserProfile(uid),
        store.list<LevelEntity>('levels', {
          filters: [{ field: 'published', op: '==', value: true }],
          orderBy: { field: 'number', direction: 'asc' },
        }),
        store.list<LessonEntity>('lessons', {
          filters: [{ field: 'published', op: '==', value: true }],
        }),
        store.list<LearningProgressEntity>('learningProgress', {
          filters: [{ field: 'userId', op: '==', value: uid }],
          orderBy: { field: 'lastAccessedAt', direction: 'desc' },
        }),
        store.list<QuizAttemptEntity>('quizAttempts', {
          filters: [{ field: 'userId', op: '==', value: uid }],
          orderBy: { field: 'submittedAt', direction: 'desc' },
          limit: 10,
        }),
        store.list<UserAchievementEntity>('userAchievements', {
          filters: [{ field: 'userId', op: '==', value: uid }],
          orderBy: { field: 'unlockedAt', direction: 'desc' },
        }),
        store.list<TeacherAssignmentEntity>('teacherAssignments', {
          filters: [{ field: 'studentId', op: '==', value: uid }],
          orderBy: { field: 'dueDate', direction: 'asc' },
        }),
        store.list<RecitationSubmissionEntity>('recitationSubmissions', {
          filters: [{ field: 'userId', op: '==', value: uid }],
          orderBy: { field: 'submittedAt', direction: 'desc' },
          limit: 5,
        }),
      ]);

    const sortedLessons = [...lessons].sort((a, b) =>
      a.levelNumber !== b.levelNumber ? a.levelNumber - b.levelNumber : a.order - b.order,
    );
    const progMap = new Map(progressList.map((p) => [p.lessonId, p]));
    const completedLessons = progressList.filter((p) => p.status === 'completed');

    // Find best "Continue Learning" lesson (in-progress first, then first incomplete, else last accessed)
    const inProgress = progressList.find((p) => p.status === 'in_progress');
    let continueLesson = inProgress
      ? sortedLessons.find((l) => l.id === inProgress.lessonId)
      : undefined;
    if (!continueLesson) {
      continueLesson = sortedLessons.find((l) => progMap.get(l.id)?.status !== 'completed');
    }
    if (!continueLesson) continueLesson = sortedLessons[0];

    const levelProgress = levels.map((lvl) => {
      const lvlLessons = sortedLessons.filter((l) => l.levelId === lvl.id);
      const done = lvlLessons.filter((l) => progMap.get(l.id)?.status === 'completed').length;
      return {
        levelId: lvl.id,
        levelNumber: lvl.number,
        code: lvl.code,
        title: lvl.title,
        totalLessons: lvlLessons.length,
        completedLessons: done,
        percent: lvlLessons.length > 0 ? Math.round((done / lvlLessons.length) * 100) : 0,
      };
    });

    const nowIso = new Date().toISOString();
    const revisionRecommendations = progressList
      .filter((p) => p.status === 'completed' && (!p.nextReviewAt || p.nextReviewAt <= nowIso || p.masteryScore < 80))
      .slice(0, 5)
      .map((p) => {
        const l = sortedLessons.find((x) => x.id === p.lessonId);
        return {
          lessonId: p.lessonId,
          levelNumber: p.levelNumber,
          title: l?.title,
          masteryScore: p.masteryScore,
          nextReviewAt: p.nextReviewAt,
          reviewCount: p.reviewCount,
        };
      });

    // If user completed lessons but none are overdue yet, suggest oldest completed for review
    if (revisionRecommendations.length === 0 && completedLessons.length > 0) {
      const oldest = [...completedLessons].sort((a, b) =>
        (a.lastAccessedAt || '').localeCompare(b.lastAccessedAt || ''),
      )[0]!;
      const l = sortedLessons.find((x) => x.id === oldest.lessonId);
      if (l) {
        revisionRecommendations.push({
          lessonId: oldest.lessonId,
          levelNumber: oldest.levelNumber,
          title: l.title,
          masteryScore: oldest.masteryScore,
          nextReviewAt: oldest.nextReviewAt,
          reviewCount: oldest.reviewCount,
        });
      }
    }

    const recentActivities = [
      ...progressList.slice(0, 6).map((p) => {
        const l = sortedLessons.find((x) => x.id === p.lessonId);
        return {
          id: `act-l-${p.id}`,
          type: p.status === 'completed' ? 'lesson_completed' : 'lesson_started',
          title: l?.title?.en || p.lessonId,
          detail: `${p.progressPercent}% • Level ${p.levelNumber}`,
          timestamp: p.lastAccessedAt,
          link: `/lessons/${p.lessonId}`,
        };
      }),
      ...attempts.slice(0, 4).map((a) => ({
        id: `act-q-${a.id}`,
        type: 'quiz_attempt',
        title: `Quiz Score: ${a.scorePercent}%`,
        detail: `${a.passed ? 'Passed' : 'Practice'} • +${a.xpAwarded} XP`,
        timestamp: a.submittedAt,
        link: '/quizzes',
      })),
    ]
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 8);

    const overallPercent =
      sortedLessons.length > 0
        ? Math.round((completedLessons.length / sortedLessons.length) * 100)
        : 0;

    res.json({
      profile,
      summary: {
        currentLevelNumber: profile.currentLevelNumber,
        overallPercent,
        completedLessonsCount: completedLessons.length,
        totalLessonsCount: sortedLessons.length,
        xp: profile.xp,
        streakDays: profile.streakDays,
        longestStreakDays: profile.longestStreakDays,
        dailyGoalMinutes: profile.dailyGoalMinutes,
        todayMinutesStudied: profile.todayMinutesStudied,
        totalMinutesStudied: profile.totalMinutesStudied,
        quizAveragePercent:
          attempts.length > 0
            ? Math.round(attempts.reduce((s, a) => s + a.scorePercent, 0) / attempts.length)
            : 0,
      },
      continueLesson: continueLesson
        ? {
            id: continueLesson.id,
            levelNumber: continueLesson.levelNumber,
            title: continueLesson.title,
            summary: continueLesson.summary,
            durationMinutes: continueLesson.durationMinutes,
            progressPercent: progMap.get(continueLesson.id)?.progressPercent || 0,
          }
        : null,
      levelProgress,
      revisionRecommendations,
      recentActivities,
      achievements,
      allAchievements: ACHIEVEMENT_DEFINITIONS,
      assignments: assignments.slice(0, 5),
      recentRecordings: recordings,
    });
  }),
);

progressRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const store = getStore();
    const items = await store.list<LearningProgressEntity>('learningProgress', {
      filters: [{ field: 'userId', op: '==', value: req.user!.id }],
      orderBy: { field: 'lastAccessedAt', direction: 'desc' },
    });
    res.json({ progress: items });
  }),
);

progressRouter.post(
  '/lesson',
  validateBody(progressUpdateSchema),
  asyncHandler(async (req, res) => {
    try {
      const result = await upsertLessonProgress(req.user!.id, req.body);
      res.json(result);
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('Lesson not found')) {
        throw ApiError.notFound(err.message);
      }
      throw err;
    }
  }),
);

/**
 * Robust idempotent batch synchronization endpoint for offline-first clients (IndexedDB queue).
 * Handles retries, deduplication via mutationId, and monotonic conflict resolution.
 */
progressRouter.post(
  '/sync',
  validateBody(offlineSyncBatchSchema),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const uid = req.user!.id;
    const results: {
      mutationId: string;
      status: 'synced' | 'deduplicated' | 'merged' | 'error';
      detail?: string;
    }[] = [];

    for (const mut of req.body.mutations) {
      try {
        if (mut.type === 'progress_update') {
          const parsed = progressUpdateSchema.parse({
            ...mut.payload,
            clientUpdatedAt: mut.clientTimestamp,
            clientMutationId: mut.mutationId,
          });
          const out = await upsertLessonProgress(uid, parsed);
          results.push({
            mutationId: mut.mutationId,
            status:
              out.conflictResolved === 'deduplicated'
                ? 'deduplicated'
                : out.conflictResolved === 'merged'
                  ? 'merged'
                  : 'synced',
          });
        } else if (mut.type === 'quiz_attempt') {
          const quizId = String(mut.payload.quizId || '');
          const answers = (mut.payload.answers || []) as {
            questionId: string;
            selectedOptionId?: string;
            matchedPairs?: { left: string; right: string }[];
          }[];
          const durationSeconds = Number(mut.payload.durationSeconds || 30);
          const out = await gradeQuizAttempt(uid, quizId, {
            answers,
            durationSeconds,
            clientMutationId: mut.mutationId,
          });
          results.push({
            mutationId: mut.mutationId,
            status: out.deduplicated ? 'deduplicated' : 'synced',
          });
        } else if (mut.type === 'bookmark_toggle') {
          const verseKey = String(mut.payload.verseKey || '');
          const wantBookmarked = Boolean(mut.payload.bookmarked);
          if (/^\d{1,3}:\d{1,3}$/.test(verseKey)) {
            const prof = await ensureUserProfile(uid);
            const set = new Set(prof.bookmarkedVerses || []);
            if (wantBookmarked) set.add(verseKey);
            else set.delete(verseKey);
            await store.update<UserProfileEntity>('userProfiles', uid, {
              bookmarkedVerses: Array.from(set),
            });
          }
          results.push({ mutationId: mut.mutationId, status: 'synced' });
        } else if (mut.type === 'study_minutes') {
          const mins = Math.min(180, Math.max(0, Number(mut.payload.minutes || 0)));
          await awardXpAndStreak(uid, Math.round(mins * 2), mins);
          results.push({ mutationId: mut.mutationId, status: 'synced' });
        }
      } catch (err) {
        results.push({
          mutationId: mut.mutationId,
          status: 'error',
          detail: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const profile = await ensureUserProfile(uid);
    res.json({
      syncedAt: new Date().toISOString(),
      results,
      profile,
    });
  }),
);
