import React, { useEffect, useState } from 'react';
import { Sparkles, Volume2 } from 'lucide-react';
import type { AlphabetLetterEntity } from '@qurvanta/shared';
import { useI18n } from '../i18n';
import { api } from '../lib/api';
import { offlineDb } from '../lib/db';
import { PlayAudioButton } from '../components/audio/PlayAudioButton';
import { Badge, Card, Skeleton } from '../components/ui/Primitives';

const HEAVY_LETTERS = new Set(['خ', 'ص', 'ض', 'غ', 'ط', 'ق', 'ظ']);

export default function AlphabetPage() {
  const { loc, t } = useI18n();
  const [letters, setLetters] = useState<AlphabetLetterEntity[]>([]);
  const [selected, setSelected] = useState<AlphabetLetterEntity | null>(null);
  const [filter, setFilter] = useState<'all' | 'non_connectors' | 'heavy'>('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api
      .get<{ letters: AlphabetLetterEntity[] }>('/api/curriculum/alphabet')
      .then(async (res) => {
        if (!active) return;
        setLetters(res.letters);
        setSelected(res.letters[0] || null);
        await offlineDb.putMany('alphabet', res.letters).catch(() => undefined);
      })
      .catch(async () => {
        const cached = await offlineDb.getAll<AlphabetLetterEntity>('alphabet');
        cached.sort((a, b) => a.order - b.order);
        if (active && cached.length) {
          setLetters(cached);
          setSelected(cached[0] || null);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const visible = letters.filter((l) => {
    if (filter === 'non_connectors') return !l.connectsAfter;
    if (filter === 'heavy') return HEAVY_LETTERS.has(l.arabic);
    return true;
  });

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full rounded-2xl" />
        <div className="grid grid-cols-4 gap-3 sm:grid-cols-7">
          {Array.from({ length: 14 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Badge tone="gold">
            <Sparkles className="h-3 w-3" /> LEVEL 01 &amp; 02 INTERACTIVE LAB
          </Badge>
          <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
            {t.nav.alphabet} (28 Arabic Letters)
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Arranged right-to-left just like the Mushaf. Select any letter to inspect its 4 contextual forms, Harakat sounds, and Makhraj articulation point.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['all', 'All 28 Letters'],
              ['non_connectors', '6 Non-Connectors'],
              ['heavy', '7 Heavy (Tafkheem)'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                filter === key
                  ? 'border-[#063b2b] bg-[#063b2b] text-[#f8f5ee] dark:bg-[#0d6f52]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* RTL 28-letter interactive tile grid */}
        <div className="lg:col-span-7">
          <div dir="rtl" className="grid grid-cols-4 gap-2.5 sm:grid-cols-5 md:grid-cols-7">
            {visible.map((l) => {
              const active = selected?.id === l.id;
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setSelected(l)}
                  className={`group flex flex-col items-center justify-center rounded-2xl border px-2 py-3 text-center transition-all ${
                    active
                      ? 'border-[#c89b3c] bg-[#063b2b] text-[#f8f5ee] shadow-md'
                      : 'surface-card hover:border-[#0b6b4f]/50 dark:hover:border-[#c89b3c]/50'
                  }`}
                >
                  <span className="text-[10px] font-medium opacity-60">{l.order}</span>
                  <span
                    className={`font-arabic-compact text-4xl leading-none ${
                      active ? 'text-[#f2d68a]' : 'text-[#063b2b] dark:text-[#f2ede2]'
                    }`}
                  >
                    {l.arabic}
                  </span>
                  <span className="mt-1.5 w-full truncate text-[11px] font-medium" dir="ltr">
                    {loc(l.names)}
                  </span>
                  {!l.connectsAfter && (
                    <span
                      title="Does not connect to the left"
                      className={`mt-1 h-1.5 w-1.5 rounded-full ${
                        active ? 'bg-[#e5c169]' : 'bg-[#c89b3c]'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-[var(--text-secondary)]">
            <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#c89b3c]" />
            Gold dot marks the 6 right-only connectors (ا د ذ ر ز و) that never join to the following letter.
          </p>
        </div>

        {/* Selected Letter Inspector */}
        <div className="lg:col-span-5">
          {selected && (
            <Card className="sticky top-20 space-y-5">
              <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="gold">#{selected.order} of 28</Badge>
                    {!selected.connectsAfter && <Badge tone="amber">Right-Only</Badge>}
                    {HEAVY_LETTERS.has(selected.arabic) && <Badge tone="emerald">Heavy (Tafkheem)</Badge>}
                  </div>
                  <h2 className="mt-2 text-2xl font-bold">{loc(selected.names)}</h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    <span className="font-arabic-compact text-base">{selected.nameArabic}</span>{' '}
                    &bull; Sound: <strong>{selected.phonetic}</strong> &bull; IPA:{' '}
                    <code>{selected.ipa}</code>
                  </p>
                </div>
                <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-[#c89b3c]/40 bg-[#063b2b] text-[#f2d68a]">
                  <span className="font-arabic-compact text-5xl">{selected.arabic}</span>
                </div>
              </div>

              {/* Audio trigger */}
              <PlayAudioButton
                size="md"
                className="w-full"
                label={`${t.lesson.listen}: ${selected.nameTranslit} (${selected.phonetic})`}
                track={{
                  id: `alpha-${selected.id}`,
                  title: `${selected.nameTranslit} (${selected.arabic})`,
                  subtitle: selected.makhrajCategory,
                  arabicText: `${selected.nameArabic}، ${selected.harakatExamples.fatha.arabic}، ${selected.harakatExamples.kasra.arabic}، ${selected.harakatExamples.damma.arabic}`,
                  audioType: 'letter',
                }}
              />

              {/* Contextual Forms */}
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Contextual Shapes
                </h3>
                <div className="grid grid-cols-4 gap-2 text-center">
                  {(
                    [
                      ['Isolated', selected.forms.isolated],
                      ['Initial', selected.forms.initial],
                      ['Medial', selected.forms.medial],
                      ['Final', selected.forms.final],
                    ] as const
                  ).map(([lbl, form]) => (
                    <div key={lbl} className="surface-subtle rounded-xl py-2.5">
                      <div className="font-arabic-compact text-2xl font-semibold text-[#063b2b] dark:text-[#f2d68a]">
                        {form}
                      </div>
                      <div className="mt-0.5 text-[10px] text-[var(--text-secondary)]">{lbl}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Harakat Vowel Drills */}
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  With Short Vowels (Harakat)
                </h3>
                <div className="grid grid-cols-3 gap-2 text-center">
                  {(
                    [
                      ['Fatha', selected.harakatExamples.fatha],
                      ['Kasra', selected.harakatExamples.kasra],
                      ['Damma', selected.harakatExamples.damma],
                    ] as const
                  ).map(([name, ex]) => (
                    <div key={name} className="surface-subtle rounded-xl p-2.5">
                      <div className="font-arabic-compact text-3xl">{ex.arabic}</div>
                      <div className="mt-0.5 text-xs font-semibold">{ex.sound}</div>
                      <div className="text-[10px] text-[var(--text-secondary)]">{name}</div>
                      <div className="mt-1.5 flex justify-center">
                        <PlayAudioButton
                          size="xs"
                          track={{
                            id: `alpha-${selected.id}-${name}`,
                            title: `${selected.nameTranslit} + ${name} (${ex.sound})`,
                            arabicText: ex.arabic,
                            audioType: 'letter',
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Makhraj & Guide */}
              <div className="space-y-2.5 text-xs">
                <div className="rounded-xl border border-[#0b6b4f]/20 bg-[#0b6b4f]/6 p-3 dark:bg-emerald-500/10">
                  <div className="font-semibold text-[#063b2b] dark:text-emerald-200">
                    Makhraj: {selected.makhrajCategory}
                  </div>
                  <p className="mt-0.5 leading-relaxed text-[var(--text-secondary)]">
                    {loc(selected.makhrajTip)}
                  </p>
                </div>
                <p className="leading-relaxed text-[var(--text-secondary)]">
                  <strong>Visual cue:</strong> {loc(selected.pronunciationGuide)}
                </p>
              </div>

              {/* Example Word */}
              <div className="surface-subtle flex items-center justify-between rounded-xl px-4 py-3">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Example Word
                  </div>
                  <div className="text-sm font-semibold">{selected.exampleWord.transliteration}</div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    {loc(selected.exampleWord.meaning)}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-arabic-compact text-3xl text-[#063b2b] dark:text-[#f2d68a]">
                    {selected.exampleWord.arabic}
                  </span>
                  <PlayAudioButton
                    size="xs"
                    track={{
                      id: `alpha-word-${selected.id}`,
                      title: selected.exampleWord.transliteration,
                      arabicText: selected.exampleWord.arabic,
                      audioType: 'word',
                    }}
                  />
                </div>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
