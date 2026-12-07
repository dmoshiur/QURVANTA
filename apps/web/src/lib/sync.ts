import { api } from './api';
import { offlineDb, type QueuedSyncMutation } from './db';

export function makeMutationId(prefix = 'mut'): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`;
}

export async function enqueueOfflineMutation(
  type: QueuedSyncMutation['type'],
  payload: Record<string, unknown>,
  mutationId?: string,
): Promise<QueuedSyncMutation> {
  const now = new Date().toISOString();
  const entry: QueuedSyncMutation = {
    mutationId: mutationId || makeMutationId(type.slice(0, 4)),
    type,
    payload,
    clientTimestamp: now,
    retries: 0,
    createdAt: now,
  };
  await offlineDb.put('syncQueue', entry);
  return entry;
}

export async function flushOfflineSyncQueue(): Promise<{
  synced: number;
  deduplicated: number;
  merged: number;
  failed: number;
  remaining: number;
}> {
  const queue = await offlineDb.getAll<QueuedSyncMutation>('syncQueue');
  if (queue.length === 0) {
    return { synced: 0, deduplicated: 0, merged: 0, failed: 0, remaining: 0 };
  }

  // Chronological order ensures intuitive merge sequencing
  queue.sort((a, b) => a.clientTimestamp.localeCompare(b.clientTimestamp));

  const res = await api.post<{
    syncedAt: string;
    results: { mutationId: string; status: 'synced' | 'deduplicated' | 'merged' | 'error'; detail?: string }[];
  }>('/api/progress/sync', {
    mutations: queue.map((m) => ({
      mutationId: m.mutationId,
      type: m.type,
      payload: m.payload,
      clientTimestamp: m.clientTimestamp,
    })),
  });

  let synced = 0;
  let deduplicated = 0;
  let merged = 0;
  let failed = 0;

  for (const r of res.results) {
    if (r.status === 'synced' || r.status === 'deduplicated' || r.status === 'merged') {
      await offlineDb.delete('syncQueue', r.mutationId);
      if (r.status === 'synced') synced += 1;
      else if (r.status === 'deduplicated') deduplicated += 1;
      else merged += 1;
    } else {
      failed += 1;
      const existing = queue.find((q) => q.mutationId === r.mutationId);
      if (existing) {
        await offlineDb.put<QueuedSyncMutation>('syncQueue', {
          ...existing,
          retries: existing.retries + 1,
          lastError: r.detail || 'Sync failed',
        });
      }
    }
  }

  await offlineDb.put('meta', { key: 'lastSyncedAt', value: res.syncedAt });
  const remaining = (await offlineDb.getAll('syncQueue')).length;
  return { synced, deduplicated, merged, failed, remaining };
}
