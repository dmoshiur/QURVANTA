import { Router } from 'express';
import type {
  AudioAssetEntity,
  QuranSurahEntity,
  QuranTranslationEntity,
  QuranVerseEntity,
  SupportedLanguage,
  UserProfileEntity,
} from '@qurvanta/shared';
import { getStore } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { ensureUserProfile } from '../services/progressService.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

export const quranRouter = Router();

quranRouter.get(
  '/surahs',
  asyncHandler(async (req, res) => {
    const store = getStore();
    const onlyFull = req.query.onlyFull === 'true';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    let surahs = await store.list<QuranSurahEntity>('quranSurahs', {
      orderBy: { field: 'number', direction: 'asc' },
    });
    if (onlyFull) surahs = surahs.filter((s) => s.hasFullText);
    if (q) {
      surahs = surahs.filter(
        (s) =>
          String(s.number) === q ||
          s.nameArabic.includes(q) ||
          s.transliteration.toLowerCase().includes(q) ||
          Object.values(s.names).some((n) => n.toLowerCase().includes(q)),
      );
    }

    const translations = await store.list<QuranTranslationEntity>('quranTranslations');
    res.json({
      surahs,
      translations,
      stats: {
        totalSurahs: 114,
        loadedFullSurahs: surahs.filter((s) => s.hasFullText).length,
      },
    });
  }),
);

quranRouter.get(
  '/surahs/:number',
  asyncHandler(async (req, res) => {
    const store = getStore();
    const num = Number.parseInt(String(req.params.number), 10);
    if (!Number.isFinite(num) || num < 1 || num > 114) {
      throw ApiError.badRequest('Surah number must be between 1 and 114');
    }

    const surah = await store.findOne<QuranSurahEntity>('quranSurahs', 'number', num);
    if (!surah) throw ApiError.notFound('Surah not found');

    const [verses, audioAssets, translations] = await Promise.all([
      store.list<QuranVerseEntity>('quranVerses', {
        filters: [{ field: 'surahNumber', op: '==', value: num }],
        orderBy: { field: 'verseNumber', direction: 'asc' },
      }),
      store.list<AudioAssetEntity>('audioAssets', {
        filters: [{ field: 'surahNumber', op: '==', value: num }],
      }),
      store.list<QuranTranslationEntity>('quranTranslations'),
    ]);

    res.json({ surah, verses, audioAssets, translations });
  }),
);

quranRouter.get(
  '/search',
  asyncHandler(async (req, res) => {
    const store = getStore();
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const lang = (
      typeof req.query.lang === 'string' && ['bn', 'en', 'zh', 'ja', 'hi', 'tr'].includes(req.query.lang)
        ? req.query.lang
        : 'en'
    ) as SupportedLanguage;

    if (q.length < 2) {
      return res.json({ results: [], query: q });
    }

    const lower = q.toLowerCase();
    const verses = await store.list<QuranVerseEntity>('quranVerses');
    const results = verses
      .filter(
        (v) =>
          v.verseKey === q ||
          v.textArabic.includes(q) ||
          v.transliteration.toLowerCase().includes(lower) ||
          (v.translations[lang] || '').toLowerCase().includes(lower) ||
          (v.translations.en || '').toLowerCase().includes(lower),
      )
      .slice(0, 40);

    res.json({ results, query: q, language: lang });
  }),
);

quranRouter.post(
  '/bookmarks/:verseKey',
  requireAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const verseKey = String(req.params.verseKey);
    if (!/^\d{1,3}:\d{1,3}$/.test(verseKey)) {
      throw ApiError.badRequest('Invalid verse key format (expected surah:verse e.g. 1:1)');
    }
    const profile = await ensureUserProfile(req.user!.id);
    const set = new Set(profile.bookmarkedVerses || []);
    let bookmarked = false;
    if (set.has(verseKey)) {
      set.delete(verseKey);
      bookmarked = false;
    } else {
      set.add(verseKey);
      bookmarked = true;
    }
    const updated = (await store.update<UserProfileEntity>('userProfiles', req.user!.id, {
      bookmarkedVerses: Array.from(set),
    }))!;
    res.json({ verseKey, bookmarked, bookmarkedVerses: updated.bookmarkedVerses });
  }),
);
