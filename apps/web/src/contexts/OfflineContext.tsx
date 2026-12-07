import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, resolveApiUrl } from '../lib/api';
import { offlineDb, type StoredAudioBlob, type StoredLevelPackage } from '../lib/db';
import { flushOfflineSyncQueue } from '../lib/sync';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

interface OfflineStats {
  packages: StoredLevelPackage[];
  lessonsCount: number;
  surahsCount: number;
  audioCount: number;
  audioBytes: number;
  pkgBytes: number;
  usageBytes: number;
  quotaBytes: number;
  pendingSyncCount: number;
  localRecordingsCount: number;
}

interface OfflineContextValue {
  online: boolean;
  syncing: boolean;
  downloadingLevelId: string | null;
  lastSyncedAt: string | null;
  stats: OfflineStats;
  refreshStats: () => Promise<void>;
  syncNow: (silent?: boolean) => Promise<void>;
  downloadLevelPackage: (levelId: string) => Promise<void>;
  removeLevelPackage: (levelId: string) => Promise<void>;
  downloadSurahOffline: (surahNumber: number) => Promise<void>;
  cacheAudioAsset: (asset: { id: string; title: string; url: string; mimeType?: string }) => Promise<void>;
  clearOfflineContent: () => Promise<void>;
  isLevelDownloaded: (levelId: string) => boolean;
}

const EMPTY_STATS: OfflineStats = {
  packages: [],
  lessonsCount: 0,
  surahsCount: 0,
  audioCount: 0,
  audioBytes: 0,
  pkgBytes: 0,
  usageBytes: 0,
  quotaBytes: 0,
  pendingSyncCount: 0,
  localRecordingsCount: 0,
};

const OfflineContext = createContext<OfflineContextValue | null>(null);

export function OfflineProvider({ children }: { children: React.ReactNode }) {
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [syncing, setSyncing] = useState(false);
  const [downloadingLevelId, setDownloadingLevelId] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [stats, setStats] = useState<OfflineStats>(EMPTY_STATS);
  const { user, refreshUser } = useAuth();
  const toast = useToast();

  const refreshStats = useCallback(async () => {
    try {
      const s = await offlineDb.getStats();
      setStats(s);
      const meta = await offlineDb.get<{ key: string; value: string }>('meta', 'lastSyncedAt');
      if (meta?.value) setLastSyncedAt(meta.value);
    } catch {
      // ignore
    }
  }, []);

  const syncNow = useCallback(
    async (silent = false) => {
      if (!navigator.onLine || !user || syncing) return;
      setSyncing(true);
      try {
        const res = await flushOfflineSyncQueue();
        await refreshStats();
        const totalDone = res.synced + res.deduplicated + res.merged;
        if (totalDone > 0) {
          await refreshUser();
          if (!silent) {
            toast.success(`Synchronized ${totalDone} offline update(s) successfully.`);
          }
        } else if (!silent && res.failed === 0) {
          toast.info('Everything is already synchronized.');
        } else if (res.failed > 0 && !silent) {
          toast.error(`${res.failed} change(s) failed to sync and will retry automatically.`);
        }
      } catch {
        if (!silent) toast.error('Sync paused — server unreachable.');
      } finally {
        setSyncing(false);
      }
    },
    [refreshStats, refreshUser, syncing, toast, user],
  );

  useEffect(() => {
    refreshStats();
    const onUp = () => {
      setOnline(true);
      syncNow(true);
    };
    const onDown = () => setOnline(false);
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
    };
  }, [refreshStats, syncNow]);

  useEffect(() => {
    if (online && user && stats.pendingSyncCount > 0 && !syncing) {
      const t = setTimeout(() => syncNow(true), 2000);
      return () => clearTimeout(t);
    }
  }, [online, user, stats.pendingSyncCount, syncing, syncNow]);

  const cacheAudioAsset = useCallback(
    async (asset: { id: string; title: string; url: string; mimeType?: string }) => {
      const res = await fetch(resolveApiUrl(asset.url));
      if (!res.ok) throw new Error('Audio download failed');
      const blob = await res.blob();
      const record: StoredAudioBlob = {
        assetId: asset.id,
        title: asset.title,
        mimeType: asset.mimeType || blob.type || 'audio/mpeg',
        sizeBytes: blob.size,
        blob,
        cachedAt: new Date().toISOString(),
      };
      await offlineDb.put('audioBlobs', record);
      await refreshStats();
    },
    [refreshStats],
  );

  const downloadLevelPackage = useCallback(
    async (levelId: string) => {
      setDownloadingLevelId(levelId);
      try {
        const pkg = await api.get<{
          level: { id: string; number: number; title: { en: string } };
          lessons: { id: string }[];
          quizzes: { id: string }[];
          alphabet: { id: string }[];
          tajweedRules: { id: string }[];
          surahs: { number: number }[];
          verses: { surahNumber: number }[];
          audioAssets: { id: string; title: string; storageUrl: string; mimeType: string }[];
        }>(`/api/curriculum/offline-package/${levelId}`);

        await offlineDb.putMany('lessons', pkg.lessons);
        await offlineDb.putMany('quizzes', pkg.quizzes);
        await offlineDb.putMany('alphabet', pkg.alphabet);
        await offlineDb.putMany('tajweed', pkg.tajweedRules);

        for (const s of pkg.surahs) {
          const sVerses = pkg.verses.filter((v) => v.surahNumber === s.number);
          await offlineDb.put('surahs', { number: s.number, surah: s, verses: sVerses });
        }

        let audioBytes = 0;
        let cachedAudioCount = 0;
        for (const a of pkg.audioAssets) {
          try {
            const resp = await fetch(resolveApiUrl(a.storageUrl));
            if (resp.ok) {
              const blob = await resp.blob();
              audioBytes += blob.size;
              cachedAudioCount += 1;
              await offlineDb.put<StoredAudioBlob>('audioBlobs', {
                assetId: a.id,
                title: a.title,
                mimeType: a.mimeType || blob.type || 'audio/mpeg',
                sizeBytes: blob.size,
                blob,
                cachedAt: new Date().toISOString(),
              });
            }
          } catch {
            // Continue caching rest of package
          }
        }

        const jsonSize = new Blob([JSON.stringify(pkg)]).size;
        const meta: StoredLevelPackage = {
          levelId: pkg.level.id,
          levelNumber: pkg.level.number,
          titleEn: pkg.level.title.en,
          lessonCount: pkg.lessons.length,
          verseCount: pkg.verses.length,
          audioCount: cachedAudioCount,
          sizeBytes: jsonSize + audioBytes,
          downloadedAt: new Date().toISOString(),
        };
        await offlineDb.put('packages', meta);
        await refreshStats();
        toast.success(`Downloaded Level ${pkg.level.number} (${pkg.lessons.length} lessons) for offline study.`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to download offline package.');
      } finally {
        setDownloadingLevelId(null);
      }
    },
    [refreshStats, toast],
  );

  const removeLevelPackage = useCallback(
    async (levelId: string) => {
      await offlineDb.delete('packages', levelId);
      await refreshStats();
      toast.info('Removed offline package index.');
    },
    [refreshStats, toast],
  );

  const downloadSurahOffline = useCallback(
    async (surahNumber: number) => {
      const data = await api.get<{ surah: { number: number; transliteration: string }; verses: unknown[] }>(
        `/api/quran/surahs/${surahNumber}`,
      );
      await offlineDb.put('surahs', { number: surahNumber, surah: data.surah, verses: data.verses });
      await refreshStats();
      toast.success(`Saved Surah ${data.surah.transliteration} offline.`);
    },
    [refreshStats, toast],
  );

  const clearOfflineContent = useCallback(async () => {
    await offlineDb.clearAllOfflineContent();
    await refreshStats();
    toast.info('Cleared offline cache (pending sync queue preserved safely).');
  }, [refreshStats, toast]);

  const isLevelDownloaded = useCallback(
    (levelId: string) => stats.packages.some((p) => p.levelId === levelId),
    [stats.packages],
  );

  return (
    <OfflineContext.Provider
      value={{
        online,
        syncing,
        downloadingLevelId,
        lastSyncedAt,
        stats,
        refreshStats,
        syncNow,
        downloadLevelPackage,
        removeLevelPackage,
        downloadSurahOffline,
        cacheAudioAsset,
        clearOfflineContent,
        isLevelDownloaded,
      }}
    >
      {children}
    </OfflineContext.Provider>
  );
}

export function useOffline() {
  const ctx = useContext(OfflineContext);
  if (!ctx) throw new Error('useOffline must be used within OfflineProvider');
  return ctx;
}
