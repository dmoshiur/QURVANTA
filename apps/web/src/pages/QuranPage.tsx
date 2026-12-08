import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Bookmark,
  BookMarked,
  CheckCircle2,
  Download,
  Mic,
  Play,
  Search,
  Type,
} from 'lucide-react';
import type {
  AudioAssetEntity,
  QuranSurahEntity,
  QuranTranslationEntity,
  QuranVerseEntity,
} from '@qurvanta/shared';
import { useAudio, type PlayableTrack } from '../contexts/AudioContext';
import { useAuth } from '../contexts/AuthContext';
import { useOffline } from '../contexts/OfflineContext';
import { useToast } from '../contexts/ToastContext';
import { useI18n } from '../i18n';
import { api, ApiClientError } from '../lib/api';
import { offlineDb } from '../lib/db';
import { enqueueOfflineMutation } from '../lib/sync';
import { PlayAudioButton } from '../components/audio/PlayAudioButton';
import { VoiceRecorder } from '../components/recorder/VoiceRecorder';
import { Badge, Button, Card, Modal, Skeleton } from '../components/ui/Primitives';

const FONT_SIZES = ['text-2xl', 'text-3xl', 'text-4xl', 'text-[42px]'] as const;

export default function QuranPage() {
  const [params, setParams] = useSearchParams();
  const { user, profile, refreshUser } = useAuth();
  const { language, t, loc } = useI18n();
  const { currentTrack, activeWordPosition, playTrack } = useAudio();
  const { downloadSurahOffline, refreshStats } = useOffline();
  const toast = useToast();

  const [surahs, setSurahs] = useState<QuranSurahEntity[]>([]);
  const [translations, setTranslations] = useState<QuranTranslationEntity[]>([]);
  const [onlyFull, setOnlyFull] = useState(true);
  const [surahFilter, setSurahFilter] = useState('');
  const [selectedNum, setSelectedNum] = useState<number>(() => {
    const n = Number(params.get('surah'));
    return n >= 1 && n <= 114 ? n : 1;
  });

  const [activeSurah, setActiveSurah] = useState<QuranSurahEntity | null>(null);
  const [verses, setVerses] = useState<QuranVerseEntity[]>([]);
  const [surahAudio, setSurahAudio] = useState<AudioAssetEntity[]>([]);
  const [loadingSurah, setLoadingSurah] = useState(true);
  const [fromOffline, setFromOffline] = useState(false);

  const [showWordByWord, setShowWordByWord] = useState(false);
  const [showTranslit, setShowTranslit] = useState(true);
  const [showTranslation, setShowTranslation] = useState(true);
  const [fontIdx, setFontIdx] = useState(1);
  const [bookmarks, setBookmarks] = useState<Set<string>>(new Set());

  const [verseQuery, setVerseQuery] = useState('');
  const [searchResults, setSearchResults] = useState<QuranVerseEntity[] | null>(null);
  const [recordVerse, setRecordVerse] = useState<QuranVerseEntity | null>(null);

  useEffect(() => {
    setBookmarks(new Set(profile?.bookmarkedVerses || []));
  }, [profile]);

  useEffect(() => {
    let active = true;
    api
      .get<{ surahs: QuranSurahEntity[]; translations: QuranTranslationEntity[] }>('/api/quran/surahs')
      .then((res) => {
        if (active) {
          setSurahs(res.surahs);
          setTranslations(res.translations);
        }
      })
      .catch(async () => {
        const cached = await offlineDb.getAll<{ number: number; surah: QuranSurahEntity }>('surahs');
        if (active && cached.length) {
          setSurahs(cached.map((c) => c.surah).sort((a, b) => a.number - b.number));
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const loadSurah = async () => {
      setLoadingSurah(true);
      setFromOffline(false);
      try {
        const res = await api.get<{
          surah: QuranSurahEntity;
          verses: QuranVerseEntity[];
          audioAssets: AudioAssetEntity[];
        }>(`/api/quran/surahs/${selectedNum}`);
        if (!active) return;
        setActiveSurah(res.surah);
        setVerses(res.verses);
        setSurahAudio(res.audioAssets);
        if (res.verses.length > 0) {
          await offlineDb
            .put('surahs', { number: selectedNum, surah: res.surah, verses: res.verses })
            .catch(() => undefined);
        }
      } catch {
        const cached = await offlineDb.get<{ surah: QuranSurahEntity; verses: QuranVerseEntity[] }>(
          'surahs',
          selectedNum,
        );
        if (cached && active) {
          setActiveSurah(cached.surah);
          setVerses(cached.verses);
          setSurahAudio([]);
          setFromOffline(true);
        }
      } finally {
        if (active) setLoadingSurah(false);
      }
    };
    void loadSurah();
    return () => {
      active = false;
    };
  }, [selectedNum]);

  const selectSurah = (num: number) => {
    setSelectedNum(num);
    setSearchResults(null);
    setParams({ surah: String(num) });
  };

  const filteredSurahs = useMemo(() => {
    const q = surahFilter.trim().toLowerCase();
    return surahs.filter((s) => {
      if (onlyFull && !s.hasFullText) return false;
      if (!q) return true;
      return (
        String(s.number) === q ||
        s.nameArabic.includes(q) ||
        s.transliteration.toLowerCase().includes(q) ||
        Object.values(s.names).some((n) => n.toLowerCase().includes(q))
      );
    });
  }, [surahs, onlyFull, surahFilter]);

  const verseQueue: PlayableTrack[] = useMemo(() => {
    const byVerse = new Map<number, AudioAssetEntity>();
    for (const a of surahAudio) {
      if (a.verseNumber) byVerse.set(a.verseNumber, a);
    }
    return verses.map((v) => {
      const asset = byVerse.get(v.verseNumber);
      return {
        id: asset?.id || `verse-${v.verseKey}`,
        title: `${activeSurah?.transliteration || `Surah ${v.surahNumber}`} ${v.verseKey}`,
        subtitle: asset ? asset.reciterStyle : undefined,
        reciterName: asset?.reciterName,
        arabicText: v.textArabic,
        audioType: 'verse',
        url: asset?.storageUrl,
        mimeType: asset?.mimeType,
        wordTimings: asset?.wordTimings,
        verseKey: v.verseKey,
      };
    });
  }, [verses, surahAudio, activeSurah]);

  const toggleBookmark = async (verseKey: string) => {
    if (!user) {
      toast.info('Sign in to bookmark Quran verses across devices.');
      return;
    }
    const nextVal = !bookmarks.has(verseKey);
    setBookmarks((prev) => {
      const n = new Set(prev);
      if (nextVal) n.add(verseKey);
      else n.delete(verseKey);
      return n;
    });
    try {
      await api.post(`/api/quran/bookmarks/${encodeURIComponent(verseKey)}`);
      await refreshUser();
      toast.success(nextVal ? `Bookmarked ${verseKey}` : `Removed bookmark ${verseKey}`);
    } catch (err) {
      if (err instanceof ApiClientError && err.isNetworkError) {
        await enqueueOfflineMutation('bookmark_toggle', { verseKey, bookmarked: nextVal });
        await refreshStats();
        toast.info('Bookmark queued offline for automatic sync.');
      }
    }
  };

  const runVerseSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verseQuery.trim().length < 2) {
      setSearchResults(null);
      return;
    }
    try {
      const res = await api.get<{ results: QuranVerseEntity[] }>(
        `/api/quran/search?q=${encodeURIComponent(verseQuery.trim())}&lang=${language}`,
      );
      setSearchResults(res.results);
    } catch {
      toast.error('Verse search requires internet connection.');
    }
  };

  const activeTranslationMeta = translations.find((tr) => tr.language === language);

  return (
    <div className="space-y-5">
      {/* Top header & verse search */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Badge tone="gold">
            <BookMarked className="h-3 w-3" /> VERIFIED UTHMANI SCRIPT
          </Badge>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight sm:text-3xl">{t.quran.title}</h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">{t.quran.subtitle}</p>
        </div>
        <form onSubmit={runVerseSearch} className="flex w-full gap-2 sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--text-secondary)]" />
            <input
              type="search"
              value={verseQuery}
              onChange={(e) => {
                setVerseQuery(e.target.value);
                if (!e.target.value.trim()) setSearchResults(null);
              }}
              placeholder={t.quran.searchVersesPlaceholder}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2 pl-8 pr-3 text-xs focus:border-[#0b6b4f] focus:outline-none"
            />
          </div>
          <Button type="submit" size="sm" variant="secondary">
            Search
          </Button>
        </form>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Surah Directory Sidebar */}
        <Card padding="p-3" className="h-fit space-y-3 lg:sticky lg:top-20 lg:col-span-4">
          <input
            type="search"
            value={surahFilter}
            onChange={(e) => setSurahFilter(e.target.value)}
            placeholder={t.quran.searchPlaceholder}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs focus:border-[#0b6b4f] focus:outline-none"
          />
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setOnlyFull(true)}
              className={`rounded-lg py-1.5 text-[11px] font-medium ${
                onlyFull
                  ? 'bg-[#063b2b] text-white dark:bg-[#0d6f52]'
                  : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
              }`}
            >
              {t.quran.loadedOnly}
            </button>
            <button
              type="button"
              onClick={() => setOnlyFull(false)}
              className={`rounded-lg py-1.5 text-[11px] font-medium ${
                !onlyFull
                  ? 'bg-[#063b2b] text-white dark:bg-[#0d6f52]'
                  : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
              }`}
            >
              {t.quran.allSurahs}
            </button>
          </div>
          <div className="max-h-[55vh] space-y-1 overflow-y-auto pr-1">
            {filteredSurahs.map((s) => {
              const active = s.number === selectedNum && !searchResults;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => selectSurah(s.number)}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                    active
                      ? 'bg-[#063b2b] text-[#f8f5ee] dark:bg-[#0d6f52]'
                      : 'hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold ${
                        active
                          ? 'bg-[#c89b3c] text-[#05271c]'
                          : 'bg-[var(--bg-subtle)] text-[#063b2b] dark:text-[#e5c169]'
                      }`}
                    >
                      {s.number}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold">{s.transliteration}</div>
                      <div className={`truncate text-[10px] ${active ? 'text-emerald-100/80' : 'text-[var(--text-secondary)]'}`}>
                        {loc(s.names)} &bull; {s.totalVerses}v
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className={`font-arabic-compact text-base ${active ? 'text-[#f2d68a]' : ''}`}>
                      {s.nameArabic}
                    </div>
                    {!s.hasFullText && (
                      <div className="text-[9px] opacity-60">Index only</div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </Card>

        {/* Main Reading Pane */}
        <div className="space-y-4 lg:col-span-8">
          {searchResults ? (
            <Card className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold">
                  Search Results for “{verseQuery}” ({searchResults.length})
                </h2>
                <Button size="xs" variant="ghost" onClick={() => setSearchResults(null)}>
                  Clear
                </Button>
              </div>
              {searchResults.length === 0 ? (
                <p className="py-6 text-center text-sm text-[var(--text-secondary)]">
                  No matching verses found in the loaded verified catalog.
                </p>
              ) : (
                <div className="space-y-3">
                  {searchResults.map((v) => (
                    <div key={v.id} className="surface-subtle rounded-2xl p-4">
                      <div className="flex items-center justify-between">
                        <Badge tone="gold">{v.verseKey}</Badge>
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => selectSurah(v.surahNumber)}
                        >
                          Open Surah {v.surahNumber} →
                        </Button>
                      </div>
                      <div className="font-arabic mt-2 text-right text-2xl">{v.textArabic}</div>
                      <div className="mt-1 text-xs italic text-[#0b6b4f] dark:text-[#e2be69]">
                        {v.transliteration}
                      </div>
                      <div className="mt-1 text-sm">{v.translations[language] || v.translations.en}</div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          ) : loadingSurah ? (
            <div className="space-y-3">
              <Skeleton className="h-36 w-full rounded-2xl" />
              <Skeleton className="h-32 w-full rounded-2xl" />
              <Skeleton className="h-32 w-full rounded-2xl" />
            </div>
          ) : activeSurah ? (
            <>
              {/* Surah Calligraphy Banner */}
              <div className="pattern-islamic rounded-3xl border border-[#c89b3c]/40 bg-[#063b2b] p-6 text-center text-[#f8f5ee]">
                <div className="flex items-center justify-center gap-2 text-xs text-[#e5c169]">
                  <span>SURAH {activeSurah.number}</span>
                  <span>&bull;</span>
                  <span className="capitalize">{activeSurah.revelationType}</span>
                  <span>&bull;</span>
                  <span>{activeSurah.totalVerses} Verses</span>
                  {fromOffline && <Badge tone="amber">Offline</Badge>}
                </div>
                <div className="font-arabic mt-1 text-4xl text-[#f4e0a3]">
                  {activeSurah.nameArabic}
                </div>
                <h2 className="text-xl font-bold">{activeSurah.transliteration}</h2>
                <p className="text-xs text-emerald-100/80">{loc(activeSurah.names)}</p>

                {verses.length > 0 && (
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    <Button
                      variant="gold"
                      size="sm"
                      onClick={() => {
                        if (verseQueue[0]) void playTrack(verseQueue[0], verseQueue);
                      }}
                    >
                      <Play className="h-3.5 w-3.5" /> {t.quran.playSurah}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="border-white/25 text-white hover:bg-white/10"
                      onClick={() => void downloadSurahOffline(activeSurah.number)}
                    >
                      <Download className="h-3.5 w-3.5" /> {t.quran.downloadSurah}
                    </Button>
                  </div>
                )}
              </div>

              {/* Reader Controls Bar */}
              <Card padding="p-3" className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    [showWordByWord, () => setShowWordByWord((v) => !v), t.quran.wordByWord],
                    [showTranslit, () => setShowTranslit((v) => !v), t.quran.transliteration],
                    [showTranslation, () => setShowTranslation((v) => !v), t.quran.translation],
                  ].map(([active, toggle, label]) => (
                    <button
                      key={String(label)}
                      type="button"
                      onClick={toggle as () => void}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                        active
                          ? 'border-[#063b2b] bg-[#063b2b] text-white dark:bg-[#0d6f52]'
                          : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                      }`}
                    >
                      {String(label)}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5 text-xs">
                  <Type className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  <button
                    type="button"
                    onClick={() => setFontIdx((i) => Math.max(0, i - 1))}
                    className="min-h-6 rounded border border-[var(--border-subtle)] px-2 py-0.5 font-semibold hover:bg-[var(--bg-subtle)]"
                  >
                    A-
                  </button>
                  <button
                    type="button"
                    onClick={() => setFontIdx((i) => Math.min(FONT_SIZES.length - 1, i + 1))}
                    className="min-h-6 rounded border border-[var(--border-subtle)] px-2 py-0.5 font-semibold hover:bg-[var(--bg-subtle)]"
                  >
                    A+
                  </button>
                </div>
              </Card>

              {/* Verses List */}
              {verses.length === 0 ? (
                <Card className="space-y-2 py-10 text-center">
                  <h3 className="text-base font-semibold">
                    Full text for Surah {activeSurah.transliteration} is not yet imported
                  </h3>
                  <p className="mx-auto max-w-md text-xs text-[var(--text-secondary)]">
                    To keep the default offline core lightweight, QURVANTA ships with 30 verified complete Surahs (Al-Fatihah, Al-Mulk, and Surahs 87–114 of Juz ‘Amma). Run{' '}
                    <code>node scripts/extract-quran-data.mjs --all</code> or import verified Tanzil/QuranEnc JSON in Admin &gt; Quran Content to load all 6,236 verses.
                  </p>
                </Card>
              ) : (
                <div className="space-y-3">
                  {/* Bismillah header for Surahs other than 1 and 9 */}
                  {activeSurah.number !== 1 && activeSurah.number !== 9 && (
                    <div className="font-arabic py-2 text-center text-2xl text-[#063b2b] dark:text-[#f2d68a]">
                      بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ
                    </div>
                  )}

                  {verses.map((v, vi) => {
                    const isActiveVerse = currentTrack?.verseKey === v.verseKey;
                    const isBookmarked = bookmarks.has(v.verseKey);
                    const track = verseQueue[vi]!;
                    return (
                      <Card
                        key={v.id}
                        className={`space-y-3 transition-colors ${
                          isActiveVerse
                            ? 'border-[#c89b3c] ring-1 ring-[#c89b3c]/35'
                            : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex h-7 items-center rounded-full border border-[#c89b3c]/45 bg-[#c89b3c]/12 px-2.5 text-xs font-bold text-[#7c5d16] dark:text-[#ecd088]">
                              {v.verseKey}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <PlayAudioButton size="xs" track={track} queue={verseQueue} />
                            <button
                              type="button"
                              onClick={() => setRecordVerse(v)}
                              title={t.quran.recordVerse}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2 text-xs hover:bg-[var(--bg-subtle)]"
                            >
                              <Mic className="h-3.5 w-3.5" />
                              <span className="hidden sm:inline">{t.quran.recordVerse}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void toggleBookmark(v.verseKey)}
                              aria-label="Bookmark verse"
                              className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border transition-colors ${
                                isBookmarked
                                  ? 'border-[#c89b3c] bg-[#c89b3c]/20 text-[#8d6a1a] dark:text-[#e5c169]'
                                  : 'border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)]'
                              }`}
                            >
                              <Bookmark className={`h-3.5 w-3.5 ${isBookmarked ? 'fill-current' : ''}`} />
                            </button>
                          </div>
                        </div>

                        {/* Authentic Arabic Text or Word-by-Word Tiles */}
                        {showWordByWord ? (
                          <div dir="rtl" className="flex flex-wrap gap-2.5 py-2">
                            {v.words.map((w) => {
                              const hl = isActiveVerse && activeWordPosition === w.position;
                              return (
                                <button
                                  key={w.position}
                                  type="button"
                                  onClick={() =>
                                    void playTrack({
                                      id: `word-${v.verseKey}-${w.position}`,
                                      title: `${w.transliteration || w.arabic} (${v.verseKey})`,
                                      arabicText: w.arabic,
                                      audioType: 'word',
                                    })
                                  }
                                  className={`rounded-xl border px-3 py-2 text-center transition-colors ${
                                    hl
                                      ? 'border-[#c89b3c] bg-[#c89b3c]/20'
                                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[#0b6b4f]/50'
                                  }`}
                                >
                                  <div className="font-arabic-compact text-2xl">{w.arabic}</div>
                                  {w.transliteration && (
                                    <div
                                      dir="ltr"
                                      className="mt-0.5 text-[10px] text-[var(--text-secondary)]"
                                    >
                                      {w.transliteration}
                                    </div>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <div
                            className={`font-arabic py-1 text-right text-[#12211c] dark:text-[#f5efe3] ${FONT_SIZES[fontIdx]}`}
                          >
                            {v.words.map((w, wi) => {
                              const hl = isActiveVerse && activeWordPosition === w.position;
                              return (
                                <span
                                  key={w.position}
                                  className={
                                    hl
                                      ? 'rounded bg-[#c89b3c]/28 px-0.5 text-[#063b2b] dark:text-[#f8e19d]'
                                      : ''
                                  }
                                >
                                  {w.arabic}
                                  {wi < v.words.length - 1 ? ' ' : ''}
                                </span>
                              );
                            })}
                            <span className="mr-2 inline-block text-lg text-[#c89b3c]">
                              ﴿{v.verseNumber}﴾
                            </span>
                          </div>
                        )}

                        {showTranslit && v.transliteration && (
                          <p className="text-xs italic leading-relaxed text-[#0b6b4f] dark:text-[#e2be69]">
                            {v.transliteration}
                          </p>
                        )}

                        {showTranslation && (
                          <p className="text-sm leading-relaxed text-[var(--text-primary)]">
                            {v.translations[language] || v.translations.en}
                          </p>
                        )}
                      </Card>
                    );
                  })}

                  {/* Scholarly Source Attribution Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-2.5 text-[11px] text-[var(--text-secondary)]">
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#0b6b4f]" />
                      Arabic: {activeSurah.sourceAttribution}
                    </span>
                    {activeTranslationMeta && (
                      <span>Translation ({language.toUpperCase()}): {activeTranslationMeta.translatorName}</span>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>

      {/* Verse Recitation Modal */}
      <Modal
        open={Boolean(recordVerse)}
        onClose={() => setRecordVerse(null)}
        title={recordVerse ? `Record Verse ${recordVerse.verseKey}` : ''}
      >
        {recordVerse && (
          <VoiceRecorder
            title={`${activeSurah?.transliteration || 'Surah'} ${recordVerse.verseKey}`}
            targetArabic={recordVerse.textArabic}
            surahNumber={recordVerse.surahNumber}
            verseKey={recordVerse.verseKey}
            onSubmitted={() => setRecordVerse(null)}
          />
        )}
      </Modal>
    </div>
  );
}
