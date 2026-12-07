import crypto from 'node:crypto';
import { Router } from 'express';
import {
  isAdminRole,
  reviewRecitationSchema,
  teacherAssignmentCreateSchema,
  type LearningProgressEntity,
  type QuizAttemptEntity,
  type RecitationSubmissionEntity,
  type TeacherAssignmentEntity,
  type UserEntity,
  type UserProfileEntity,
} from '@qurvanta/shared';
import { getStore } from '../db/index.js';
import { recordAuditLog } from '../middleware/audit.js';
import { requireAuth, toSafeUser } from '../middleware/auth.js';
import { requireRoles } from '../middleware/rbac.js';
import { validateBody } from '../middleware/validate.js';
import { sendTemplatedEmail } from '../services/email/emailService.js';
import { createNotification } from '../services/progressService.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

export const teacherRouter = Router();
teacherRouter.use(requireAuth, requireRoles('teacher', 'admin', 'super_admin'));

teacherRouter.get(
  '/students',
  asyncHandler(async (req, res) => {
    const store = getStore();
    const me = req.user!;
    const allStudents = await store.list<UserEntity>('users', {
      filters: [{ field: 'role', op: '==', value: 'student' }],
    });
    const students = isAdminRole(me.role)
      ? allStudents
      : allStudents.filter((s) => s.assignedTeacherId === me.id || !s.assignedTeacherId);

    const [profiles, allProgress, allAttempts, totalLessons] = await Promise.all([
      store.list<UserProfileEntity>('userProfiles'),
      store.list<LearningProgressEntity>('learningProgress'),
      store.list<QuizAttemptEntity>('quizAttempts'),
      store.count('lessons', [{ field: 'published', op: '==', value: true }]),
    ]);

    const profileMap = new Map(profiles.map((p) => [p.userId, p]));

    const enriched = students.map((s) => {
      const prof = profileMap.get(s.id);
      const prog = allProgress.filter((p) => p.userId === s.id);
      const completed = prog.filter((p) => p.status === 'completed').length;
      const attempts = allAttempts.filter((a) => a.userId === s.id);
      const avgScore = attempts.length
        ? Math.round(attempts.reduce((sum, a) => sum + a.scorePercent, 0) / attempts.length)
        : 0;
      return {
        user: toSafeUser(s),
        assignedToMe: s.assignedTeacherId === me.id,
        metrics: {
          currentLevelNumber: prof?.currentLevelNumber || 1,
          xp: prof?.xp || 0,
          streakDays: prof?.streakDays || 0,
          completedLessons: completed,
          totalLessons,
          completionPercent: totalLessons ? Math.round((completed / totalLessons) * 100) : 0,
          quizAttempts: attempts.length,
          quizAveragePercent: avgScore,
          totalMinutesStudied: prof?.totalMinutesStudied || 0,
          lastStudyDate: prof?.lastStudyDate || null,
        },
      };
    });

    res.json({ students: enriched });
  }),
);

teacherRouter.get(
  '/assignments',
  asyncHandler(async (req, res) => {
    const store = getStore();
    const me = req.user!;
    const items = await store.list<TeacherAssignmentEntity>('teacherAssignments', {
      filters: isAdminRole(me.role) ? undefined : [{ field: 'teacherId', op: '==', value: me.id }],
      orderBy: { field: 'createdAt', direction: 'desc' },
    });
    res.json({ assignments: items });
  }),
);

teacherRouter.post(
  '/assignments',
  validateBody(teacherAssignmentCreateSchema),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const me = req.user!;
    const student = await store.getById<UserEntity>('users', req.body.studentId);
    if (!student || student.role !== 'student') {
      throw ApiError.notFound('Student account not found');
    }

    const now = new Date().toISOString();
    const assignment: TeacherAssignmentEntity = {
      id: `asg-${crypto.randomUUID()}`,
      teacherId: me.id,
      teacherName: me.displayName,
      studentId: student.id,
      studentName: student.displayName,
      lessonId: req.body.lessonId,
      surahNumber: req.body.surahNumber,
      verseRange: req.body.verseRange,
      title: req.body.title,
      instructions: req.body.instructions,
      dueDate: req.body.dueDate,
      status: 'assigned',
      createdAt: now,
      updatedAt: now,
    };
    await store.upsert('teacherAssignments', assignment);

    if (!student.assignedTeacherId && me.role === 'teacher') {
      await store.update<UserEntity>('users', student.id, { assignedTeacherId: me.id });
    }

    await createNotification(student.id, {
      type: 'assignment',
      title: `New Homework: ${assignment.title}`,
      message: `Assigned by ${me.displayName} — due ${assignment.dueDate}.`,
      link: assignment.lessonId ? `/lessons/${assignment.lessonId}` : '/recordings',
    });

    await sendTemplatedEmail(
      student.email,
      'feedback',
      {
        displayName: student.displayName,
        subject: `New QURVANTA Assignment: ${assignment.title}`,
        message: `${me.displayName} assigned you "${assignment.title}" (due ${assignment.dueDate}).\n\nInstructions: ${assignment.instructions}`,
      },
      { dedupKey: `asg:${assignment.id}`, sentByUserId: me.id },
    );

    res.status(201).json({ assignment });
  }),
);

teacherRouter.get(
  '/submissions',
  asyncHandler(async (req, res) => {
    const store = getStore();
    const me = req.user!;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    let items = await store.list<RecitationSubmissionEntity>('recitationSubmissions', {
      orderBy: { field: 'submittedAt', direction: 'desc' },
    });
    if (!isAdminRole(me.role)) {
      items = items.filter((s) => !s.teacherId || s.teacherId === me.id);
    }
    if (status) items = items.filter((s) => s.status === status);
    res.json({ submissions: items });
  }),
);

teacherRouter.patch(
  '/submissions/:id/review',
  validateBody(reviewRecitationSchema),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const me = req.user!;
    const sub = await store.getById<RecitationSubmissionEntity>(
      'recitationSubmissions',
      String(req.params.id),
    );
    if (!sub) throw ApiError.notFound('Submission not found');
    if (!isAdminRole(me.role) && sub.teacherId && sub.teacherId !== me.id) {
      throw ApiError.forbidden('Submission is assigned to another teacher.');
    }

    const now = new Date().toISOString();
    const updated = (await store.update<RecitationSubmissionEntity>('recitationSubmissions', sub.id, {
      status: req.body.status,
      teacherFeedback: req.body.teacherFeedback,
      rubric: req.body.rubric,
      reviewedBy: me.id,
      reviewedByName: me.displayName,
      reviewedAt: now,
    }))!;

    if (sub.assignmentId) {
      await store.update<TeacherAssignmentEntity>('teacherAssignments', sub.assignmentId, {
        status: req.body.status === 'approved' ? 'completed' : 'reviewed',
        teacherNotes: req.body.teacherFeedback,
      });
    }

    await createNotification(sub.userId, {
      type: 'feedback',
      title: `Teacher Feedback: ${sub.title}`,
      message: `${me.displayName} marked your recitation "${req.body.status.replace('_', ' ')}": ${req.body.teacherFeedback.slice(0, 120)}`,
      link: '/recordings',
    });

    const student = await store.getById<UserEntity>('users', sub.userId);
    if (student) {
      await sendTemplatedEmail(
        student.email,
        'feedback',
        {
          displayName: student.displayName,
          subject: `Recitation Feedback: ${sub.title}`,
          message: `Teacher ${me.displayName} reviewed your recording "${sub.title}".\nStatus: ${req.body.status}\nMakharij: ${req.body.rubric.makharij}/5 | Harakat: ${req.body.rubric.harakat}/5 | Tajweed: ${req.body.rubric.tajweed}/5 | Fluency: ${req.body.rubric.fluency}/5\n\nFeedback: ${req.body.teacherFeedback}`,
        },
        { sentByUserId: me.id },
      );
    }

    await recordAuditLog({
      req,
      action: 'teacher.review_recitation',
      entityType: 'recitationSubmission',
      entityId: sub.id,
      summary: `Reviewed recitation "${sub.title}" (${req.body.status})`,
    });

    res.json({ submission: updated });
  }),
);
