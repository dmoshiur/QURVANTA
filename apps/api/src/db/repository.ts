import type { BaseEntity, CollectionName, PaginatedResult } from '@qurvanta/shared';

export interface QueryFilter {
  field: string;
  op: '==' | '!=' | '<' | '<=' | '>' | '>=' | 'in' | 'array-contains';
  value: unknown;
}

export interface QueryOptions {
  filters?: QueryFilter[];
  orderBy?: { field: string; direction: 'asc' | 'desc' };
  limit?: number;
  offset?: number;
}

export interface DataStore {
  readonly mode: 'firestore' | 'local';
  getById<T extends BaseEntity>(collection: CollectionName, id: string): Promise<T | null>;
  list<T extends BaseEntity>(collection: CollectionName, options?: QueryOptions): Promise<T[]>;
  paginate<T extends BaseEntity>(
    collection: CollectionName,
    page: number,
    pageSize: number,
    options?: Omit<QueryOptions, 'limit' | 'offset'>,
  ): Promise<PaginatedResult<T>>;
  findOne<T extends BaseEntity>(
    collection: CollectionName,
    field: string,
    value: unknown,
  ): Promise<T | null>;
  count(collection: CollectionName, filters?: QueryFilter[]): Promise<number>;
  upsert<T extends BaseEntity>(collection: CollectionName, doc: T): Promise<T>;
  update<T extends BaseEntity>(
    collection: CollectionName,
    id: string,
    patch: Partial<T>,
  ): Promise<T | null>;
  delete(collection: CollectionName, id: string): Promise<boolean>;
  batchUpsert<T extends BaseEntity>(collection: CollectionName, docs: T[]): Promise<void>;
  exportAll(): Promise<Record<string, unknown[]>>;
  healthCheck(): Promise<{ ok: boolean; mode: 'firestore' | 'local'; latencyMs: number; detail?: string }>;
}

export function getFieldValue(obj: unknown, fieldPath: string): unknown {
  const parts = fieldPath.split('.');
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

export function matchesFilter(item: unknown, filter: QueryFilter): boolean {
  const actual = getFieldValue(item, filter.field);
  switch (filter.op) {
    case '==':
      return actual === filter.value;
    case '!=':
      return actual !== filter.value;
    case '<':
      return actual != null && filter.value != null && (actual as number | string) < (filter.value as number | string);
    case '<=':
      return actual != null && filter.value != null && (actual as number | string) <= (filter.value as number | string);
    case '>':
      return actual != null && filter.value != null && (actual as number | string) > (filter.value as number | string);
    case '>=':
      return actual != null && filter.value != null && (actual as number | string) >= (filter.value as number | string);
    case 'in':
      return Array.isArray(filter.value) && filter.value.includes(actual);
    case 'array-contains':
      return Array.isArray(actual) && actual.includes(filter.value);
    default:
      return false;
  }
}

export function compareValues(a: unknown, b: unknown, direction: 'asc' | 'desc'): number {
  const mult = direction === 'asc' ? 1 : -1;
  if (a === b) return 0;
  if (a == null) return 1 * mult;
  if (b == null) return -1 * mult;
  if (typeof a === 'number' && typeof b === 'number') return (a - b) * mult;
  return String(a).localeCompare(String(b)) * mult;
}
