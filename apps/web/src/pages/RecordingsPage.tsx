import React, { useEffect, useState } from 'react';
import { Mic, Trash2, Upload } from 'lucide-react';
import type { RecitationSubmissionEntity } from '@qurvanta/shared';
import { useAuth } from '../contexts/AuthContext';
import { useOffline } from '../contexts/OfflineContext';
import { useToast } from '../contexts/ToastContext';
import { useI18n } from '../i18n';
import { api } from '../lib/api';
import { offlineDb, type StoredLocalRecording } from '../lib/db';
import { PlayAudioButton } from '../components/audio/PlayAudioButton';
import { VoiceRecorder } from '../components/recorder/VoiceRecorder';
import { Badge, Button, Card, EmptyState } from '../components/ui/Primitives';

const PRESETS = [
  {
    title: 'Surah Al-Fatihah 1:1–2',
    surahNumber: 1,
    arabic: 'بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ ﴿١﴾ ٱلۡحَمۡدُ لِلَّهِ رَبِّ ٱلۡعَٰلَمِينَ ﴿٢﴾',
  },
  {
    title: 'Surah Al-Ikhlas 112:1–4',
    surahNumber: 112,
    arabic:
      'قُلۡ هُوَ ٱللَّهُ أَحَدٌ ﴿١﴾ ٱللَّهُ ٱلصَّمَدُ ﴿٢﴾ لَمۡ يَلِدۡ وَلَمۡ يُولَدۡ ﴿٣﴾ وَلَمۡ يَكُن لَّهُۥ كُفُوًا أَحَدُۢ ﴿٤﴾',
  },
  {
    title: 'Arabic Alphabet (ا – خ)',
    arabic: 'ا  •  ب  •  ت  •  ث  •  ج  •  ح  •  خ',
  },
];

export default function RecordingsPage() {
  const { user } = useAuth();
  const { t } = useI18n();
  const { refreshStats } = useOffline();
  const toast = useToast();

  const [presetIdx, setPresetIdx] = useState(0);
  const [recordings, setRecordings] = useState<RecitationSubmissionEntity[]>([]);
  const [drafts, setDrafts] = useState<StoredLocalRecording[]>([]);
  const [uploadingId, setUploadingId] = useState<string | null>(null);

  const load = async () => {
    const localDrafts = await offlineDb.getAll<StoredLocalRecording>('localRecordings');
    setDrafts(localDrafts.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    if (user) {
      const res = await api
        .get<{ recordings: RecitationSubmissionEntity[] }>('/api/recordings')
        .catch(() => null);
      if (res) setRecordings(res.recordings);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const uploadDraft = async (d: StoredLocalRecording) => {
    if (!user) {
      toast.info('Please sign in to upload drafts.');
      return;
    }
    setUploadingId(d.id);
    try {
      const fd = new FormData();
      fd.append('file', d.blob, `${d.id}.webm`);
      fd.append('title', d.title);
      fd.append('targetArabic', d.targetArabic);
      fd.append('durationSeconds', String(d.durationSeconds));
      if (d.lessonId) fd.append('lessonId', d.lessonId);
      if (d.surahNumber) fd.append('surahNumber', String(d.surahNumber));
      await api.upload('/api/recordings', fd);
      await offlineDb.delete('localRecordings', d.id);
      await refreshStats();
      toast.success('Draft uploaded for teacher review!');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingId(null);
    }
  };

  const deleteRecording = async (id: string) => {
    try {
      await api.delete(`/api/recordings/${id}`);
      setRecordings((prev) => prev.filter((r) => r.id !== id));
      toast.info('Recording deleted.');
    } catch {
      toast.error('Failed to delete recording.');
    }
  };

  const preset = PRESETS[presetIdx]!;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <Badge tone="gold">
          <Mic className="h-3 w-3" /> VOICE ASSESSMENT STUDIO
        </Badge>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
          {t.nav.recordings}
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Record your recitation, listen back critically, save offline drafts, and submit to qualified teachers for Makharij &amp; Tajweed review.
        </p>
      </div>

      {/* Prompt selector */}
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p, idx) => (
          <button
            key={p.title}
            type="button"
            onClick={() => setPresetIdx(idx)}
            className={`rounded-xl border px-3 py-1.5 text-xs font-medium ${
              idx === presetIdx
                ? 'border-[#063b2b] bg-[#063b2b] text-white dark:bg-[#0d6f52]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            {p.title}
          </button>
        ))}
      </div>

      <VoiceRecorder
        title={preset.title}
        targetArabic={preset.arabic}
        surahNumber={preset.surahNumber}
        onSubmitted={() => void load()}
      />

      {/* Offline IndexedDB Drafts */}
      {drafts.length > 0 && (
        <Card className="space-y-3">
          <h2 className="text-base font-semibold">Saved Offline Drafts ({drafts.length})</h2>
          <div className="space-y-2.5">
            {drafts.map((d) => (
              <div
                key={d.id}
                className="surface-subtle flex flex-wrap items-center justify-between gap-3 rounded-xl p-3"
              >
                <div>
                  <div className="text-sm font-semibold">{d.title}</div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    {d.durationSeconds}s &bull; {new Date(d.createdAt).toLocaleString()}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="xs"
                    loading={uploadingId === d.id}
                    onClick={() => void uploadDraft(d)}
                  >
                    <Upload className="h-3.5 w-3.5" /> Submit Now
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={async () => {
                      await offlineDb.delete('localRecordings', d.id);
                      await refreshStats();
                      await load();
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Submission History */}
      <div className="space-y-3">
        <h2 className="text-base font-semibold">Submission History &amp; Teacher Reviews</h2>
        {recordings.length === 0 ? (
          <EmptyState
            icon={<Mic className="h-6 w-6" />}
            title="No recordings submitted yet"
            description={
              user
                ? 'Use the recorder above to submit your first verse or alphabet recitation.'
                : 'Sign in to submit recordings and view teacher rubric evaluations.'
            }
          />
        ) : (
          recordings.map((r) => (
            <Card key={r.id} className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold">{r.title}</h3>
                    <Badge
                      tone={
                        r.status === 'approved'
                          ? 'emerald'
                          : r.status === 'needs_revision'
                            ? 'amber'
                            : r.status === 'reviewed'
                              ? 'sky'
                              : 'neutral'
                      }
                    >
                      {r.status.replace('_', ' ')}
                    </Badge>
                  </div>
                  <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
                    {r.durationSeconds}s &bull; Submitted {new Date(r.submittedAt).toLocaleString()}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <PlayAudioButton
                    size="xs"
                    label="Play"
                    track={{
                      id: r.audioAssetId,
                      title: r.title,
                      reciterName: r.studentName,
                      audioType: 'recording',
                      url: r.audioUrl,
                      mimeType: r.mimeType,
                      requiresAuth: true,
                    }}
                  />
                  <Button size="xs" variant="ghost" onClick={() => void deleteRecording(r.id)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              {r.teacherFeedback && (
                <div className="rounded-xl border border-emerald-700/20 bg-emerald-700/6 p-3.5 text-xs dark:bg-emerald-500/10">
                  <div className="font-semibold text-[#063b2b] dark:text-emerald-200">
                    Feedback from {r.reviewedByName || 'Teacher'}
                  </div>
                  <p className="mt-1 leading-relaxed">{r.teacherFeedback}</p>
                  {r.rubric && (
                    <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {(
                        [
                          ['Makharij', r.rubric.makharij],
                          ['Harakat', r.rubric.harakat],
                          ['Tajweed', r.rubric.tajweed],
                          ['Fluency', r.rubric.fluency],
                        ] as const
                      ).map(([k, v]) => (
                        <div key={k} className="rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-center">
                          <div className="text-[10px] text-[var(--text-secondary)]">{k}</div>
                          <div className="text-sm font-bold text-[#063b2b] dark:text-[#e5c169]">
                            {v}/5
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
