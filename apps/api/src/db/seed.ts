import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  QuranSurahEntity,
  QuranTranslationEntity,
  QuranVerseEntity,
  UserEntity,
  UserProfileEntity,
} from '@qurvanta/shared';
import type { DataStore } from './repository.js';
import { SEED_ALPHABET } from './data/alphabet.js';
import { SEED_COURSES, SEED_LANGUAGES, SEED_LESSONS, SEED_LEVELS, SEED_WORDS } from './data/curriculum.js';
import { SEED_TAJWEED_RULES } from './data/tajweed.js';
import { SEED_QUIZZES } from './data/quizzes.js';
import { env } from '../config/env.js';
import { hashPassword } from '../utils/crypto.js';
import { logger } from '../utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface VerifiedQuranFile {
  metadata: {
    sources: Record<string, { name: string; url: string; license?: string }>;
  };
  surahs: Omit<QuranSurahEntity, 'createdAt' | 'updatedAt' | 'published'>[];
  verses: Omit<QuranVerseEntity, 'createdAt' | 'updatedAt'>[];
}

function loadVerifiedQuranData(): VerifiedQuranFile {
  const candidates = [
    path.resolve(__dirname, 'data/quran.verified.json'),
    path.resolve(process.cwd(), 'apps/api/src/db/data/quran.verified.json'),
    path.resolve(process.cwd(), 'src/db/data/quran.verified.json'),
  ];
  for (const fp of candidates) {
    if (fs.existsSync(fp)) {
      return JSON.parse(fs.readFileSync(fp, 'utf8')) as VerifiedQuranFile;
    }
  }
  throw new Error('Verified Quran dataset (quran.verified.json) not found.');
}

const NOW = '2026-12-07T00:00:00.000Z';

export async function ensureSeedData(store: DataStore, options?: { force?: boolean }): Promise<void> {
  const force = Boolean(options?.force);

  const existingLangs = await store.count('languages');
  if (force || existingLangs === 0) {
    await store.batchUpsert('languages', SEED_LANGUAGES);
  }

  if (force || (await store.count('courses')) === 0) {
    await store.batchUpsert('courses', SEED_COURSES);
  }

  if (force || (await store.count('levels')) === 0) {
    await store.batchUpsert('levels', SEED_LEVELS);
  }

  if (force || (await store.count('lessons')) === 0) {
    await store.batchUpsert('lessons', SEED_LESSONS);
  }

  if (force || (await store.count('alphabet')) === 0) {
    await store.batchUpsert('alphabet', SEED_ALPHABET);
  }

  if (force || (await store.count('words')) === 0) {
    await store.batchUpsert('words', SEED_WORDS);
  }

  if (force || (await store.count('tajweedRules')) === 0) {
    await store.batchUpsert('tajweedRules', SEED_TAJWEED_RULES);
  }

  if (force || (await store.count('quizzes')) === 0) {
    await store.batchUpsert('quizzes', SEED_QUIZZES);
  }

  if (force || (await store.count('quranSurahs')) === 0 || (await store.count('quranVerses')) === 0) {
    const qdata = loadVerifiedQuranData();
    const surahs: QuranSurahEntity[] = qdata.surahs.map((s) => ({
      ...s,
      published: true,
      createdAt: NOW,
      updatedAt: NOW,
    }));
    const verses: QuranVerseEntity[] = qdata.verses.map((v) => ({
      ...v,
      createdAt: NOW,
      updatedAt: NOW,
    }));
    await store.batchUpsert('quranSurahs', surahs);
    await store.batchUpsert('quranVerses', verses);

    const translations: QuranTranslationEntity[] = (
      [
        { lang: 'bn', key: 'bn.bengali', license: 'Tanzil Terms (non-commercial verbatim attribution)' },
        { lang: 'en', key: 'en.sahih', license: 'Tanzil Terms (verbatim attribution)' },
        { lang: 'zh', key: 'chinese_makin', license: 'QuranEnc CC-BY-SA 4.0' },
        { lang: 'ja', key: 'ja.japanese', license: 'Tanzil Terms / fawazahmed0 public dataset' },
        { lang: 'hi', key: 'hi.hindi', license: 'Tanzil Terms / fawazahmed0 public dataset' },
        { lang: 'tr', key: 'tr.diyanet', license: 'Tanzil Terms (verbatim attribution)' },
      ] as const
    ).map((t) => ({
      id: `trans-${t.lang}`,
      language: t.lang,
      editionKey: t.key,
      translatorName: qdata.metadata.sources[t.lang]?.name || t.key,
      sourceUrl: qdata.metadata.sources[t.lang]?.url || 'https://tanzil.net',
      license: t.license,
      verificationStatus: 'verified_source',
      enabled: true,
      createdAt: NOW,
      updatedAt: NOW,
    }));
    await store.batchUpsert('quranTranslations', translations);
    logger.info('Seeded verified Quran catalog', {
      surahHeaders: surahs.length,
      fullVerses: verses.length,
    });
  }

  // Default general system settings (never stores plaintext secrets)
  if (!(await store.getById('systemSettings', 'general'))) {
    await store.upsert('systemSettings', {
      id: 'general',
      key: 'general',
      value: {
        appName: env.appName,
        tagline: 'Learn • Recite • Understand',
        defaultLanguage: 'en',
        allowSelfRegistration: true,
        requireEmailVerification: env.email.verificationRequired,
        maintenanceMode: false,
        defaultDailyGoalMinutes: 15,
        quranTextAttribution: 'Uthmani text: The Noble Qur’an Encyclopedia (QuranEnc.com) via quran-json (CC-BY-SA 4.0)',
        externalVerifiedAudioEnabled: false,
        defaultReciterName: 'Upload Verified Reciter Audio',
      },
      createdAt: NOW,
      updatedAt: NOW,
    });
  }

  // Optional Bootstrap Super Admin from environment variables ONLY (never hardcoded credentials)
  if (env.bootstrapAdmin.email && env.bootstrapAdmin.password) {
    const email = env.bootstrapAdmin.email.trim().toLowerCase();
    const existing = await store.findOne<UserEntity>('users', 'email', email);
    if (!existing) {
      const id = 'usr-bootstrap-admin';
      const nowIso = new Date().toISOString();
      const user: UserEntity = {
        id,
        email,
        displayName: env.bootstrapAdmin.name,
        role: 'super_admin',
        status: 'active',
        emailVerified: true,
        authProvider: 'local',
        passwordHash: await hashPassword(env.bootstrapAdmin.password),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const profile: UserProfileEntity = {
        id,
        userId: id,
        preferredLanguage: 'en',
        theme: 'light',
        dailyGoalMinutes: 20,
        arabicFontSize: 'lg',
        showTransliteration: true,
        showTranslation: true,
        showWordByWord: false,
        preferredReciter: 'Verified Local',
        xp: 0,
        streakDays: 0,
        longestStreakDays: 0,
        currentLevelNumber: 1,
        todayMinutesStudied: 0,
        totalMinutesStudied: 0,
        bookmarkedVerses: [],
        linkedStudentIds: [],
        emailRemindersEnabled: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await store.upsert('users', user);
      await store.upsert('userProfiles', profile);
      logger.info('Bootstrapped initial Super Admin from BOOTSTRAP_ADMIN_EMAIL');
    }
  }
}
