import type { Firestore, Query, WhereFilterOp } from 'firebase-admin/firestore';
import type { BaseEntity, CollectionName, PaginatedResult } from '@qurvanta/shared';
import {
  compareValues,
  getFieldValue,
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

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out as T;
}

/**
 * Production Firebase Firestore repository via Firebase Admin SDK.
 */
export class FirestoreStore implements DataStore {
  readonly mode = 'firestore' as const;
  private db: Firestore;

  constructor(db: Firestore) {
    this.db = db;
  }

  async getById<T extends BaseEntity>(collection: CollectionName, id: string): Promise<T | null> {
    const snap = await this.db.collection(collection).doc(id).get();
    if (!snap.exists) return null;
    return { ...(snap.data() as T), id: snap.id };
  }

  async list<T extends BaseEntity>(
    collection: CollectionName,
    options?: QueryOptions,
  ): Promise<T[]> {
    let ref: Query = this.db.collection(collection);
    const hasFilters = Boolean(options?.filters?.length);

    if (options?.filters?.length) {
      for (const f of options.filters) {
        if (f.op === 'in' && (!Array.isArray(f.value) || f.value.length === 0)) {
          return [];
        }
        ref = ref.where(f.field, f.op as WhereFilterOp, f.value);
      }
    }

    // Apply Firestore orderBy directly only when no extra filter requires an undeployed composite index
    const sortInMemory = hasFilters && Boolean(options?.orderBy);
    if (options?.orderBy && !sortInMemory) {
      ref = ref.orderBy(options.orderBy.field, options.orderBy.direction);
      if (options.offset) ref = ref.offset(options.offset);
      if (options.limit !== undefined) ref = ref.limit(options.limit);
    }

    const snap = await ref.get();
    let items = snap.docs.map((d) => ({ ...(d.data() as T), id: d.id }));

    if (sortInMemory && options?.orderBy) {
      const { field, direction } = options.orderBy;
      items.sort((a, b) => compareValues(getFieldValue(a, field), getFieldValue(b, field), direction));
      const offset = options.offset ?? 0;
      if (offset > 0 || options.limit !== undefined) {
        const end = options.limit !== undefined ? offset + options.limit : undefined;
        items = items.slice(offset, end);
      }
    }

    return items;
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
    const start = (safePage - 1) * safeSize;
    return {
      items: all.slice(start, start + safeSize),
      total: all.length,
      page: safePage,
      pageSize: safeSize,
      totalPages: Math.max(1, Math.ceil(all.length / safeSize)),
    };
  }

  async findOne<T extends BaseEntity>(
    collection: CollectionName,
    field: string,
    value: unknown,
  ): Promise<T | null> {
    const snap = await this.db.collection(collection).where(field, '==', value).limit(1).get();
    const doc = snap.docs[0];
    if (!doc) return null;
    return { ...(doc.data() as T), id: doc.id };
  }

  async count(collection: CollectionName, filters?: QueryFilter[]): Promise<number> {
    let ref: Query = this.db.collection(collection);
    if (filters?.length) {
      for (const f of filters) {
        if (f.op === 'in' && (!Array.isArray(f.value) || f.value.length === 0)) return 0;
        ref = ref.where(f.field, f.op as WhereFilterOp, f.value);
      }
    }
    const agg = await ref.count().get();
    return agg.data().count;
  }

  async upsert<T extends BaseEntity>(collection: CollectionName, doc: T): Promise<T> {
    const now = new Date().toISOString();
    const payload = stripUndefined({
      ...(doc as unknown as Record<string, unknown>),
      createdAt: doc.createdAt || now,
      updatedAt: doc.updatedAt || now,
    }) as unknown as T;
    await this.db.collection(collection).doc(doc.id).set(payload, { merge: true });
    return payload;
  }

  async update<T extends BaseEntity>(
    collection: CollectionName,
    id: string,
    patch: Partial<T>,
  ): Promise<T | null> {
    const ref = this.db.collection(collection).doc(id);
    const existing = await ref.get();
    if (!existing.exists) return null;
    const cleanPatch: Record<string, unknown> = stripUndefined({
      ...(patch as unknown as Record<string, unknown>),
      updatedAt: new Date().toISOString(),
    });
    delete cleanPatch.id;
    delete cleanPatch.createdAt;
    await ref.set(cleanPatch, { merge: true });
    const updated = await ref.get();
    return { ...(updated.data() as T), id: updated.id };
  }

  async delete(collection: CollectionName, id: string): Promise<boolean> {
    const ref = this.db.collection(collection).doc(id);
    const snap = await ref.get();
    if (!snap.exists) return false;
    await ref.delete();
    return true;
  }

  async batchUpsert<T extends BaseEntity>(collection: CollectionName, docs: T[]): Promise<void> {
    if (!docs.length) return;
    const now = new Date().toISOString();
    // Firestore batch limit is 500 writes
    for (let i = 0; i < docs.length; i += 400) {
      const chunk = docs.slice(i, i + 400);
      const batch = this.db.batch();
      for (const doc of chunk) {
        const ref = this.db.collection(collection).doc(doc.id);
        batch.set(
          ref,
          stripUndefined({
            ...(doc as unknown as Record<string, unknown>),
            createdAt: doc.createdAt || now,
            updatedAt: doc.updatedAt || now,
          }),
          { merge: true },
        );
      }
      await batch.commit();
    }
  }

  async exportAll(): Promise<Record<string, unknown[]>> {
    const out: Record<string, unknown[]> = {};
    for (const col of ALL_COLLECTIONS) {
      if (col === 'systemSettings') {
        out[col] = [{ redacted: true, note: 'Encrypted credentials omitted from JSON backup' }];
        continue;
      }
      const items = await this.list(col);
      if (col === 'users') {
        out[col] = items.map((u) => {
          const clone = { ...(u as unknown as Record<string, unknown>) };
          delete clone.passwordHash;
          delete clone.verifyTokenHash;
          delete clone.resetTokenHash;
          return clone;
        });
      } else {
        out[col] = items;
      }
    }
    return out;
  }

  async healthCheck() {
    const start = Date.now();
    try {
      await this.db.collection('languages').limit(1).get();
      return {
        ok: true,
        mode: this.mode,
        latencyMs: Date.now() - start,
        detail: 'Firebase Firestore Admin connected',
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
