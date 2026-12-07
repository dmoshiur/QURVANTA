import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CloudOff,
  Database,
  Download,
  RefreshCw,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { LevelEntity } from '@qurvanta/shared';
import { useOffline } from '../contexts/OfflineContext';
import { useToast } from '../contexts/ToastContext';
import { useI18n } from '../i18n';
import { api } from '../lib/api';
import { offlineDb, type QueuedSyncMutation } from '../lib/db';
import { Badge, Button, Card, StatCard, formatBytes } from '../components/ui/Primitives';

const QUICK_SURAHS = [
  [1, 'Al-Fatihah'],
  [67, 'Al-Mulk'],
  [97, 'Al-Qadr'],
  [108, 'Al-Kawthar'],
  [112, 'Al-Ikhlas'],
  [113, 'Al-Falaq'],
  [114, 'An-Nas'],
] as const;

export default function OfflinePage() {
  const {
    online,
    syncing,
    stats,
    lastSyncedAt,
    syncNow,
    downloadLevelPackage,
    downloadSurahOffline,
    clearOfflineContent,
    isLevelDownloaded,
    refreshStats,
  } = useOffline();
  const { loc, t } = useI18n();
  const toast = useToast();

  const [levels, setLevels] = useState<LevelEntity[]>([]);
  const [queue, setQueue] = useState<QueuedSyncMutation[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadLocal = async () => {
    const q = await offlineDb.getAll<QueuedSyncMutation>('syncQueue');
    setQueue(q.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    await refreshStats();
  };

  useEffect(() => {
    void loadLocal();
    api
      .get<{ levels: LevelEntity[] }>('/api/curriculum/courses')
      .then((res) => setLevels(res.levels || []))
      .catch(() => {
        // Offline fallback uses downloaded packages already displayed via stats.packages
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDownloadLevel = async (id: string) => {
    setBusyId(id);
    await downloadLevelPackage(id);
    await loadLocal();
    setBusyId(null);
  };

  const handleDownloadSurah = async (num: number) => {
    setBusyId(`surah-${num}`);
    await downloadSurahOffline(num);
    await loadLocal();
    setBusyId(null);
  };

  const handleClear = async () => {
    if (
      !window.confirm(
        'Remove cached offline lessons, Surahs, and audio blobs? Your pending sync queue is preserved.',
      )
    ) {
      return;
    }
    await clearOfflineContent();
    await loadLocal();
  };

  const removeQueueItem = async (mutationId: string) => {
    await offlineDb.delete('syncQueue', mutationId);
    await loadLocal();
    toast.info('Removed item from pending sync queue.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Badge tone={online ? 'emerald' : 'amber'}>
            {online ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            {online ? t.offline.online : t.offline.offlineMode}
          </Badge>
          <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{t.offline.title}</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Powered by IndexedDB (<code>qurvanta-offline-v1</code>) and Service Worker caching — never <code>localStorage</code> as primary storage.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="primary"
            size="sm"
            loading={syncing}
            disabled={!online}
            onClick={async () => {
              await syncNow();
              await loadLocal();
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" /> {t.offline.syncNow}
          </Button>
          <Button variant="outline" size="sm" onClick={() => void handleClear()}>
            <Trash2 className="h-3.5 w-3.5" /> {t.offline.clearCache}
          </Button>
        </div>
      </div>

      {/* Telemetry Stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Pending Sync Items"
          value={stats.pendingSyncCount}
          sub={lastSyncedAt ? `Last sync ${new Date(lastSyncedAt).toLocaleTimeString()}` : 'Not synced yet'}
          icon={<RefreshCw className="h-5 w-5" />}
        />
        <StatCard
          label="Cached Levels & Lessons"
          value={`${stats.packages.length} / ${stats.lessonsCount}`}
          sub="Full offline access"
          icon={<Database className="h-5 w-5" />}
        />
        <StatCard
          label="Cached Quran Surahs"
          value={stats.surahsCount}
          sub="Authentic Uthmani text"
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent="gold"
        />
        <StatCard
          label="Cached Audio Size"
          value={formatBytes(stats.audioBytes + stats.pkgBytes)}
          sub={`${stats.audioCount} audio • ${stats.localRecordingsCount} draft(s)`}
          icon={<CloudOff className="h-5 w-5" />}
        />
      </div>

      {/* Sync Queue */}
      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Pending Sync Queue ({queue.length})</h2>
          <Badge tone="neutral">Idempotent + Conflict-Safe</Badge>
        </div>
        {queue.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">
            All local progress, quiz attempts, and bookmarks are synchronized with the server.
          </p>
        ) : (
          <div className="space-y-2">
            {queue.map((item) => (
              <div
                key={item.mutationId}
                className="surface-subtle flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-xs"
              >
                <div>
                  <span className="font-semibold capitalize">{item.type.replace('_', ' ')}</span>
                  <span className="ml-2 text-[var(--text-secondary)]">
                    Queued {new Date(item.createdAt).toLocaleString()}
                  </span>
                  {item.retries > 0 && (
                    <span className="ml-2 text-amber-600">
                      Retries: {item.retries} {item.lastError ? `(${item.lastError})` : ''}
                    </span>
                  )}
                </div>
                <Button size="xs" variant="ghost" onClick={() => void removeQueueItem(item.mutationId)}>
                  Discard
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Downloadable Course Levels */}
      <Card className="space-y-3">
        <h2 className="text-base font-semibold">Downloadable Curriculum Levels</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {levels.map((lvl) => {
            const cached = isLevelDownloaded(lvl.id);
            return (
              <div
                key={lvl.id}
                className="surface-subtle flex items-center justify-between gap-3 rounded-xl p-3.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-[#8d6a1a] dark:text-[#e5c169]">
                      L{String(lvl.number).padStart(2, '0')}
                    </span>
                    {cached && <Badge tone="emerald">Cached</Badge>}
                  </div>
                  <div className="truncate text-sm font-semibold">{loc(lvl.title)}</div>
                </div>
                <Button
                  size="xs"
                  variant={cached ? 'secondary' : 'primary'}
                  loading={busyId === lvl.id}
                  disabled={!online}
                  onClick={() => void handleDownloadLevel(lvl.id)}
                >
                  <Download className="h-3.5 w-3.5" /> {cached ? 'Update' : 'Download'}
                </Button>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Quick Quran Surah Downloads */}
      <Card className="space-y-3">
        <h2 className="text-base font-semibold">Quick Offline Surah Packs</h2>
        <div className="flex flex-wrap gap-2">
          {QUICK_SURAHS.map(([num, name]) => (
            <Button
              key={num}
              size="sm"
              variant="secondary"
              loading={busyId === `surah-${num}`}
              disabled={!online}
              onClick={() => void handleDownloadSurah(num)}
            >
              <Download className="h-3.5 w-3.5" /> {num}. {name}
            </Button>
          ))}
        </div>
      </Card>
    </div>
  );
}
