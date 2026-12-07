/**
 * QURVANTA IndexedDB Offline-First Database (`qurvanta-offline-v1`).
 * Stores substantial offline curriculum packages, verified Surahs/verses,
 * quizzes, audio binary blobs, local voice recordings, and pending sync mutations.
 * Never uses localStorage as the primary data store.
 */

const DB_NAME = 'qurvanta-offline-v1';
const DB_VERSION = 1;

export type OfflineStoreName =
  | 'packages'
  | 'lessons'
  | 'surahs'
  | 'alphabet'
  | 'tajweed'
  | 'quizzes'
  | 'audioBlobs'
  | 'localRecordings'
  | 'syncQueue'
  | 'meta';

export interface StoredLevelPackage {
  levelId: string;
  levelNumber: number;
  titleEn: string;
  lessonCount: number;
  verseCount: number;
  audioCount: number;
  sizeBytes: number;
  downloadedAt: string;
}

export interface StoredAudioBlob {
  assetId: string;
  title: string;
  mimeType: string;
  sizeBytes: number;
  blob: Blob;
  cachedAt: string;
}

export interface QueuedSyncMutation {
  mutationId: string;
  type: 'progress_update' | 'quiz_attempt' | 'bookmark_toggle' | 'study_minutes';
  payload: Record<string, unknown>;
  clientTimestamp: string;
  retries: number;
  lastError?: string;
  createdAt: string;
}

export interface StoredLocalRecording {
  id: string;
  title: string;
  targetArabic: string;
  durationSeconds: number;
  mimeType: string;
  blob: Blob;
  lessonId?: string;
  surahNumber?: number;
  createdAt: string;
  uploaded: boolean;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is unavailable in this environment'));
  }

  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      const create = (name: OfflineStoreName, keyPath: string) => {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath });
        }
      };
      create('packages', 'levelId');
      create('lessons', 'id');
      create('surahs', 'number');
      create('alphabet', 'id');
      create('tajweed', 'id');
      create('quizzes', 'id');
      create('audioBlobs', 'assetId');
      create('localRecordings', 'id');
      create('syncQueue', 'mutationId');
      create('meta', 'key');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  return dbPromise;
}

async function runTx<T>(
  storeName: OfflineStoreName,
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = work(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const offlineDb = {
  async put<T>(storeName: OfflineStoreName, value: T): Promise<void> {
    await runTx(storeName, 'readwrite', (s) => s.put(value));
  },

  async putMany<T>(storeName: OfflineStoreName, values: T[]): Promise<void> {
    if (!values.length) return;
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      for (const v of values) store.put(v);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  async get<T>(storeName: OfflineStoreName, key: IDBValidKey): Promise<T | undefined> {
    try {
      return await runTx<T | undefined>(storeName, 'readonly', (s) => s.get(key));
    } catch {
      return undefined;
    }
  },

  async getAll<T>(storeName: OfflineStoreName): Promise<T[]> {
    try {
      return await runTx<T[]>(storeName, 'readonly', (s) => s.getAll());
    } catch {
      return [];
    }
  },

  async delete(storeName: OfflineStoreName, key: IDBValidKey): Promise<void> {
    await runTx(storeName, 'readwrite', (s) => s.delete(key));
  },

  async clear(storeName: OfflineStoreName): Promise<void> {
    await runTx(storeName, 'readwrite', (s) => s.clear());
  },

  async clearAllOfflineContent(): Promise<void> {
    const stores: OfflineStoreName[] = [
      'packages',
      'lessons',
      'surahs',
      'alphabet',
      'tajweed',
      'quizzes',
      'audioBlobs',
    ];
    for (const s of stores) {
      await this.clear(s);
    }
  },

  async getStats() {
    const [packages, lessons, surahs, audioBlobs, syncQueue, localRecordings] = await Promise.all([
      this.getAll<StoredLevelPackage>('packages'),
      this.getAll('lessons'),
      this.getAll('surahs'),
      this.getAll<StoredAudioBlob>('audioBlobs'),
      this.getAll<QueuedSyncMutation>('syncQueue'),
      this.getAll<StoredLocalRecording>('localRecordings'),
    ]);

    const audioBytes = audioBlobs.reduce((sum, a) => sum + (a.sizeBytes || 0), 0);
    const pkgBytes = packages.reduce((sum, p) => sum + (p.sizeBytes || 0), 0);
    let quotaBytes = 0;
    let usageBytes = audioBytes + pkgBytes;
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      try {
        const est = await navigator.storage.estimate();
        quotaBytes = est.quota || 0;
        if (est.usage) usageBytes = Math.max(usageBytes, est.usage);
      } catch {
        // Ignore browser storage quota API restriction
      }
    }

    return {
      packages,
      lessonsCount: lessons.length,
      surahsCount: surahs.length,
      audioCount: audioBlobs.length,
      audioBytes,
      pkgBytes,
      usageBytes,
      quotaBytes,
      pendingSyncCount: syncQueue.length,
      localRecordingsCount: localRecordings.length,
    };
  },
};
