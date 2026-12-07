import { Router } from 'express';
import {
  type LearningProgressEntity,
  type LessonEntity,
  type QuizAttemptEntity,
  type RecitationSubmissionEntity,
  type TeacherAssignmentEntity,
  type UserEntity,
  type UserProfileEntity,
} from '@qurvanta/shared';
import { z } from 'zod';
import { getStore } from '../db/index.js';
import { requireAuth, toSafeUser } from '../middleware/auth.js';
import { requireRoles } from '../middleware/rbac.js';
import { validateBody } from '../middleware/validate.js';
import { ensureUserProfile } from '../services/progressService.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

export const parentRouter = Router();
parentRouter.use(requireAuth, requireRoles('parent', 'admin', 'super_admin'));

parentRouter.get(
  '/children',
  asyncHandler(async (req, res) => {
    const store = getStore();
    const profile = await ensureUserProfile(req.user!.id);
    const linkedIds = profile.linkedStudentIds || [];

    const totalLessons = await store.count('lessons', [{ field: 'published', op: '==', value: true }]);
    const lessons = await store.list<LessonEntity>('lessons');
    const lessonMap = new Map(lessons.map((l) => [l.id, l]));

    const children = [];
    for (const sid of linkedIds) {
      const student = await store.getById<UserEntity>('users', sid);
      if (!student) continue;
      const [sProf, prog, attempts, recs, assignments] = await Promise.all([
        ensureUserProfile(sid),
        store.list<LearningProgressEntity>('learningProgress', {
          filters: [{ field: 'userId', op: '==', value: sid }],
          orderBy: { field: 'lastAccessedAt', direction: 'desc' },
        }),
        store.list<QuizAttemptEntity>('quizAttempts', {
          filters: [{ field: 'userId', op: '==', value: sid }],
          orderBy: { field: 'submittedAt', direction: 'desc' },
          limit: 10,
        }),
        store.list<RecitationSubmissionEntity>('recitationSubmissions', {
          filters: [{ field: 'userId', op: '==', value: sid }],
          orderBy: { field: 'submittedAt', direction: 'desc' },
          limit: 10,
        }),
        store.list<TeacherAssignmentEntity>('teacherAssignments', {
          filters: [{ field: 'studentId', op: '==', value: sid }],
          orderBy: { field: 'dueDate', direction: 'asc' },
        }),
      ]);

      const completed = prog.filter((p) => p.status === 'completed');
      children.push({
        student: toSafeUser(student),
        profile: {
          currentLevelNumber: sProf.currentLevelNumber,
          xp: sProf.xp,
          streakDays: sProf.streakDays,
          dailyGoalMinutes: sProf.dailyGoalMinutes,
          todayMinutesStudied: sProf.todayMinutesStudied,
          totalMinutesStudied: sProf.totalMinutesStudied,
          lastStudyDate: sProf.lastStudyDate,
        },
        completedLessonsCount: completed.length,
        totalLessonsCount: totalLessons,
        completionPercent: totalLessons ? Math.round((completed.length / totalLessons) * 100) : 0,
        completedLessons: completed.slice(0, 12).map((p) => ({
          lessonId: p.lessonId,
          levelNumber: p.levelNumber,
          title: lessonMap.get(p.lessonId)?.title,
          completedAt: p.completedAt,
          masteryScore: p.masteryScore,
        })),
        quizAttempts: attempts,
        teacherFeedback: recs.filter((r) => Boolean(r.teacherFeedback)),
        assignments,
      });
    }

    res.json({ children });
  }),
);

/** Link an existing child student account by verified email (admins can also link via User Management) */
parentRouter.post(
  '/children/link',
  validateBody(z.object({ studentEmail: z.string().trim().email() })),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const student = await store.findOne<UserEntity>(
      'users',
      'email',
      req.body.studentEmail.toLowerCase(),
    );
    if (!student || student.role !== 'student') {
      throw ApiError.notFound('No student account found with that email address.');
    }
    const profile = await ensureUserProfile(req.user!.id);
    const next = Array.from(new Set([...(profile.linkedStudentIds || []), student.id]));
    await store.update<UserProfileEntity>('userProfiles', req.user!.id, {
      linkedStudentIds: next,
    });
    res.json({ linked: true, studentId: student.id, linkedStudentIds: next });
  }),
);
