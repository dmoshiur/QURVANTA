import { Router } from 'express';
import {
  isAdminRole,
  type AlphabetLetterEntity,
  type AudioAssetEntity,
  type CourseEntity,
  type LanguageEntity,
  type LessonEntity,
  type LevelEntity,
  type QuizEntity,
  type QuranSurahEntity,
  type QuranVerseEntity,
  type TajweedRuleEntity,
  type WordEntity,
} from '@qurvanta/shared';
import { getStore } from '../db/index.js';
import { optionalAuth } from '../middleware/auth.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

export const curriculumRouter = Router();

curriculumRouter.get(
  '/languages',
  asyncHandler(async (_req, res) => {
    const store = getStore();
    const languages = await store.list<LanguageEntity>('languages', {
      filters: [{ field: 'enabled', op: '==', value: true }],
      orderBy: { field: 'sortOrder', direction: 'asc' },
    });
    res.json({ languages });
  }),
);

curriculumRouter.get(
  '/courses',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const includeUnpublished = Boolean(req.user && isAdminRole(req.user.role));
    const courses = await store.list<CourseEntity>('courses', {
      filters: includeUnpublished ? undefined : [{ field: 'published', op: '==', value: true }],
      orderBy: { field: 'order', direction: 'asc' },
    });
    const levels = await store.list<LevelEntity>('levels', {
      filters: includeUnpublished ? undefined : [{ field: 'published', op: '==', value: true }],
      orderBy: { field: 'number', direction: 'asc' },
    });
    const lessons = await store.list<LessonEntity>('lessons', {
      filters: includeUnpublished ? undefined : [{ field: 'published', op: '==', value: true }],
      orderBy: { field: 'order', direction: 'asc' },
    });

    const levelsWithLessons = levels.map((lvl) => ({
      ...lvl,
      lessons: lessons
        .filter((l) => l.levelId === lvl.id)
        .sort((a, b) => a.order - b.order)
        .map(({ sections, ...summary }) => ({
          ...summary,
          sectionCount: sections.length,
        })),
    }));

    res.json({ courses, levels: levelsWithLessons });
  }),
);

curriculumRouter.get(
  '/levels/:levelId',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const level = await store.getById<LevelEntity>('levels', String(req.params.levelId));
    if (!level) throw ApiError.notFound('Level not found');
    const includeUnpublished = Boolean(req.user && isAdminRole(req.user.role));
    if (!level.published && !includeUnpublished) throw ApiError.notFound('Level not found');

    const lessons = await store.list<LessonEntity>('lessons', {
      filters: [
        { field: 'levelId', op: '==', value: level.id },
        ...(includeUnpublished ? [] : [{ field: 'published', op: '==' as const, value: true }]),
      ],
      orderBy: { field: 'order', direction: 'asc' },
    });
    res.json({ level, lessons });
  }),
);

curriculumRouter.get(
  '/lessons/:lessonId',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const lesson = await store.getById<LessonEntity>('lessons', String(req.params.lessonId));
    if (!lesson) throw ApiError.notFound('Lesson not found');
    const includeUnpublished = Boolean(req.user && isAdminRole(req.user.role));
    if (!lesson.published && !includeUnpublished) throw ApiError.notFound('Lesson not found');

    const level = await store.getById<LevelEntity>('levels', lesson.levelId);
    const siblingLessons = await store.list<LessonEntity>('lessons', {
      filters: [
        { field: 'levelId', op: '==', value: lesson.levelId },
        ...(includeUnpublished ? [] : [{ field: 'published', op: '==' as const, value: true }]),
      ],
      orderBy: { field: 'order', direction: 'asc' },
    });

    // Attach verified verses for any section referencing a Surah
    const surahNums = new Set<number>();
    if (lesson.surahNumber) surahNums.add(lesson.surahNumber);
    for (const s of lesson.sections) {
      if (s.surahNumber) surahNums.add(s.surahNumber);
    }

    const referencedVerses: Record<number, QuranVerseEntity[]> = {};
    for (const num of surahNums) {
      referencedVerses[num] = await store.list<QuranVerseEntity>('quranVerses', {
        filters: [{ field: 'surahNumber', op: '==', value: num }],
        orderBy: { field: 'verseNumber', direction: 'asc' },
      });
    }

    const audioAssets = await store.list<AudioAssetEntity>('audioAssets', {
      filters: [{ field: 'lessonId', op: '==', value: lesson.id }],
    });

    res.json({
      lesson,
      level,
      siblingLessons: siblingLessons.map((s) => ({
        id: s.id,
        order: s.order,
        title: s.title,
        durationMinutes: s.durationMinutes,
      })),
      referencedVerses,
      audioAssets,
    });
  }),
);

curriculumRouter.get(
  '/alphabet',
  asyncHandler(async (_req, res) => {
    const store = getStore();
    const letters = await store.list<AlphabetLetterEntity>('alphabet', {
      orderBy: { field: 'order', direction: 'asc' },
    });
    res.json({ letters });
  }),
);

curriculumRouter.get(
  '/words',
  asyncHandler(async (req, res) => {
    const store = getStore();
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const levelNumber = req.query.levelNumber ? Number(req.query.levelNumber) : undefined;
    const filters = [];
    if (category) filters.push({ field: 'category', op: '==' as const, value: category });
    if (levelNumber && Number.isFinite(levelNumber)) {
      filters.push({ field: 'levelNumber', op: '==' as const, value: levelNumber });
    }
    const words = await store.list<WordEntity>('words', {
      filters: filters.length ? filters : undefined,
    });
    res.json({ words });
  }),
);

curriculumRouter.get(
  '/tajweed',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const includeUnpublished = Boolean(req.user && isAdminRole(req.user.role));
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const filters = [];
    if (!includeUnpublished) filters.push({ field: 'published', op: '==' as const, value: true });
    if (category) filters.push({ field: 'category', op: '==' as const, value: category });
    const rules = await store.list<TajweedRuleEntity>('tajweedRules', {
      filters: filters.length ? filters : undefined,
      orderBy: { field: 'order', direction: 'asc' },
    });
    res.json({ rules });
  }),
);

/**
 * Downloadable Offline Learning Package for a specific Level (or all levels).
 * Stored in client IndexedDB for full offline study without internet access.
 */
curriculumRouter.get(
  '/offline-package/:levelId',
  asyncHandler(async (req, res) => {
    const store = getStore();
    const levelId = String(req.params.levelId);
    const level = await store.getById<LevelEntity>('levels', levelId);
    if (!level || !level.published) throw ApiError.notFound('Level not found');

    const [lessons, quizzes, words, alphabet, tajweedRules] = await Promise.all([
      store.list<LessonEntity>('lessons', {
        filters: [
          { field: 'levelId', op: '==', value: levelId },
          { field: 'published', op: '==', value: true },
        ],
        orderBy: { field: 'order', direction: 'asc' },
      }),
      store.list<QuizEntity>('quizzes', {
        filters: [
          { field: 'levelId', op: '==', value: levelId },
          { field: 'published', op: '==', value: true },
        ],
      }),
      store.list<WordEntity>('words', {
        filters: [{ field: 'levelNumber', op: '==', value: level.number }],
      }),
      level.number <= 2
        ? store.list<AlphabetLetterEntity>('alphabet', { orderBy: { field: 'order', direction: 'asc' } })
        : Promise.resolve([]),
      level.number === 7
        ? store.list<TajweedRuleEntity>('tajweedRules', {
            filters: [{ field: 'published', op: '==', value: true }],
            orderBy: { field: 'order', direction: 'asc' },
          })
        : Promise.resolve([]),
    ]);

    const surahNums = new Set<number>();
    for (const l of lessons) {
      if (l.surahNumber) surahNums.add(l.surahNumber);
      for (const s of l.sections) if (s.surahNumber) surahNums.add(s.surahNumber);
    }

    const surahs: QuranSurahEntity[] = [];
    const verses: QuranVerseEntity[] = [];
    for (const n of surahNums) {
      const s = await store.findOne<QuranSurahEntity>('quranSurahs', 'number', n);
      if (s) surahs.push(s);
      const vs = await store.list<QuranVerseEntity>('quranVerses', {
        filters: [{ field: 'surahNumber', op: '==', value: n }],
        orderBy: { field: 'verseNumber', direction: 'asc' },
      });
      verses.push(...vs);
    }

    const allAudio = await store.list<AudioAssetEntity>('audioAssets');
    const lessonIds = new Set(lessons.map((l) => l.id));
    const audioAssets = allAudio.filter(
      (a) => (a.lessonId && lessonIds.has(a.lessonId)) || (a.surahNumber && surahNums.has(a.surahNumber)),
    );

    const payload = {
      packageVersion: '1.0.0',
      generatedAt: new Date().toISOString(),
      level,
      lessons,
      quizzes,
      words,
      alphabet,
      tajweedRules,
      surahs,
      verses,
      audioAssets,
    };

    res.json(payload);
  }),
);
