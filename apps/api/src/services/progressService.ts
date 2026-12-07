import crypto from 'node:crypto';
import type {
  LearningProgressEntity,
  LessonEntity,
  NotificationEntity,
  QuizAttemptEntity,
  UserAchievementEntity,
  UserProfileEntity,
} from '@qurvanta/shared';
import { getStore } from '../db/index.js';
import { ACHIEVEMENT_DEFINITIONS } from '../db/data/quizzes.js';

export async function ensureUserProfile(userId: string, preferredLanguage: UserProfileEntity['preferredLanguage'] = 'en'): Promise<UserProfileEntity> {
  const store = getStore();
  const existing = await store.getById<UserProfileEntity>('userProfiles', userId);
  if (existing) return existing;
  const now = new Date().toISOString();
  return store.upsert<UserProfileEntity>('userProfiles', {
    id: userId,
    userId,
    preferredLanguage,
    theme: 'light',
    dailyGoalMinutes: 15,
    arabicFontSize: 'lg',
    showTransliteration: true,
    showTranslation: true,
    showWordByWord: false,
    preferredReciter: 'Verified Local',
    xp: 0,
    streakDays: 0,
    longestStreakDays: 0,
    currentLevelNumber: 1,
    currentLessonId: 'lesson-01-01',
    todayMinutesStudied: 0,
    totalMinutesStudied: 0,
    bookmarkedVerses: [],
    linkedStudentIds: [],
    emailRemindersEnabled: true,
    createdAt: now,
    updatedAt: now,
  });
}

function isoDateUtc(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

function dayDiffUtc(fromDate: string, toDate: string): number {
  const a = Date.parse(`${fromDate}T00:00:00.000Z`);
  const b = Date.parse(`${toDate}T00:00:00.000Z`);
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

export async function awardXpAndStreak(
  userId: string,
  xpDelta: number,
  minutesDelta = 0,
  extraPatch?: Partial<UserProfileEntity>,
): Promise<UserProfileEntity> {
  const store = getStore();
  const profile = await ensureUserProfile(userId);
  const today = isoDateUtc();

  let streakDays = profile.streakDays || 0;
  let todayMinutes = profile.todayMinutesStudied || 0;

  if (!profile.lastStudyDate) {
    streakDays = 1;
    todayMinutes = minutesDelta;
  } else if (profile.lastStudyDate === today) {
    todayMinutes += minutesDelta;
    if (streakDays === 0) streakDays = 1;
  } else {
    const gap = dayDiffUtc(profile.lastStudyDate, today);
    streakDays = gap === 1 ? streakDays + 1 : 1;
    todayMinutes = minutesDelta;
  }

  const longestStreakDays = Math.max(profile.longestStreakDays || 0, streakDays);
  const updated = (await store.update<UserProfileEntity>('userProfiles', userId, {
    ...extraPatch,
    xp: Math.max(0, (profile.xp || 0) + xpDelta),
    streakDays,
    longestStreakDays,
    lastStudyDate: today,
    todayMinutesStudied: Math.round(todayMinutes * 10) / 10,
    totalMinutesStudied: Math.round(((profile.totalMinutesStudied || 0) + minutesDelta) * 10) / 10,
  }))!;

  if (streakDays >= 3) {
    await unlockAchievement(userId, 'streak_3');
  }

  return updated;
}

export async function unlockAchievement(userId: string, code: string): Promise<UserAchievementEntity | null> {
  const def = ACHIEVEMENT_DEFINITIONS.find((a) => a.code === code);
  if (!def) return null;
  const store = getStore();
  const docId = `${userId}__${code}`;
  const existing = await store.getById<UserAchievementEntity>('userAchievements', docId);
  if (existing) return null;

  const now = new Date().toISOString();
  const created = await store.upsert<UserAchievementEntity>('userAchievements', {
    id: docId,
    userId,
    code: def.code,
    title: def.title,
    description: def.description,
    icon: def.icon,
    xpBonus: def.xpBonus,
    unlockedAt: now,
    createdAt: now,
    updatedAt: now,
  });

  const profile = await ensureUserProfile(userId);
  await store.update<UserProfileEntity>('userProfiles', userId, {
    xp: (profile.xp || 0) + def.xpBonus,
  });

  await createNotification(userId, {
    type: 'achievement',
    title: `Achievement Unlocked: ${def.title.en}`,
    message: `${def.description.en} (+${def.xpBonus} XP)`,
    link: '/dashboard',
  });

  return created;
}

export async function createNotification(
  userId: string,
  input: { type: NotificationEntity['type']; title: string; message: string; link?: string },
): Promise<NotificationEntity> {
  const store = getStore();
  const now = new Date().toISOString();
  return store.upsert<NotificationEntity>('notifications', {
    id: `ntf-${crypto.randomUUID()}`,
    userId,
    type: input.type,
    title: input.title,
    message: input.message,
    link: input.link,
    read: false,
    createdAt: now,
    updatedAt: now,
  });
}

/**
 * Simple spaced-repetition interval calculator (days: 1 -> 3 -> 7 -> 14 -> 30).
 */
export function computeNextReviewDate(reviewCount: number, masteryScore: number): string {
  const schedule = [1, 3, 7, 14, 30];
  let idx = Math.min(schedule.length - 1, Math.max(0, reviewCount));
  if (masteryScore < 65) idx = 0;
  const days = schedule[idx]!;
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

export async function upsertLessonProgress(
  userId: string,
  input: {
    lessonId: string;
    status?: 'not_started' | 'in_progress' | 'completed';
    progressPercent: number;
    completedSectionIds?: string[];
    timeSpentDeltaSeconds?: number;
    masteryScore?: number;
    clientUpdatedAt?: string;
    clientMutationId?: string;
  },
): Promise<{
  progress: LearningProgressEntity;
  newlyCompleted: boolean;
  xpAwarded: number;
  conflictResolved: 'merged' | 'applied' | 'deduplicated';
  unlockedAchievements: UserAchievementEntity[];
}> {
  const store = getStore();
  const lesson = await store.getById<LessonEntity>('lessons', input.lessonId);
  if (!lesson) {
    throw new Error(`Lesson not found: ${input.lessonId}`);
  }

  const docId = `${userId}__${lesson.id}`;
  const existing = await store.getById<LearningProgressEntity>('learningProgress', docId);
  const now = new Date().toISOString();

  if (input.clientMutationId && existing?.clientMutationId === input.clientMutationId) {
    return {
      progress: existing,
      newlyCompleted: false,
      xpAwarded: 0,
      conflictResolved: 'deduplicated',
      unlockedAchievements: [],
    };
  }

  // Monotonic merge conflict resolution: never downgrade completed lessons or lose completed sections
  const mergedSections = Array.from(
    new Set([...(existing?.completedSectionIds || []), ...(input.completedSectionIds || [])]),
  );
  const mergedPercent = Math.min(100, Math.max(existing?.progressPercent || 0, Math.round(input.progressPercent)));
  const alreadyCompleted = existing?.status === 'completed';
  const wantsComplete = input.status === 'completed' || mergedPercent >= 100;
  const nextStatus: LearningProgressEntity['status'] =
    alreadyCompleted || wantsComplete
      ? 'completed'
      : mergedPercent > 0 || mergedSections.length > 0
        ? 'in_progress'
        : 'not_started';

  const newlyCompleted = !alreadyCompleted && nextStatus === 'completed';
  const deltaSec = Math.max(0, input.timeSpentDeltaSeconds || 0);
  const masteryScore = Math.max(
    existing?.masteryScore || 0,
    input.masteryScore ?? (nextStatus === 'completed' ? 85 : mergedPercent),
  );
  const reviewCount = newlyCompleted
    ? (existing?.reviewCount || 0) + 1
    : alreadyCompleted && wantsComplete && deltaSec > 0
      ? (existing?.reviewCount || 1) + 1
      : existing?.reviewCount || 0;

  const isOlderClient =
    Boolean(input.clientUpdatedAt && existing?.clientUpdatedAt && input.clientUpdatedAt < existing.clientUpdatedAt);

  const progress = await store.upsert<LearningProgressEntity>('learningProgress', {
    id: docId,
    userId,
    lessonId: lesson.id,
    levelId: lesson.levelId,
    levelNumber: lesson.levelNumber,
    status: nextStatus,
    progressPercent: nextStatus === 'completed' ? 100 : mergedPercent,
    completedSectionIds: mergedSections,
    timeSpentSeconds: (existing?.timeSpentSeconds || 0) + deltaSec,
    masteryScore,
    reviewCount,
    completedAt: existing?.completedAt || (newlyCompleted ? now : undefined),
    lastAccessedAt: now,
    nextReviewAt: nextStatus === 'completed' ? computeNextReviewDate(reviewCount, masteryScore) : existing?.nextReviewAt,
    clientUpdatedAt: isOlderClient ? existing?.clientUpdatedAt : input.clientUpdatedAt || now,
    clientMutationId: input.clientMutationId || existing?.clientMutationId,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  });

  const xpAwarded = newlyCompleted ? lesson.xpReward : deltaSec >= 30 ? 5 : 0;
  const minutesDelta = deltaSec > 0 ? deltaSec / 60 : newlyCompleted ? Math.min(lesson.durationMinutes, 10) : 0;

  // Determine current level based on completed lessons
  const allUserProgress = await store.list<LearningProgressEntity>('learningProgress', {
    filters: [{ field: 'userId', op: '==', value: userId }],
  });
  const completedCount = allUserProgress.filter((p) => p.status === 'completed').length;
  const maxCompletedLevel = allUserProgress
    .filter((p) => p.status === 'completed')
    .reduce((acc, p) => Math.max(acc, p.levelNumber), 1);

  await awardXpAndStreak(userId, xpAwarded, minutesDelta, {
    currentLessonId: lesson.id,
    currentLevelNumber: Math.min(8, Math.max(lesson.levelNumber, maxCompletedLevel)),
  });

  const unlocked: UserAchievementEntity[] = [];
  if (completedCount >= 1) {
    const a = await unlockAchievement(userId, 'first_lesson');
    if (a) unlocked.push(a);
  }
  if (completedCount >= 5) {
    const a = await unlockAchievement(userId, 'five_lessons');
    if (a) unlocked.push(a);
  }

  return {
    progress,
    newlyCompleted,
    xpAwarded,
    conflictResolved: isOlderClient ? 'merged' : 'applied',
    unlockedAchievements: unlocked,
  };
}

export async function gradeQuizAttempt(
  userId: string,
  quizId: string,
  input: {
    durationSeconds: number;
    clientMutationId?: string;
    answers: {
      questionId: string;
      selectedOptionId?: string;
      matchedPairs?: { left: string; right: string }[];
    }[];
  },
): Promise<{ attempt: QuizAttemptEntity; deduplicated: boolean; unlockedAchievements: UserAchievementEntity[] }> {
  const store = getStore();
  if (input.clientMutationId) {
    const existing = await store.findOne<QuizAttemptEntity>(
      'quizAttempts',
      'clientMutationId',
      input.clientMutationId,
    );
    if (existing && existing.userId === userId) {
      return { attempt: existing, deduplicated: true, unlockedAchievements: [] };
    }
  }

  const quiz = await store.getById<import('@qurvanta/shared').QuizEntity>('quizzes', quizId);
  if (!quiz) throw new Error(`Quiz not found: ${quizId}`);

  const ansMap = new Map(input.answers.map((a) => [a.questionId, a]));
  let totalPoints = 0;
  let earnedPoints = 0;
  const gradedAnswers: QuizAttemptEntity['answers'] = [];

  for (const q of quiz.questions) {
    totalPoints += q.points;
    const submitted = ansMap.get(q.id);
    let correct = false;
    if (submitted) {
      if (q.pairs && q.pairs.length > 0) {
        const subPairs = submitted.matchedPairs || [];
        correct =
          subPairs.length === q.pairs.length &&
          q.pairs.every((exp) =>
            subPairs.some((sp) => sp.left.trim() === exp.left.trim() && sp.right.trim() === exp.right.trim()),
          );
      } else if (q.correctOptionId) {
        correct = submitted.selectedOptionId === q.correctOptionId;
      }
    }
    const pts = correct ? q.points : 0;
    earnedPoints += pts;
    gradedAnswers.push({
      questionId: q.id,
      selectedOptionId: submitted?.selectedOptionId,
      matchedPairs: submitted?.matchedPairs,
      correct,
      pointsEarned: pts,
    });
  }

  const scorePercent = totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 100) : 0;
  const passed = scorePercent >= quiz.passingScorePercent;
  const xpAwarded = passed ? quiz.xpReward : Math.round(quiz.xpReward * 0.25);
  const now = new Date().toISOString();

  const attempt = await store.upsert<QuizAttemptEntity>('quizAttempts', {
    id: `qat-${crypto.randomUUID()}`,
    userId,
    quizId: quiz.id,
    levelNumber: quiz.levelNumber,
    scorePercent,
    earnedPoints,
    totalPoints,
    passed,
    xpAwarded,
    durationSeconds: input.durationSeconds,
    answers: gradedAnswers,
    submittedAt: now,
    clientMutationId: input.clientMutationId,
    createdAt: now,
    updatedAt: now,
  });

  await awardXpAndStreak(userId, xpAwarded, Math.max(1, input.durationSeconds / 60));

  const unlocked: UserAchievementEntity[] = [];
  if (passed) {
    const a = await unlockAchievement(userId, 'first_quiz_pass');
    if (a) unlocked.push(a);
  }
  if (scorePercent === 100) {
    const a = await unlockAchievement(userId, 'perfect_quiz');
    if (a) unlocked.push(a);
  }

  return { attempt, deduplicated: false, unlockedAchievements: unlocked };
}
