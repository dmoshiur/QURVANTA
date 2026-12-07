import fs from 'node:fs';
import path from 'node:path';
import type { BaseEntity, CollectionName, PaginatedResult } from '@qurvanta/shared';
import {
  compareValues,
  getFieldValue,
  matchesFilter,
  type DataStore,
  type QueryFilter,
  type QueryOptions,
} from './repository.js';

const ALL_COLLECTIONS: CollectionName[] = [
  'users',
  'userProfiles',
  'languages',
  'courses',
  'levels',
  'lessons',
  'alphabet',
  'words',
  'quranSurahs',
  'quranVerses',
  'quranTranslations',
  'tajweedRules',
  'audioAssets',
  'quizzes',
  'quizAttempts',
  'learningProgress',
  'userAchievements',
  'teacherAssignments',
  'recitationSubmissions',
  'notifications',
  'systemSettings',
  'emailLogs',
  'auditLogs',
];

/**
 * Atomic, low-memory JSON-per-collection store used when running locally without
 * Firebase credentials (or during automated integration tests).
 */
export class LocalFileStore implements DataStore {
  readonly mode = 'local' as const;
  private cache = new Map<CollectionName, Map<string, BaseEntity>>();
  private dir: string;
  private persistToDisk: boolean;

  constructor(dir: string, options?: { inMemory?: boolean }) {
    this.dir = dir;
    this.persistToDisk = !options?.inMemory;
    if (this.persistToDisk) {
      fs.mkdirSync(this.dir, { recursive: true });
    }
  }

  private filePath(collection: CollectionName): string {
    return path.join(this.dir, `${collection}.json`);
  }

  private loadCollection(collection: CollectionName): Map<string, BaseEntity> {
    const existing = this.cache.get(collection);
    if (existing) return existing;

    const map = new Map<string, BaseEntity>();
    if (this.persistToDisk) {
      const fp = this.filePath(collection);
      if (fs.existsSync(fp)) {
        try {
          const raw = fs.readFileSync(fp, 'utf8');
          const arr = JSON.parse(raw) as BaseEntity[];
          for (const item of arr) {
            if (item && item.id) map.set(item.id, item);
          }
        } catch {
          // Leave empty if corrupt; caller can reseed or restore backup
        }
      }
    }
    this.cache.set(collection, map);
    return map;
  }

  private saveCollection(collection: CollectionName): void {
    if (!this.persistToDisk) return;
    const map = this.loadCollection(collection);
    const fp = this.filePath(collection);
    const tmp = `${fp}.${process.pid}.${Date.now()}.tmp`;
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(Array.from(map.values())));
    fs.renameSync(tmp, fp);
  }

  async getById<T extends BaseEntity>(collection: CollectionName, id: string): Promise<T | null> {
    const map = this.loadCollection(collection);
    const found = map.get(id);
    return found ? structuredClone(found as T) : null;
  }

  async list<T extends BaseEntity>(
    collection: CollectionName,
    options?: QueryOptions,
  ): Promise<T[]> {
    const map = this.loadCollection(collection);
    let items = Array.from(map.values()) as T[];

    if (options?.filters?.length) {
      items = items.filter((item) => options.filters!.every((f) => matchesFilter(item, f)));
    }
    if (options?.orderBy) {
      const { field, direction } = options.orderBy;
      items.sort((a, b) => compareValues(getFieldValue(a, field), getFieldValue(b, field), direction));
    }
    const offset = options?.offset ?? 0;
    if (offset > 0 || options?.limit !== undefined) {
      const end = options?.limit !== undefined ? offset + options.limit : undefined;
      items = items.slice(offset, end);
    }
    return structuredClone(items);
  }

  async paginate<T extends BaseEntity>(
    collection: CollectionName,
    page: number,
    pageSize: number,
    options?: Omit<QueryOptions, 'limit' | 'offset'>,
  ): Promise<PaginatedResult<T>> {
    const safePage = Math.max(1, page);
    const safeSize = Math.min(200, Math.max(1, pageSize));
    const all = await this.list<T>(collection, options);
    const total = all.length;
    const start = (safePage - 1) * safeSize;
    return {
      items: all.slice(start, start + safeSize),
      total,
      page: safePage,
      pageSize: safeSize,
      totalPages: Math.max(1, Math.ceil(total / safeSize)),
    };
  }

  async findOne<T extends BaseEntity>(
    collection: CollectionName,
    field: string,
    value: unknown,
  ): Promise<T | null> {
    const map = this.loadCollection(collection);
    for (const item of map.values()) {
      if (getFieldValue(item, field) === value) {
        return structuredClone(item as T);
      }
    }
    return null;
  }

  async count(collection: CollectionName, filters?: QueryFilter[]): Promise<number> {
    const map = this.loadCollection(collection);
    if (!filters?.length) return map.size;
    let total = 0;
    for (const item of map.values()) {
      if (filters.every((f) => matchesFilter(item, f))) total += 1;
    }
    return total;
  }

  async upsert<T extends BaseEntity>(collection: CollectionName, doc: T): Promise<T> {
    const map = this.loadCollection(collection);
    const now = new Date().toISOString();
    const copy: T = structuredClone({
      ...doc,
      createdAt: doc.createdAt || now,
      updatedAt: doc.updatedAt || now,
    });
    map.set(copy.id, copy);
    this.saveCollection(collection);
    return structuredClone(copy);
  }

  async update<T extends BaseEntity>(
    collection: CollectionName,
    id: string,
    patch: Partial<T>,
  ): Promise<T | null> {
    const map = this.loadCollection(collection);
    const existing = map.get(id) as T | undefined;
    if (!existing) return null;
    const updated: T = structuredClone({
      ...existing,
      ...patch,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    });
    map.set(id, updated);
    this.saveCollection(collection);
    return structuredClone(updated);
  }

  async delete(collection: CollectionName, id: string): Promise<boolean> {
    const map = this.loadCollection(collection);
    const deleted = map.delete(id);
    if (deleted) this.saveCollection(collection);
    return deleted;
  }

  async batchUpsert<T extends BaseEntity>(collection: CollectionName, docs: T[]): Promise<void> {
    if (!docs.length) return;
    const map = this.loadCollection(collection);
    const now = new Date().toISOString();
    for (const doc of docs) {
      map.set(
        doc.id,
        structuredClone({
          ...doc,
          createdAt: doc.createdAt || now,
          updatedAt: doc.updatedAt || now,
        }),
      );
    }
    this.saveCollection(collection);
  }

  async exportAll(): Promise<Record<string, unknown[]>> {
    const out: Record<string, unknown[]> = {};
    for (const col of ALL_COLLECTIONS) {
      const items = await this.list(col);
      // Never dump password hashes or raw encrypted credential fields in casual exports unless scrubbed
      if (col === 'users') {
        out[col] = items.map((u) => {
          const clone = { ...(u as unknown as Record<string, unknown>) };
          delete clone.passwordHash;
          delete clone.verifyTokenHash;
          delete clone.resetTokenHash;
          return clone;
        });
      } else if (col === 'systemSettings') {
        out[col] = items.map((s) => ({
          id: s.id,
          key: (s as unknown as { key?: string }).key,
          redacted: true,
          updatedAt: s.updatedAt,
        }));
      } else {
        out[col] = items;
      }
    }
    return out;
  }

  async healthCheck() {
    const start = Date.now();
    try {
      if (this.persistToDisk) {
        fs.accessSync(this.dir, fs.constants.R_OK | fs.constants.W_OK);
      }
      return {
        ok: true,
        mode: this.mode,
        latencyMs: Date.now() - start,
        detail: this.persistToDisk ? `Local JSON store (${this.dir})` : 'In-memory test store',
      };
    } catch (err) {
      return {
        ok: false,
        mode: this.mode,
        latencyMs: Date.now() - start,
        detail: err instanceof Error ? err.message : String(err),
      };
    }
  }
}
