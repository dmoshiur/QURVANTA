import React, { useEffect, useState } from 'react';
import { Award, BookOpenCheck, Info } from 'lucide-react';
import type { TajweedRuleEntity } from '@qurvanta/shared';
import { useI18n } from '../i18n';
import { api } from '../lib/api';
import { offlineDb } from '../lib/db';
import { PlayAudioButton } from '../components/audio/PlayAudioButton';
import { Badge, Card, Skeleton, VerificationBadge } from '../components/ui/Primitives';

const CATEGORIES = [
  ['all', 'All Rules'],
  ['makharij', 'Makharij'],
  ['sifaat', 'Sifaat'],
  ['noon_sakinah', 'Noon Sakinah'],
  ['tanween', 'Tanween'],
  ['meem_sakinah', 'Meem Sakinah'],
  ['ghunna', 'Ghunna'],
  ['madd', 'Madd'],
  ['waqf_ibtida', 'Waqf & Ibtida'],
] as const;

export default function TajweedPage() {
  const { loc, t } = useI18n();
  const [rules, setRules] = useState<TajweedRuleEntity[]>([]);
  const [category, setCategory] = useState<string>('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api
      .get<{ rules: TajweedRuleEntity[] }>('/api/curriculum/tajweed')
      .then(async (res) => {
        if (!active) return;
        setRules(res.rules);
        await offlineDb.putMany('tajweed', res.rules).catch(() => undefined);
      })
      .catch(async () => {
        const cached = await offlineDb.getAll<TajweedRuleEntity>('tajweed');
        if (active) setRules(cached.sort((a, b) => a.order - b.order));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const visible = category === 'all' ? rules : rules.filter((r) => r.category === category);

  return (
    <div className="space-y-6">
      <div>
        <Badge tone="gold">
          <Award className="h-3 w-3" /> LEVEL 07 REFERENCE GUIDE
        </Badge>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{t.nav.tajweed}</h1>
        <p className="mt-1 max-w-3xl text-sm text-[var(--text-secondary)]">
          Classical Makharij &amp; Tajweed study reference paired with verified Uthmani Quranic examples. Always confirm practical articulation orally with a qualified Quran teacher.
        </p>
      </div>

      <div className="flex items-start gap-2.5 rounded-2xl border border-[#c89b3c]/35 bg-[#c89b3c]/10 px-4 py-3 text-xs text-[#5d4713] dark:text-[#ecd088]">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          <strong>Scholarly Verification Workflow:</strong> Rules marked <em>Pending Scholar Review</em> include classical references (<em>Al-Jazariyyah</em> / <em>Tuhfat al-Atfal</em>) and await sign-off by your institutional Qari/Admin in <strong>Admin &gt; Tajweed Content</strong>.
        </p>
      </div>

      {/* Category Pills */}
      <div className="flex flex-wrap gap-1.5">
        {CATEGORIES.map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setCategory(key)}
            className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
              category === key
                ? 'border-[#063b2b] bg-[#063b2b] text-white dark:bg-[#0d6f52]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-44 w-full rounded-2xl" />
          <Skeleton className="h-44 w-full rounded-2xl" />
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {visible.map((rule) => (
            <Card key={rule.id} className="flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: rule.colorCode }}
                    />
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      {rule.category.replace('_', ' ')}
                    </span>
                  </div>
                  <VerificationBadge status={rule.verificationStatus} labels={t.lesson} />
                </div>

                <div>
                  <div className="font-arabic-compact text-right text-2xl text-[#063b2b] dark:text-[#f2d68a]">
                    {rule.arabicTerm}
                  </div>
                  <h2 className="mt-1 text-lg font-bold">{loc(rule.title)}</h2>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">
                    {loc(rule.summary)}
                  </p>
                </div>

                <p className="rounded-xl bg-[var(--bg-subtle)] p-3 text-xs leading-relaxed">
                  {loc(rule.detailedGuide)}
                </p>

                {rule.triggerLetters.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      Key letters:
                    </span>
                    <div dir="rtl" className="flex flex-wrap gap-1.5">
                      {rule.triggerLetters.map((ch) => (
                        <span
                          key={ch}
                          className="font-arabic-compact flex h-8 w-8 items-center justify-center rounded-lg border border-[#c89b3c]/40 bg-[#063b2b] text-lg text-[#f2d68a]"
                        >
                          {ch}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {rule.examples.length > 0 && (
                  <div className="space-y-2">
                    {rule.examples.map((ex, i) => (
                      <div
                        key={i}
                        className="rounded-xl border border-[#e5ddd0] bg-[#faf7f1] p-3 dark:border-[#1c3a30] dark:bg-[#091914]"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <PlayAudioButton
                              size="xs"
                              track={{
                                id: `taj-${rule.id}-${i}`,
                                title: `${rule.transliteration} example`,
                                arabicText: ex.arabic.replace(/•/g, '،'),
                                audioType: 'verse',
                              }}
                            />
                            {ex.surahRef && <Badge tone="gold">Quran {ex.surahRef}</Badge>}
                          </div>
                          <span className="font-arabic min-w-0 max-w-full break-words text-right text-xl">{ex.arabic}</span>
                        </div>
                        <div className="mt-1 text-xs italic text-[#0b6b4f] dark:text-[#e2be69]">
                          {ex.transliteration}
                        </div>
                        <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
                          {loc(ex.explanation)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5 border-t border-[var(--border-subtle)] pt-3 text-[11px] text-[var(--text-secondary)]">
                <BookOpenCheck className="h-3.5 w-3.5 shrink-0 text-[#0b6b4f]" />
                <span>
                  {rule.sourceCitation}
                  {rule.reviewedBy ? ` • Approved by ${rule.reviewedBy}` : ''}
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
