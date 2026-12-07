import { Router } from 'express';
import {
  isAdminRole,
  quizSubmissionSchema,
  type QuizAttemptEntity,
  type QuizEntity,
} from '@qurvanta/shared';
import { getStore } from '../db/index.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { gradeQuizAttempt } from '../services/progressService.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

export const quizzesRouter = Router();

quizzesRouter.get(
  '/',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const includeUnpublished = Boolean(req.user && isAdminRole(req.user.role));
    const levelNumber = req.query.levelNumber ? Number(req.query.levelNumber) : undefined;
    const filters = [];
    if (!includeUnpublished) filters.push({ field: 'published', op: '==' as const, value: true });
    if (levelNumber && Number.isFinite(levelNumber)) {
      filters.push({ field: 'levelNumber', op: '==' as const, value: levelNumber });
    }
    const quizzes = await store.list<QuizEntity>('quizzes', {
      filters: filters.length ? filters : undefined,
      orderBy: { field: 'levelNumber', direction: 'asc' },
    });

    // Attach best score for authenticated student
    let bestByQuiz = new Map<string, { scorePercent: number; passed: boolean; attempts: number }>();
    if (req.user) {
      const attempts = await store.list<QuizAttemptEntity>('quizAttempts', {
        filters: [{ field: 'userId', op: '==', value: req.user.id }],
      });
      for (const a of attempts) {
        const cur = bestByQuiz.get(a.quizId);
        if (!cur) {
          bestByQuiz.set(a.quizId, { scorePercent: a.scorePercent, passed: a.passed, attempts: 1 });
        } else {
          bestByQuiz.set(a.quizId, {
            scorePercent: Math.max(cur.scorePercent, a.scorePercent),
            passed: cur.passed || a.passed,
            attempts: cur.attempts + 1,
          });
        }
      }
    }

    res.json({
      quizzes: quizzes.map((q) => ({
        ...q,
        // Strip correctOptionId for students in list view to keep grading fair
        questions: q.questions.map(({ correctOptionId: _c, ...rest }) => rest),
        userBest: bestByQuiz.get(q.id) || null,
      })),
    });
  }),
);

quizzesRouter.get(
  '/attempts/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const attempts = await store.list<QuizAttemptEntity>('quizAttempts', {
      filters: [{ field: 'userId', op: '==', value: req.user!.id }],
      orderBy: { field: 'submittedAt', direction: 'desc' },
      limit: 50,
    });
    res.json({ attempts });
  }),
);

quizzesRouter.get(
  '/:quizId',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const quiz = await store.getById<QuizEntity>('quizzes', String(req.params.quizId));
    if (!quiz) throw ApiError.notFound('Quiz not found');
    const includeUnpublished = Boolean(req.user && isAdminRole(req.user.role));
    if (!quiz.published && !includeUnpublished) throw ApiError.notFound('Quiz not found');

    res.json({
      quiz: {
        ...quiz,
        questions: includeUnpublished
          ? quiz.questions
          : quiz.questions.map(({ correctOptionId: _c, ...rest }) => rest),
      },
    });
  }),
);

quizzesRouter.post(
  '/:quizId/submit',
  requireAuth,
  validateBody(quizSubmissionSchema),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const quizId = String(req.params.quizId);
    const quiz = await store.getById<QuizEntity>('quizzes', quizId);
    if (!quiz || !quiz.published) throw ApiError.notFound('Quiz not found');

    const result = await gradeQuizAttempt(req.user!.id, quizId, req.body);
    // Return explanations & correct keys AFTER grading so the learner reviews mistakes immediately
    const reviewKey = quiz.questions.map((q) => ({
      questionId: q.id,
      correctOptionId: q.correctOptionId,
      pairs: q.pairs,
      explanation: q.explanation,
    }));
    res.status(201).json({ ...result, reviewKey });
  }),
);
