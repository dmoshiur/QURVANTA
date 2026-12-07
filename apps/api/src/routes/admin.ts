import crypto from 'node:crypto';
import { Router } from 'express';
import {
  accountStatusSchema,
  emailConfigSchema,
  storageConfigSchema,
  testEmailSchema,
  userRoleSchema,
  verificationStatusSchema,
  type AlphabetLetterEntity,
  type AuditLogEntity,
  type CourseEntity,
  type EmailLogEntity,
  type LanguageEntity,
  type LearningProgressEntity,
  type LessonEntity,
  type LevelEntity,
  type QuizAttemptEntity,
  type QuizEntity,
  type QuranSurahEntity,
  type QuranTranslationEntity,
  type QuranVerseEntity,
  type RecitationSubmissionEntity,
  type SystemSettingsEntity,
  type TajweedRuleEntity,
  type UserEntity,
  type UserProfileEntity,
} from '@qurvanta/shared';
import { z } from 'zod';
import { getFirebaseAuth } from '../config/firebase.js';
import { getStore } from '../db/index.js';
import { recordAuditLog } from '../middleware/audit.js';
import { requireAuth, toSafeUser } from '../middleware/auth.js';
import { requirePermission, requireRoles } from '../middleware/rbac.js';
import { validateBody } from '../middleware/validate.js';
import {
  getResolvedEmailConfig,
  getSanitizedEmailConfig,
  saveEmailConfig,
  sendTemplatedEmail,
} from '../services/email/emailService.js';
import { verifySmtpConnection } from '../services/email/smtpProvider.js';
import { ensureUserProfile } from '../services/progressService.js';
import {
  getSanitizedStorageConfig,
  saveStorageConfig,
  storageService,
} from '../services/storage/index.js';
import { hashPassword } from '../utils/crypto.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

export const adminRouter = Router();
adminRouter.use(requireAuth, requireRoles('admin', 'super_admin'));

// -----------------------------------------------------------------------------
// 1. Dashboard Analytics
// -----------------------------------------------------------------------------
adminRouter.get(
  '/analytics',
  requirePermission('admin:analytics'),
  asyncHandler(async (_req, res) => {
    const store = getStore();
    const [
      users,
      coursesCount,
      levelsCount,
      lessons,
      quizzesCount,
      attempts,
      progress,
      audioCount,
      submissions,
      emailLogs,
      surahs,
      versesCount,
      tajweedRules,
    ] = await Promise.all([
      store.list<UserEntity>('users'),
      store.count('courses'),
      store.count('levels'),
      store.list<LessonEntity>('lessons'),
      store.count('quizzes'),
      store.list<QuizAttemptEntity>('quizAttempts'),
      store.list<LearningProgressEntity>('learningProgress'),
      store.count('audioAssets'),
      store.list<RecitationSubmissionEntity>('recitationSubmissions'),
      store.list<EmailLogEntity>('emailLogs'),
      store.list<QuranSurahEntity>('quranSurahs'),
      store.count('quranVerses'),
      store.list<TajweedRuleEntity>('tajweedRules'),
    ]);

    const roleBreakdown = users.reduce<Record<string, number>>((acc, u) => {
      acc[u.role] = (acc[u.role] || 0) + 1;
      return acc;
    }, {});

    const completedLessons = progress.filter((p) => p.status === 'completed').length;
    const avgQuizScore = attempts.length
      ? Math.round(attempts.reduce((s, a) => s + a.scorePercent, 0) / attempts.length)
      : 0;
    const pendingSubmissions = submissions.filter((s) => s.status === 'pending_review').length;
    const pendingScholarReview =
      tajweedRules.filter((r) => r.verificationStatus === 'pending_review').length +
      lessons.filter((l) => l.verificationStatus === 'pending_review').length;

    res.json({
      kpis: {
        totalUsers: users.length,
        activeUsers: users.filter((u) => u.status === 'active').length,
        roleBreakdown,
        coursesCount,
        levelsCount,
        totalLessons: lessons.length,
        publishedLessons: lessons.filter((l) => l.published).length,
        quizzesCount,
        quizAttemptsCount: attempts.length,
        avgQuizScore,
        completedLessonRecords: completedLessons,
        audioAssetsCount: audioCount,
        recitationSubmissionsCount: submissions.length,
        pendingSubmissions,
        fullSurahsLoaded: surahs.filter((s) => s.hasFullText).length,
        totalVersesLoaded: versesCount,
        pendingScholarReview,
        emailsSent: emailLogs.filter((e) => e.status === 'sent').length,
        emailsDryRun: emailLogs.filter((e) => e.status === 'dry_run').length,
        emailsFailed: emailLogs.filter((e) => e.status === 'failed').length,
      },
      dataStoreMode: store.mode,
    });
  }),
);

// -----------------------------------------------------------------------------
// 2 & 3. User & Teacher Management (RBAC)
// -----------------------------------------------------------------------------
adminRouter.get(
  '/users',
  requirePermission('admin:users'),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const role = typeof req.query.role === 'string' ? req.query.role : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const page = Number(req.query.page || 1);
    const pageSize = Number(req.query.pageSize || 50);

    let users = await store.list<UserEntity>('users', {
      orderBy: { field: 'createdAt', direction: 'desc' },
    });
    if (role) users = users.filter((u) => u.role === role);
    if (q) {
      users = users.filter(
        (u) => u.email.toLowerCase().includes(q) || u.displayName.toLowerCase().includes(q),
      );
    }

    const profiles = await store.list<UserProfileEntity>('userProfiles');
    const profMap = new Map(profiles.map((p) => [p.userId, p]));

    const total = users.length;
    const start = (Math.max(1, page) - 1) * pageSize;
    const items = users.slice(start, start + pageSize).map((u) => ({
      ...toSafeUser(u),
      xp: profMap.get(u.id)?.xp || 0,
      streakDays: profMap.get(u.id)?.streakDays || 0,
      currentLevelNumber: profMap.get(u.id)?.currentLevelNumber || 1,
      linkedStudentIds: profMap.get(u.id)?.linkedStudentIds || [],
    }));

    res.json({ items, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) });
  }),
);

const createUserSchema = z.object({
  email: z.string().trim().email().max(180),
  password: z.string().min(8).max(128),
  displayName: z.string().trim().min(2).max(80),
  role: userRoleSchema,
  assignedTeacherId: z.string().optional(),
});

adminRouter.post(
  '/users',
  requirePermission('admin:users'),
  validateBody(createUserSchema),
  asyncHandler(async (req, res) => {
    if (req.body.role === 'super_admin' && req.user!.role !== 'super_admin') {
      throw ApiError.forbidden('Only a Super Admin can create another Super Admin.');
    }
    const store = getStore();
    const email = req.body.email.toLowerCase();
    if (await store.findOne<UserEntity>('users', 'email', email)) {
      throw ApiError.conflict('Email already registered.');
    }

    const now = new Date().toISOString();
    const user: UserEntity = {
      id: `usr-${crypto.randomUUID()}`,
      email,
      displayName: req.body.displayName,
      role: req.body.role,
      status: 'active',
      emailVerified: true,
      authProvider: 'local',
      assignedTeacherId: req.body.assignedTeacherId,
      passwordHash: await hashPassword(req.body.password),
      createdAt: now,
      updatedAt: now,
    };

    const fbAuth = getFirebaseAuth();
    if (fbAuth) {
      const fbUser = await fbAuth.createUser({
        email,
        password: req.body.password,
        displayName: req.body.displayName,
        emailVerified: true,
      });
      await fbAuth.setCustomUserClaims(fbUser.uid, { role: user.role });
      user.id = fbUser.uid;
      user.firebaseUid = fbUser.uid;
      user.authProvider = 'firebase';
    }

    await store.upsert('users', user);
    await ensureUserProfile(user.id);

    await recordAuditLog({
      req,
      action: 'admin.user.create',
      entityType: 'user',
      entityId: user.id,
      summary: `Created ${user.role} account ${user.email}`,
    });

    res.status(201).json({ user: toSafeUser(user) });
  }),
);

const updateUserSchema = z.object({
  displayName: z.string().trim().min(2).max(80).optional(),
  role: userRoleSchema.optional(),
  status: accountStatusSchema.optional(),
  emailVerified: z.boolean().optional(),
  assignedTeacherId: z.string().nullable().optional(),
  linkedStudentIds: z.array(z.string()).optional(),
});

adminRouter.patch(
  '/users/:id',
  requirePermission('admin:users'),
  validateBody(updateUserSchema),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const target = await store.getById<UserEntity>('users', String(req.params.id));
    if (!target) throw ApiError.notFound('User not found');

    if (
      (target.role === 'super_admin' || req.body.role === 'super_admin') &&
      req.user!.role !== 'super_admin'
    ) {
      throw ApiError.forbidden('Only Super Admins may modify Super Admin roles.');
    }

    const { linkedStudentIds, assignedTeacherId, ...rest } = req.body;
    const patch: Partial<UserEntity> = { ...rest };
    if (assignedTeacherId !== undefined) {
      patch.assignedTeacherId = assignedTeacherId || undefined;
    }

    const updated = (await store.update<UserEntity>('users', target.id, patch))!;
    if (linkedStudentIds !== undefined) {
      await ensureUserProfile(target.id);
      await store.update<UserProfileEntity>('userProfiles', target.id, { linkedStudentIds });
    }

    const fbAuth = getFirebaseAuth();
    if (fbAuth && target.firebaseUid && req.body.role) {
      await fbAuth.setCustomUserClaims(target.firebaseUid, { role: req.body.role }).catch(() => undefined);
    }

    await recordAuditLog({
      req,
      action: 'admin.user.update',
      entityType: 'user',
      entityId: target.id,
      summary: `Updated user ${target.email} (role=${updated.role}, status=${updated.status})`,
    });

    res.json({ user: toSafeUser(updated) });
  }),
);

adminRouter.delete(
  '/users/:id',
  requireRoles('super_admin'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    if (id === req.user!.id) {
      throw ApiError.badRequest('You cannot delete your own active Super Admin account.');
    }
    const store = getStore();
    const target = await store.getById<UserEntity>('users', id);
    if (!target) throw ApiError.notFound('User not found');
    await store.delete('users', id);
    await store.delete('userProfiles', id);
    await recordAuditLog({
      req,
      action: 'admin.user.delete',
      entityType: 'user',
      entityId: id,
      summary: `Deleted user ${target.email}`,
    });
    res.json({ deleted: true, id });
  }),
);

// -----------------------------------------------------------------------------
// 4. Language Management
// -----------------------------------------------------------------------------
adminRouter.get(
  '/languages',
  requirePermission('admin:languages'),
  asyncHandler(async (_req, res) => {
    const languages = await getStore().list<LanguageEntity>('languages', {
      orderBy: { field: 'sortOrder', direction: 'asc' },
    });
    res.json({ languages });
  }),
);

adminRouter.patch(
  '/languages/:id',
  requirePermission('admin:languages'),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const id = String(req.params.id);
    const patch: Partial<LanguageEntity> = {};
    if (typeof req.body.enabled === 'boolean') patch.enabled = req.body.enabled;
    if (typeof req.body.isDefault === 'boolean') patch.isDefault = req.body.isDefault;
    if (typeof req.body.completionPercent === 'number') {
      patch.completionPercent = Math.min(100, Math.max(0, req.body.completionPercent));
    }
    if (typeof req.body.translationSource === 'string') {
      patch.translationSource = req.body.translationSource.trim().slice(0, 200);
    }
    const updated = await store.update<LanguageEntity>('languages', id, patch);
    if (!updated) throw ApiError.notFound('Language not found');
    await recordAuditLog({
      req,
      action: 'admin.language.update',
      entityType: 'language',
      entityId: id,
      summary: `Updated language ${updated.code} (enabled=${updated.enabled})`,
    });
    res.json({ language: updated });
  }),
);

// -----------------------------------------------------------------------------
// 5 & 6. Course, Level & Lesson Management
// -----------------------------------------------------------------------------
adminRouter.get(
  '/content/overview',
  requirePermission('admin:content'),
  asyncHandler(async (_req, res) => {
    const store = getStore();
    const [courses, levels, lessons] = await Promise.all([
      store.list<CourseEntity>('courses', { orderBy: { field: 'order', direction: 'asc' } }),
      store.list<LevelEntity>('levels', { orderBy: { field: 'number', direction: 'asc' } }),
      store.list<LessonEntity>('lessons', { orderBy: { field: 'levelNumber', direction: 'asc' } }),
    ]);
    lessons.sort((a, b) => (a.levelNumber !== b.levelNumber ? a.levelNumber - b.levelNumber : a.order - b.order));
    res.json({ courses, levels, lessons });
  }),
);

adminRouter.post(
  '/courses',
  requirePermission('admin:content'),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const now = new Date().toISOString();
    const enTitle = String(req.body.title?.en || req.body.titleEn || '').trim();
    if (!enTitle) throw ApiError.badRequest('Course English title is required.');
    const fill = (obj: Record<string, string> | undefined, fallback: string) => ({
      en: obj?.en || fallback,
      bn: obj?.bn || fallback,
      zh: obj?.zh || fallback,
      ja: obj?.ja || fallback,
      hi: obj?.hi || fallback,
      tr: obj?.tr || fallback,
    });
    const course: CourseEntity = {
      id: `course-${crypto.randomUUID().slice(0, 8)}`,
      slug: enTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
      title: fill(req.body.title, enTitle),
      description: fill(req.body.description, String(req.body.descriptionEn || enTitle)),
      levelCount: Number(req.body.levelCount || 1),
      estimatedHours: Number(req.body.estimatedHours || 10),
      published: Boolean(req.body.published ?? false),
      order: Number(req.body.order || (await store.count('courses')) + 1),
      accentColor: String(req.body.accentColor || '#0B6B4F'),
      createdAt: now,
      updatedAt: now,
    };
    await store.upsert('courses', course);
    await recordAuditLog({
      req,
      action: 'admin.course.create',
      entityType: 'course',
      entityId: course.id,
      summary: `Created course "${enTitle}"`,
    });
    res.status(201).json({ course });
  }),
);

adminRouter.patch(
  '/courses/:id',
  requirePermission('admin:content'),
  asyncHandler(async (req, res) => {
    const updated = await getStore().update<CourseEntity>('courses', String(req.params.id), req.body);
    if (!updated) throw ApiError.notFound('Course not found');
    await recordAuditLog({
      req,
      action: 'admin.course.update',
      entityType: 'course',
      entityId: updated.id,
      summary: `Updated course "${updated.title.en}" (published=${updated.published})`,
    });
    res.json({ course: updated });
  }),
);

adminRouter.patch(
  '/levels/:id',
  requirePermission('admin:content'),
  asyncHandler(async (req, res) => {
    const updated = await getStore().update<LevelEntity>('levels', String(req.params.id), req.body);
    if (!updated) throw ApiError.notFound('Level not found');
    res.json({ level: updated });
  }),
);

adminRouter.post(
  '/lessons',
  requirePermission('admin:content'),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const levelId = String(req.body.levelId || 'level-01');
    const level = await store.getById<LevelEntity>('levels', levelId);
    if (!level) throw ApiError.notFound('Target level not found');

    const enTitle = String(req.body.title?.en || '').trim();
    if (!enTitle) throw ApiError.badRequest('Lesson English title (title.en) is required.');
    const fill = (obj: Record<string, string> | undefined, fb: string) => ({
      en: obj?.en || fb,
      bn: obj?.bn || fb,
      zh: obj?.zh || fb,
      ja: obj?.ja || fb,
      hi: obj?.hi || fb,
      tr: obj?.tr || fb,
    });

    const siblings = await store.list<LessonEntity>('lessons', {
      filters: [{ field: 'levelId', op: '==', value: levelId }],
    });
    const now = new Date().toISOString();
    const lesson: LessonEntity = {
      id: `lesson-${String(level.number).padStart(2, '0')}-${crypto.randomUUID().slice(0, 6)}`,
      courseId: level.courseId,
      levelId: level.id,
      levelNumber: level.number,
      slug: enTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
      order: Number(req.body.order || siblings.length + 1),
      type: req.body.type || 'alphabet',
      title: fill(req.body.title, enTitle),
      summary: fill(req.body.summary, enTitle),
      durationMinutes: Number(req.body.durationMinutes || 15),
      xpReward: Number(req.body.xpReward || 50),
      published: Boolean(req.body.published ?? false),
      verificationStatus: 'pending_review',
      sections: Array.isArray(req.body.sections) && req.body.sections.length
        ? req.body.sections
        : [
            {
              id: 's1',
              type: 'explanation',
              title: { en: enTitle },
              body: { en: String(req.body.bodyEn || 'Lesson content awaiting instructor review.') },
            },
          ],
      audioAssetIds: [],
      surahNumber: req.body.surahNumber ? Number(req.body.surahNumber) : undefined,
      createdAt: now,
      updatedAt: now,
    };

    await store.upsert('lessons', lesson);
    await recordAuditLog({
      req,
      action: 'admin.lesson.create',
      entityType: 'lesson',
      entityId: lesson.id,
      summary: `Created lesson "${enTitle}" in ${level.code}`,
    });
    res.status(201).json({ lesson });
  }),
);

adminRouter.patch(
  '/lessons/:id',
  requirePermission('admin:content'),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const id = String(req.params.id);
    const patch = { ...req.body };
    if (patch.verificationStatus === 'scholar_verified') {
      patch.reviewedBy = req.user!.displayName;
    }
    const updated = await store.update<LessonEntity>('lessons', id, patch);
    if (!updated) throw ApiError.notFound('Lesson not found');
    await recordAuditLog({
      req,
      action: 'admin.lesson.update',
      entityType: 'lesson',
      entityId: id,
      summary: `Updated lesson "${updated.title.en}" (published=${updated.published})`,
    });
    res.json({ lesson: updated });
  }),
);

adminRouter.delete(
  '/lessons/:id',
  requirePermission('admin:content'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const ok = await getStore().delete('lessons', id);
    if (!ok) throw ApiError.notFound('Lesson not found');
    await recordAuditLog({
      req,
      action: 'admin.lesson.delete',
      entityType: 'lesson',
      entityId: id,
      summary: `Deleted lesson ${id}`,
    });
    res.json({ deleted: true, id });
  }),
);

// -----------------------------------------------------------------------------
// 7. Arabic Alphabet Management
// -----------------------------------------------------------------------------
adminRouter.patch(
  '/alphabet/:id',
  requirePermission('admin:content'),
  asyncHandler(async (req, res) => {
    const updated = await getStore().update<AlphabetLetterEntity>(
      'alphabet',
      String(req.params.id),
      req.body,
    );
    if (!updated) throw ApiError.notFound('Letter not found');
    await recordAuditLog({
      req,
      action: 'admin.alphabet.update',
      entityType: 'alphabet',
      entityId: updated.id,
      summary: `Updated Arabic letter ${updated.nameTranslit} (${updated.arabic})`,
    });
    res.json({ letter: updated });
  }),
);

// -----------------------------------------------------------------------------
// 8 & 10. Quran Content & Translation Management (with verification status)
// -----------------------------------------------------------------------------
adminRouter.patch(
  '/quran/surahs/:id',
  requirePermission('admin:quran'),
  asyncHandler(async (req, res) => {
    const parsedStatus = req.body.verificationStatus
      ? verificationStatusSchema.parse(req.body.verificationStatus)
      : undefined;
    const updated = await getStore().update<QuranSurahEntity>('quranSurahs', String(req.params.id), {
      ...(parsedStatus ? { verificationStatus: parsedStatus } : {}),
      ...(typeof req.body.published === 'boolean' ? { published: req.body.published } : {}),
      ...(typeof req.body.sourceAttribution === 'string'
        ? { sourceAttribution: req.body.sourceAttribution }
        : {}),
    });
    if (!updated) throw ApiError.notFound('Surah not found');
    await recordAuditLog({
      req,
      action: 'admin.quran.update_surah',
      entityType: 'quranSurah',
      entityId: updated.id,
      summary: `Updated Surah ${updated.number} (${updated.transliteration})`,
    });
    res.json({ surah: updated });
  }),
);

adminRouter.patch(
  '/quran/translations/:id',
  requirePermission('admin:quran'),
  asyncHandler(async (req, res) => {
    const updated = await getStore().update<QuranTranslationEntity>(
      'quranTranslations',
      String(req.params.id),
      req.body,
    );
    if (!updated) throw ApiError.notFound('Translation edition not found');
    res.json({ translation: updated });
  }),
);

/** Batch import verified Quran verses (e.g. from Tanzil / QuranEnc JSON exported file) */
adminRouter.post(
  '/quran/verses/import',
  requirePermission('admin:quran'),
  asyncHandler(async (req, res) => {
    const verses = req.body.verses as QuranVerseEntity[] | undefined;
    if (!Array.isArray(verses) || verses.length === 0) {
      throw ApiError.badRequest('Provide a non-empty "verses" array sourced from a verified edition.');
    }
    if (verses.length > 500) {
      throw ApiError.badRequest('Import at most 500 verses per request batch.');
    }
    const store = getStore();
    const now = new Date().toISOString();
    const surahNums = new Set<number>();
    const normalized: QuranVerseEntity[] = verses.map((v) => {
      surahNums.add(v.surahNumber);
      return {
        ...v,
        id: v.id || `verse-${v.surahNumber}-${v.verseNumber}`,
        surahId: `surah-${String(v.surahNumber).padStart(3, '0')}`,
        verseKey: `${v.surahNumber}:${v.verseNumber}`,
        verificationStatus: v.verificationStatus || 'pending_review',
        createdAt: v.createdAt || now,
        updatedAt: now,
      };
    });
    await store.batchUpsert('quranVerses', normalized);
    for (const num of surahNums) {
      await store.update<QuranSurahEntity>('quranSurahs', `surah-${String(num).padStart(3, '0')}`, {
        hasFullText: true,
      });
    }
    await recordAuditLog({
      req,
      action: 'admin.quran.import',
      entityType: 'quranVerse',
      summary: `Imported ${normalized.length} verified verses across ${surahNums.size} Surah(s)`,
    });
    res.status(201).json({ imported: normalized.length, surahsUpdated: Array.from(surahNums) });
  }),
);

// -----------------------------------------------------------------------------
// 11. Tajweed Content Management
// -----------------------------------------------------------------------------
adminRouter.patch(
  '/tajweed/:id',
  requirePermission('admin:content'),
  asyncHandler(async (req, res) => {
    const patch = { ...req.body };
    if (patch.verificationStatus === 'scholar_verified') {
      patch.reviewedBy = req.user!.displayName;
    }
    const updated = await getStore().update<TajweedRuleEntity>(
      'tajweedRules',
      String(req.params.id),
      patch,
    );
    if (!updated) throw ApiError.notFound('Tajweed rule not found');
    await recordAuditLog({
      req,
      action: 'admin.tajweed.update',
      entityType: 'tajweedRule',
      entityId: updated.id,
      summary: `Updated Tajweed rule "${updated.title.en}" (${updated.verificationStatus})`,
    });
    res.json({ rule: updated });
  }),
);

// -----------------------------------------------------------------------------
// 12. Quiz Management
// -----------------------------------------------------------------------------
adminRouter.post(
  '/quizzes',
  requirePermission('admin:quizzes'),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const enTitle = String(req.body.title?.en || '').trim();
    if (!enTitle) throw ApiError.badRequest('Quiz title.en is required');
    const levelNumber = Number(req.body.levelNumber || 1);
    const now = new Date().toISOString();
    const fill = (obj: Record<string, string> | undefined, fb: string) => ({
      en: obj?.en || fb,
      bn: obj?.bn || fb,
      zh: obj?.zh || fb,
      ja: obj?.ja || fb,
      hi: obj?.hi || fb,
      tr: obj?.tr || fb,
    });
    const quiz: QuizEntity = {
      id: `quiz-${crypto.randomUUID().slice(0, 8)}`,
      levelId: `level-${String(levelNumber).padStart(2, '0')}`,
      levelNumber,
      title: fill(req.body.title, enTitle),
      description: fill(req.body.description, enTitle),
      category: req.body.category || 'mcq',
      passingScorePercent: Number(req.body.passingScorePercent || 70),
      xpReward: Number(req.body.xpReward || 60),
      estimatedMinutes: Number(req.body.estimatedMinutes || 5),
      published: Boolean(req.body.published ?? false),
      questions: Array.isArray(req.body.questions) ? req.body.questions : [],
      createdAt: now,
      updatedAt: now,
    };
    await store.upsert('quizzes', quiz);
    await recordAuditLog({
      req,
      action: 'admin.quiz.create',
      entityType: 'quiz',
      entityId: quiz.id,
      summary: `Created quiz "${enTitle}"`,
    });
    res.status(201).json({ quiz });
  }),
);

adminRouter.patch(
  '/quizzes/:id',
  requirePermission('admin:quizzes'),
  asyncHandler(async (req, res) => {
    const updated = await getStore().update<QuizEntity>('quizzes', String(req.params.id), req.body);
    if (!updated) throw ApiError.notFound('Quiz not found');
    await recordAuditLog({
      req,
      action: 'admin.quiz.update',
      entityType: 'quiz',
      entityId: updated.id,
      summary: `Updated quiz "${updated.title.en}" (published=${updated.published})`,
    });
    res.json({ quiz: updated });
  }),
);

adminRouter.delete(
  '/quizzes/:id',
  requirePermission('admin:quizzes'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const ok = await getStore().delete('quizzes', id);
    if (!ok) throw ApiError.notFound('Quiz not found');
    res.json({ deleted: true, id });
  }),
);

// -----------------------------------------------------------------------------
// 13. Learning Progress Report
// -----------------------------------------------------------------------------
adminRouter.get(
  '/progress',
  requirePermission('admin:analytics'),
  asyncHandler(async (_req, res) => {
    const store = getStore();
    const [users, profiles, progress, attempts, totalLessons] = await Promise.all([
      store.list<UserEntity>('users'),
      store.list<UserProfileEntity>('userProfiles'),
      store.list<LearningProgressEntity>('learningProgress'),
      store.list<QuizAttemptEntity>('quizAttempts'),
      store.count('lessons', [{ field: 'published', op: '==', value: true }]),
    ]);
    const profMap = new Map(profiles.map((p) => [p.userId, p]));
    const rows = users.map((u) => {
      const p = profMap.get(u.id);
      const uProg = progress.filter((x) => x.userId === u.id && x.status === 'completed');
      const uAtt = attempts.filter((x) => x.userId === u.id);
      return {
        userId: u.id,
        displayName: u.displayName,
        email: u.email,
        role: u.role,
        currentLevelNumber: p?.currentLevelNumber || 1,
        xp: p?.xp || 0,
        streakDays: p?.streakDays || 0,
        completedLessons: uProg.length,
        totalLessons,
        completionPercent: totalLessons ? Math.round((uProg.length / totalLessons) * 100) : 0,
        quizAttempts: uAtt.length,
        avgQuizScore: uAtt.length
          ? Math.round(uAtt.reduce((s, a) => s + a.scorePercent, 0) / uAtt.length)
          : 0,
        totalMinutesStudied: p?.totalMinutesStudied || 0,
        lastStudyDate: p?.lastStudyDate || null,
      };
    });
    res.json({ rows });
  }),
);

// -----------------------------------------------------------------------------
// 14. Storage Gateway Management & Health Checks
// -----------------------------------------------------------------------------
adminRouter.get(
  '/storage',
  requirePermission('admin:storage'),
  asyncHandler(async (_req, res) => {
    const [config, health] = await Promise.all([
      getSanitizedStorageConfig(),
      storageService.healthSummary(),
    ]);
    res.json({ config, health });
  }),
);

adminRouter.put(
  '/storage',
  requirePermission('admin:storage'),
  validateBody(storageConfigSchema),
  asyncHandler(async (req, res) => {
    const config = await saveStorageConfig(req.body, req.user!.id);
    const health = await storageService.healthSummary();
    await recordAuditLog({
      req,
      action: 'admin.storage.update',
      entityType: 'systemSettings',
      entityId: 'storage',
      summary: `Updated storage provider config (active=${config.provider}, fallback=${config.fallbackProvider})`,
    });
    res.json({ config, health });
  }),
);

// -----------------------------------------------------------------------------
// 15, 16 & 17. Email Configuration (Resend + Custom SMTP), Test Email & Logs
// -----------------------------------------------------------------------------
adminRouter.get(
  '/email/config',
  requirePermission('admin:email'),
  asyncHandler(async (_req, res) => {
    const config = await getSanitizedEmailConfig();
    res.json({ config });
  }),
);

adminRouter.put(
  '/email/config',
  requirePermission('admin:email'),
  validateBody(emailConfigSchema),
  asyncHandler(async (req, res) => {
    try {
      const config = await saveEmailConfig(req.body, req.user!.id);
      await recordAuditLog({
        req,
        action: 'admin.email.update',
        entityType: 'systemSettings',
        entityId: 'email',
        summary: `Updated email config (provider=${config.provider}, from=${config.fromAddress})`,
      });
      res.json({ config });
    } catch (err) {
      throw ApiError.badRequest(err instanceof Error ? err.message : String(err));
    }
  }),
);

adminRouter.post(
  '/email/verify-smtp',
  requirePermission('admin:email'),
  asyncHandler(async (_req, res) => {
    const cfg = await getResolvedEmailConfig();
    const result = await verifySmtpConnection(cfg);
    res.json(result);
  }),
);

adminRouter.post(
  '/email/test',
  requirePermission('admin:email'),
  validateBody(testEmailSchema),
  asyncHandler(async (req, res) => {
    const result = await sendTemplatedEmail(
      req.body.to,
      req.body.template,
      {
        displayName: req.user!.displayName,
        subject: req.body.subject || 'QURVANTA Email Configuration Test',
        message:
          req.body.message ||
          'This is a test transactional email sent from your QURVANTA Administrator Dashboard.',
        language: req.body.language,
      },
      { sentByUserId: req.user!.id },
    );

    await recordAuditLog({
      req,
      action: 'admin.email.test',
      entityType: 'emailLog',
      entityId: result.logId,
      summary: `Sent test email (${req.body.template}) to ${req.body.to} => ${result.status}`,
    });

    res.json({ result });
  }),
);

adminRouter.get(
  '/email/logs',
  requirePermission('admin:email'),
  asyncHandler(async (req, res) => {
    const page = Number(req.query.page || 1);
    const pageSize = Number(req.query.pageSize || 40);
    const paged = await getStore().paginate<EmailLogEntity>('emailLogs', page, pageSize, {
      orderBy: { field: 'createdAt', direction: 'desc' },
    });
    res.json(paged);
  }),
);

// -----------------------------------------------------------------------------
// 18. System Settings
// -----------------------------------------------------------------------------
adminRouter.get(
  '/settings',
  requirePermission('admin:settings'),
  asyncHandler(async (_req, res) => {
    const doc = await getStore().getById<SystemSettingsEntity>('systemSettings', 'general');
    res.json({ settings: doc?.value || {} });
  }),
);

adminRouter.put(
  '/settings',
  requirePermission('admin:settings'),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const existing = await store.getById<SystemSettingsEntity>('systemSettings', 'general');
    const now = new Date().toISOString();
    const merged = { ...(existing?.value || {}), ...(req.body || {}) };
    await store.upsert<SystemSettingsEntity>('systemSettings', {
      id: 'general',
      key: 'general',
      value: merged,
      updatedBy: req.user!.id,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    });
    await recordAuditLog({
      req,
      action: 'admin.settings.update',
      entityType: 'systemSettings',
      entityId: 'general',
      summary: 'Updated general platform settings',
    });
    res.json({ settings: merged });
  }),
);

// -----------------------------------------------------------------------------
// 19. Audit Logs & Backup Export
// -----------------------------------------------------------------------------
adminRouter.get(
  '/audit-logs',
  requirePermission('admin:audit'),
  asyncHandler(async (req, res) => {
    const page = Number(req.query.page || 1);
    const pageSize = Number(req.query.pageSize || 50);
    const paged = await getStore().paginate<AuditLogEntity>('auditLogs', page, pageSize, {
      orderBy: { field: 'createdAt', direction: 'desc' },
    });
    res.json(paged);
  }),
);

adminRouter.get(
  '/backup/export',
  requirePermission('admin:backup'),
  asyncHandler(async (req, res) => {
    const data = await getStore().exportAll();
    await recordAuditLog({
      req,
      action: 'admin.backup.export',
      entityType: 'system',
      summary: 'Exported redacted JSON database backup snapshot',
    });
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="qurvanta-backup-${ts}.json"`);
    res.json({
      exportedAt: new Date().toISOString(),
      version: '1.0.0',
      collections: data,
    });
  }),
);
