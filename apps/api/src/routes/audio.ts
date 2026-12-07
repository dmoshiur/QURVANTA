import crypto from 'node:crypto';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { isAdminRole, type AudioAssetEntity, type AudioAssetType } from '@qurvanta/shared';
import { env } from '../config/env.js';
import { getStore } from '../db/index.js';
import { recordAuditLog } from '../middleware/audit.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { requirePermission } from '../middleware/rbac.js';
import { storageService } from '../services/storage/index.js';
import { sanitizeStorageKey } from '../utils/crypto.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

export const audioRouter = Router();

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/ogg',
  'audio/webm',
  'audio/mp4',
  'audio/aac',
  'audio/flac',
  'audio/opus',
  'application/octet-stream',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.storage.maxUploadSizeBytes },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const okExt = ['.mp3', '.wav', '.ogg', '.webm', '.m4a', '.aac', '.flac', '.opus'].includes(ext);
    if (ALLOWED_AUDIO_MIMES.has(file.mimetype) || okExt) {
      cb(null, true);
    } else {
      cb(new ApiError(400, 'INVALID_FILE_TYPE', `Unsupported audio MIME type: ${file.mimetype}`));
    }
  },
});

audioRouter.get(
  '/',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const audioType = typeof req.query.audioType === 'string' ? req.query.audioType : undefined;
    const lessonId = typeof req.query.lessonId === 'string' ? req.query.lessonId : undefined;
    const surahNumber = req.query.surahNumber ? Number(req.query.surahNumber) : undefined;

    let items = await store.list<AudioAssetEntity>('audioAssets', {
      orderBy: { field: 'createdAt', direction: 'desc' },
    });

    // Exclude private student recitation recordings from the public catalog list
    if (!req.user || !isAdminRole(req.user.role)) {
      items = items.filter((a) => a.audioType !== 'recording');
    }
    if (audioType) items = items.filter((a) => a.audioType === audioType);
    if (lessonId) items = items.filter((a) => a.lessonId === lessonId);
    if (surahNumber && Number.isFinite(surahNumber)) {
      items = items.filter((a) => a.surahNumber === surahNumber);
    }
    res.json({ audioAssets: items });
  }),
);

audioRouter.get(
  '/:id',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const asset = await store.getById<AudioAssetEntity>('audioAssets', String(req.params.id));
    if (!asset) throw ApiError.notFound('Audio asset not found');
    res.json({ audioAsset: asset });
  }),
);

/**
 * Streams audio using HTTP 206 Partial Content byte-range support for scrubbing & seeking.
 */
audioRouter.get(
  '/:id/stream',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const asset = await store.getById<AudioAssetEntity>('audioAssets', String(req.params.id));
    if (!asset) throw ApiError.notFound('Audio asset not found');

    if (asset.audioType === 'recording' && !req.user) {
      throw ApiError.unauthorized('Authentication required to stream student recordings');
    }

    if (asset.storageProvider === 'external_verified') {
      return res.redirect(302, asset.storageUrl);
    }

    const result = await storageService.openStream(
      asset.storageProvider,
      asset.storageKey,
      req.headers.range,
    );

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', result.mimeType || asset.mimeType || 'audio/mpeg');
    res.setHeader('Cache-Control', asset.audioType === 'recording' ? 'private, max-age=300' : 'public, max-age=86400');

    if (result.isPartial) {
      res.status(206);
      res.setHeader('Content-Range', `bytes ${result.start}-${result.end}/${result.totalSize}`);
      res.setHeader('Content-Length', result.end - result.start + 1);
    } else {
      res.status(200);
      res.setHeader('Content-Length', result.totalSize);
    }

    result.stream.on('error', (err) => {
      if (!res.headersSent) {
        res.status(404).json({ error: { code: 'STREAM_ERROR', message: err.message } });
      }
    });
    result.stream.pipe(res);
  }),
);

audioRouter.get(
  '/:id/download',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const asset = await store.getById<AudioAssetEntity>('audioAssets', String(req.params.id));
    if (!asset) throw ApiError.notFound('Audio asset not found');
    if (asset.audioType === 'recording' && !req.user) {
      throw ApiError.unauthorized('Authentication required to download student recordings');
    }
    if (asset.storageProvider === 'external_verified') {
      return res.redirect(302, asset.storageUrl);
    }
    const { buffer, mimeType } = await storageService.download(asset.storageProvider, asset.storageKey);
    const filename = sanitizeStorageKey(asset.storageKey.split('/').pop() || `${asset.id}.mp3`);
    res.setHeader('Content-Type', mimeType || asset.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', buffer.length);
    res.send(buffer);
  }),
);

/** Admin upload of licensed & verified letter/word/verse/surah/lesson audio */
audioRouter.post(
  '/upload',
  requireAuth,
  requirePermission('admin:audio'),
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const file = req.file;
    if (!file) throw ApiError.badRequest('Audio file is required (field name: "file").');

    const title = String(req.body.title || file.originalname).trim().slice(0, 160);
    const audioType = (req.body.audioType || 'lesson') as AudioAssetType;
    const validTypes: AudioAssetType[] = ['letter', 'word', 'verse', 'surah', 'lesson'];
    if (!validTypes.includes(audioType)) {
      throw ApiError.badRequest(`Invalid audioType. Must be one of: ${validTypes.join(', ')}`);
    }

    const id = `aud-${crypto.randomUUID()}`;
    const ext = path.extname(file.originalname).toLowerCase() || '.mp3';
    const key = sanitizeStorageKey(`audio/${audioType}/${id}${ext}`);

    const stored = await storageService.upload({
      key,
      buffer: file.buffer,
      mimeType: file.mimetype || 'audio/mpeg',
      metadata: {
        title,
        audioType,
        uploadedBy: req.user!.id,
      },
    });

    const now = new Date().toISOString();
    const asset: AudioAssetEntity = {
      id,
      title,
      language: String(req.body.language || 'ar'),
      lessonId: req.body.lessonId ? String(req.body.lessonId) : undefined,
      surahNumber: req.body.surahNumber ? Number(req.body.surahNumber) : undefined,
      verseNumber: req.body.verseNumber ? Number(req.body.verseNumber) : undefined,
      letterOrder: req.body.letterOrder ? Number(req.body.letterOrder) : undefined,
      audioType,
      storageProvider: stored.provider,
      storageKey: stored.key,
      storageUrl: `/api/audio/${id}/stream`,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
      durationSeconds: Number(req.body.durationSeconds || 0),
      reciterName: String(req.body.reciterName || 'Verified Reciter').trim(),
      reciterStyle: req.body.reciterStyle ? String(req.body.reciterStyle).trim() : 'Murattal',
      licenseNote: String(req.body.licenseNote || 'Licensed institutional recording').trim(),
      verificationStatus: req.body.verificationStatus === 'scholar_verified' ? 'scholar_verified' : 'verified_source',
      checksumSha256: stored.checksumSha256,
      createdAt: now,
      updatedAt: now,
    };

    const store = getStore();
    await store.upsert('audioAssets', asset);

    await recordAuditLog({
      req,
      action: 'audio.upload',
      entityType: 'audioAsset',
      entityId: asset.id,
      summary: `Uploaded ${asset.audioType} audio "${asset.title}" (${asset.sizeBytes} bytes, provider=${stored.provider})`,
    });

    res.status(201).json({ audioAsset: asset });
  }),
);

audioRouter.delete(
  '/:id',
  requireAuth,
  requirePermission('admin:audio'),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const asset = await store.getById<AudioAssetEntity>('audioAssets', String(req.params.id));
    if (!asset) throw ApiError.notFound('Audio asset not found');

    if (asset.storageProvider !== 'external_verified') {
      await storageService.delete(asset.storageProvider, asset.storageKey).catch(() => false);
    }
    await store.delete('audioAssets', asset.id);

    await recordAuditLog({
      req,
      action: 'audio.delete',
      entityType: 'audioAsset',
      entityId: asset.id,
      summary: `Deleted audio asset "${asset.title}"`,
    });

    res.json({ deleted: true, id: asset.id });
  }),
);
