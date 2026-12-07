import crypto from 'node:crypto';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import {
  isAdminRole,
  isTeacherOrAdmin,
  RECITATION_AI_DISCLAIMER,
  type AudioAssetEntity,
  type RecitationSubmissionEntity,
  type TeacherAssignmentEntity,
  type UserEntity,
  type UserProfileEntity,
} from '@qurvanta/shared';
import { getStore } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { sendTemplatedEmail } from '../services/email/emailService.js';
import {
  awardXpAndStreak,
  createNotification,
  unlockAchievement,
} from '../services/progressService.js';
import { storageService } from '../services/storage/index.js';
import { sanitizeStorageKey } from '../utils/crypto.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

export const recordingsRouter = Router();
recordingsRouter.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 }, // 25 MB per student recitation recording
});

recordingsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const store = getStore();
    const user = req.user!;
    const items = await store.list<RecitationSubmissionEntity>('recitationSubmissions', {
      filters: [{ field: 'userId', op: '==', value: user.id }],
      orderBy: { field: 'submittedAt', direction: 'desc' },
      limit: 100,
    });
    res.json({ recordings: items, disclaimer: RECITATION_AI_DISCLAIMER });
  }),
);

recordingsRouter.post(
  '/',
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const file = req.file;
    if (!file || file.buffer.length === 0) {
      throw ApiError.badRequest('Voice recording audio file is required (field: "file").');
    }

    const store = getStore();
    const user = req.user!;
    const subId = `rec-${crypto.randomUUID()}`;
    const audioId = `aud-${subId}`;
    const ext = path.extname(file.originalname).toLowerCase() || '.webm';
    const key = sanitizeStorageKey(`recordings/${user.id}/${subId}${ext}`);

    const stored = await storageService.upload({
      key,
      buffer: file.buffer,
      mimeType: file.mimetype || 'audio/webm',
      metadata: {
        userId: user.id,
        submissionId: subId,
      },
    });

    const now = new Date().toISOString();
    const title = String(req.body.title || 'Recitation Practice').trim().slice(0, 160);
    const targetArabic = String(req.body.targetArabic || '').trim().slice(0, 1200);
    const durationSeconds = Math.max(1, Math.round(Number(req.body.durationSeconds || 5)));

    const audioAsset: AudioAssetEntity = {
      id: audioId,
      title: `Recording: ${title}`,
      language: 'ar',
      lessonId: req.body.lessonId ? String(req.body.lessonId) : undefined,
      surahNumber: req.body.surahNumber ? Number(req.body.surahNumber) : undefined,
      audioType: 'recording',
      storageProvider: stored.provider,
      storageKey: stored.key,
      storageUrl: `/api/recordings/${subId}/stream`,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
      durationSeconds,
      reciterName: user.displayName,
      licenseNote: 'Private student recording for teacher assessment',
      verificationStatus: 'pending_review',
      checksumSha256: stored.checksumSha256,
      createdAt: now,
      updatedAt: now,
    };
    await store.upsert('audioAssets', audioAsset);

    const submission: RecitationSubmissionEntity = {
      id: subId,
      userId: user.id,
      studentName: user.displayName,
      teacherId: user.assignedTeacherId,
      lessonId: req.body.lessonId ? String(req.body.lessonId) : undefined,
      assignmentId: req.body.assignmentId ? String(req.body.assignmentId) : undefined,
      surahNumber: req.body.surahNumber ? Number(req.body.surahNumber) : undefined,
      verseKey: req.body.verseKey ? String(req.body.verseKey) : undefined,
      targetArabic,
      title,
      audioAssetId: audioId,
      audioUrl: `/api/recordings/${subId}/stream`,
      mimeType: stored.mimeType,
      durationSeconds,
      status: 'pending_review',
      studentNote: req.body.studentNote ? String(req.body.studentNote).trim().slice(0, 600) : undefined,
      approximateTranscript: req.body.approximateTranscript
        ? String(req.body.approximateTranscript).trim().slice(0, 1200)
        : undefined,
      aiDisclaimer: RECITATION_AI_DISCLAIMER,
      submittedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    await store.upsert('recitationSubmissions', submission);

    // Link submission to teacher assignment if submitted for homework
    if (submission.assignmentId) {
      const assign = await store.getById<TeacherAssignmentEntity>(
        'teacherAssignments',
        submission.assignmentId,
      );
      if (assign && assign.studentId === user.id) {
        await store.update<TeacherAssignmentEntity>('teacherAssignments', assign.id, {
          status: 'submitted',
          submissionId: subId,
        });
      }
    }

    // Notify assigned teacher if present
    if (user.assignedTeacherId) {
      const teacher = await store.getById<UserEntity>('users', user.assignedTeacherId);
      if (teacher) {
        await createNotification(teacher.id, {
          type: 'assignment',
          title: `New Recitation Submission from ${user.displayName}`,
          message: `Submitted "${title}" (${durationSeconds}s) for Makharij & Tajweed verification.`,
          link: '/teacher',
        });
        await sendTemplatedEmail(
          teacher.email,
          'teacher_notification',
          {
            displayName: teacher.displayName,
            subject: `New Recitation Submission: ${user.displayName}`,
            message: `${user.displayName} submitted a recitation recording ("${title}", ${durationSeconds}s). Open the Teacher Portal to review and share feedback.`,
          },
          { dedupKey: `rec-notify:${subId}` },
        );
      }
    }

    await awardXpAndStreak(user.id, 30, Math.max(1, durationSeconds / 60));
    const unlocked = await unlockAchievement(user.id, 'first_recitation');

    res.status(201).json({
      recording: submission,
      unlockedAchievements: unlocked ? [unlocked] : [],
      disclaimer: RECITATION_AI_DISCLAIMER,
    });
  }),
);

/** Authorized streaming of private student recitation recording */
recordingsRouter.get(
  '/:id/stream',
  asyncHandler(async (req, res) => {
    const store = getStore();
    const rec = await store.getById<RecitationSubmissionEntity>(
      'recitationSubmissions',
      String(req.params.id),
    );
    if (!rec) throw ApiError.notFound('Recording not found');

    const viewer = req.user!;
    let allowed =
      rec.userId === viewer.id ||
      isAdminRole(viewer.role) ||
      (isTeacherOrAdmin(viewer.role) && (!rec.teacherId || rec.teacherId === viewer.id));

    if (!allowed && viewer.role === 'parent') {
      const profile = await store.getById<UserProfileEntity>('userProfiles', viewer.id);
      if (profile?.linkedStudentIds?.includes(rec.userId)) allowed = true;
    }

    if (!allowed) throw ApiError.forbidden('You do not have access to this recording.');

    const asset = await store.getById<AudioAssetEntity>('audioAssets', rec.audioAssetId);
    if (!asset || asset.storageProvider === 'external_verified') {
      throw ApiError.notFound('Recording audio file missing');
    }

    const result = await storageService.openStream(
      asset.storageProvider,
      asset.storageKey,
      req.headers.range,
    );
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', result.mimeType || rec.mimeType || 'audio/webm');
    res.setHeader('Cache-Control', 'private, max-age=300');
    if (result.isPartial) {
      res.status(206);
      res.setHeader('Content-Range', `bytes ${result.start}-${result.end}/${result.totalSize}`);
      res.setHeader('Content-Length', result.end - result.start + 1);
    } else {
      res.status(200);
      res.setHeader('Content-Length', result.totalSize);
    }
    result.stream.pipe(res);
  }),
);

recordingsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const store = getStore();
    const rec = await store.getById<RecitationSubmissionEntity>(
      'recitationSubmissions',
      String(req.params.id),
    );
    if (!rec) throw ApiError.notFound('Recording not found');
    if (rec.userId !== req.user!.id && !isAdminRole(req.user!.role)) {
      throw ApiError.forbidden();
    }
    const asset = await store.getById<AudioAssetEntity>('audioAssets', rec.audioAssetId);
    if (asset && asset.storageProvider !== 'external_verified') {
      await storageService.delete(asset.storageProvider, asset.storageKey).catch(() => false);
      await store.delete('audioAssets', asset.id);
    }
    await store.delete('recitationSubmissions', rec.id);
    res.json({ deleted: true, id: rec.id });
  }),
);
