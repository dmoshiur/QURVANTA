#!/usr/bin/env node
/**
 * Builds verified Uthmani Quran JSON dataset for QURVANTA from authoritative open editions:
 *  - Arabic Uthmani: The Noble Qur'an Encyclopedia (quranenc.com) via quran-json@3.1.2 (CC-BY-SA 4.0)
 *  - Transliteration: Tanzil.net (en.transliteration)
 *  - Bengali (bn): Muhiuddin Khan (Tanzil.net bn.bengali)
 *  - English (en): Saheeh International / Umm Muhammad (Tanzil.net en.sahih)
 *  - Chinese (zh): Muhammad Makin (QuranEnc.com chinese_makin)
 *  - Turkish (tr): Diyanet Isleri (Tanzil.net tr.diyanet)
 *  - Hindi (hi): Suhel Farooq Khan & Saifur Rahman Nadwi (Tanzil.net hi.hindi)
 *  - Japanese (ja): Ryoichi Mita (Tanzil.net ja.japanese)
 *
 * Run: node scripts/extract-quran-data.mjs [--all]
 */
import fs from 'node:fs';
import path from 'node:path';

const qjDir = process.env.QURAN_JSON_DIR || '/tmp/qj/package/dist';
const extraDir = process.env.QURAN_EXTRA_DIR || '/tmp/qj-extra';
const outFile = path.resolve(process.cwd(), 'apps/api/src/db/data/quran.verified.json');
const includeAll = process.argv.includes('--all');

// Full default curriculum set: Surah 1 (Al-Fatihah), Surah 67 (Al-Mulk), and Surahs 87-114 (28 Surahs of Juz Amma) = 30 complete verified Surahs
const DEFAULT_SURAHS = new Set([
  1, 67,
  87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100,
  101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114,
]);

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

const arChapters = readJson(path.join(qjDir, 'quran.json'));
const translitChapters = readJson(path.join(qjDir, 'quran_transliteration.json'));
const bnChapters = readJson(path.join(qjDir, 'quran_bn.json'));
const enChapters = readJson(path.join(qjDir, 'quran_en.json'));
const zhChapters = readJson(path.join(qjDir, 'quran_zh.json'));
const trChapters = readJson(path.join(qjDir, 'quran_tr.json'));
const hiFlat = readJson(path.join(extraDir, 'hi.json')).quran;
const jaFlat = readJson(path.join(extraDir, 'ja.json')).quran;

const hiMap = new Map();
for (const v of hiFlat) hiMap.set(`${v.chapter}:${v.verse}`, v.text);
const jaMap = new Map();
for (const v of jaFlat) jaMap.set(`${v.chapter}:${v.verse}`, v.text);

const surahs = [];
const verses = [];

for (let i = 0; i < arChapters.length; i++) {
  const ar = arChapters[i];
  const en = enChapters[i];
  const bn = bnChapters[i];
  const zh = zhChapters[i];
  const tr = trChapters[i];
  const tl = translitChapters[i];
  const num = ar.id;
  const hasFullText = includeAll || DEFAULT_SURAHS.has(num);

  surahs.push({
    id: `surah-${String(num).padStart(3, '0')}`,
    number: num,
    nameArabic: ar.name,
    transliteration: ar.transliteration,
    revelationType: ar.type,
    totalVerses: ar.total_verses,
    hasFullText,
    names: {
      en: en.translation || ar.transliteration,
      bn: bn.translation || ar.transliteration,
      zh: zh.translation || ar.transliteration,
      tr: tr.translation || ar.transliteration,
      hi: en.translation || ar.transliteration,
      ja: en.translation || ar.transliteration,
    },
    verificationStatus: 'verified_source',
    sourceAttribution: 'The Noble Qur\'an Encyclopedia (QuranEnc.com) — Uthmani Script',
  });

  if (hasFullText) {
    for (let j = 0; j < ar.verses.length; j++) {
      const av = ar.verses[j];
      const vNum = av.id;
      const key = `${num}:${vNum}`;
      const arabicWords = av.text.trim().split(/\s+/).filter(Boolean);
      const translitText = tl.verses[j]?.transliteration || '';
      const translitWords = translitText.trim().split(/\s+/).filter(Boolean);

      verses.push({
        id: `verse-${num}-${vNum}`,
        surahId: `surah-${String(num).padStart(3, '0')}`,
        surahNumber: num,
        verseNumber: vNum,
        verseKey: key,
        textArabic: av.text,
        transliteration: translitText,
        words: arabicWords.map((w, idx) => ({
          position: idx + 1,
          arabic: w,
          transliteration: translitWords[idx] || '',
        })),
        translations: {
          en: en.verses[j]?.translation || '',
          bn: bn.verses[j]?.translation || '',
          zh: zh.verses[j]?.translation || '',
          tr: tr.verses[j]?.translation || '',
          hi: hiMap.get(key) || '',
          ja: jaMap.get(key) || '',
        },
        verificationStatus: 'verified_source',
      });
    }
  }
}

const payload = {
  metadata: {
    generatedAt: '2026-12-07T00:00:00.000Z',
    totalSurahHeaders: surahs.length,
    includedFullSurahs: surahs.filter((s) => s.hasFullText).length,
    totalVersesIncluded: verses.length,
    sources: {
      arabic: { name: 'The Noble Qur\'an Encyclopedia (Uthmani)', url: 'https://quranenc.com', license: 'CC-BY-SA 4.0 (via quran-json@3.1.2)' },
      transliteration: { name: 'Tanzil.net English Transliteration', url: 'https://tanzil.net/trans/en.transliteration' },
      en: { name: 'Saheeh International (Umm Muhammad)', url: 'https://tanzil.net/trans/en.sahih' },
      bn: { name: 'Muhiuddin Khan', url: 'https://tanzil.net/trans/bn.bengali' },
      zh: { name: 'Muhammad Makin', url: 'https://quranenc.com/en/browse/chinese_makin' },
      tr: { name: 'Turkish Directorate of Religious Affairs (Diyanet)', url: 'https://tanzil.net/trans/tr.diyanet' },
      hi: { name: 'Suhel Farooq Khan & Saifur Rahman Nadwi', url: 'https://tanzil.net/trans/hi.hindi' },
      ja: { name: 'Ryoichi Mita', url: 'https://tanzil.net/trans/ja.japanese' },
    },
  },
  surahs,
  verses,
};

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(payload));
const sizeKB = Math.round(fs.statSync(outFile).size / 1024);
console.log(`Generated ${outFile}: ${surahs.length} surah headers, ${payload.metadata.includedFullSurahs} complete surahs, ${verses.length} verses (${sizeKB} KB)`);
