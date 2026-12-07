import { getFirebaseStorage } from '../../config/firebase.js';
import { sanitizeStorageKey, sha256Hex } from '../../utils/crypto.js';
import type {
  StorageAdapter,
  StorageHealthResult,
  StoredFileMeta,
  StreamRangeResult,
} from './adapter.js';

export class FirebaseStorageAdapter implements StorageAdapter {
  readonly name = 'firebase' as const;

  isConfigured(): boolean {
    return Boolean(getFirebaseStorage());
  }

  private bucket() {
    const st = getFirebaseStorage();
    if (!st) throw new Error('Firebase Cloud Storage bucket is not configured.');
    return st.bucket();
  }

  async upload(input: {
    key: string;
    buffer: Buffer;
    mimeType: string;
    metadata?: Record<string, string>;
  }): Promise<StoredFileMeta> {
    const key = sanitizeStorageKey(input.key);
    const file = this.bucket().file(key);
    const checksumSha256 = sha256Hex(input.buffer);
    await file.save(input.buffer, {
      contentType: input.mimeType,
      metadata: {
        metadata: {
          ...(input.metadata || {}),
          checksumSha256,
        },
      },
    });
    return {
      key,
      provider: this.name,
      sizeBytes: input.buffer.length,
      mimeType: input.mimeType,
      checksumSha256,
      lastModified: new Date().toISOString(),
    };
  }

  async download(rawKey: string): Promise<{ buffer: Buffer; mimeType: string; sizeBytes: number }> {
    const file = this.bucket().file(sanitizeStorageKey(rawKey));
    const [meta] = await file.getMetadata();
    const [buffer] = await file.download();
    return {
      buffer,
      mimeType: meta.contentType || 'application/octet-stream',
      sizeBytes: buffer.length,
    };
  }

  async openStream(rawKey: string, rangeHeader?: string): Promise<StreamRangeResult> {
    const file = this.bucket().file(sanitizeStorageKey(rawKey));
    const [meta] = await file.getMetadata();
    const totalSize = Number(meta.size || 0);
    const mimeType = meta.contentType || 'application/octet-stream';

    if (rangeHeader && rangeHeader.startsWith('bytes=') && totalSize > 0) {
      const [rawStart, rawEnd] = rangeHeader.replace('bytes=', '').split('-');
      const start = rawStart ? Number.parseInt(rawStart, 10) : 0;
      const end = rawEnd ? Math.min(Number.parseInt(rawEnd, 10), totalSize - 1) : totalSize - 1;
      if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && start <= end) {
        return {
          stream: file.createReadStream({ start, end }),
          totalSize,
          start,
          end,
          mimeType,
          isPartial: true,
        };
      }
    }

    return {
      stream: file.createReadStream(),
      totalSize,
      start: 0,
      end: Math.max(0, totalSize - 1),
      mimeType,
      isPartial: false,
    };
  }

  async getMetadata(rawKey: string): Promise<StoredFileMeta | null> {
    const key = sanitizeStorageKey(rawKey);
    const file = this.bucket().file(key);
    const [exists] = await file.exists();
    if (!exists) return null;
    const [meta] = await file.getMetadata();
    return {
      key,
      provider: this.name,
      sizeBytes: Number(meta.size || 0),
      mimeType: meta.contentType || 'application/octet-stream',
      lastModified: meta.updated,
    };
  }

  async delete(rawKey: string): Promise<boolean> {
    const file = this.bucket().file(sanitizeStorageKey(rawKey));
    const [exists] = await file.exists();
    if (!exists) return false;
    await file.delete();
    return true;
  }

  async healthCheck(): Promise<StorageHealthResult> {
    const start = Date.now();
    if (!this.isConfigured()) {
      return {
        ok: false,
        provider: this.name,
        configured: false,
        latencyMs: 0,
        detail: 'Firebase Storage bucket not configured.',
      };
    }
    try {
      const [exists] = await this.bucket().exists();
      return {
        ok: exists,
        provider: this.name,
        configured: true,
        latencyMs: Date.now() - start,
        detail: exists ? 'Firebase Storage bucket reachable' : 'Configured bucket not found',
      };
    } catch (err) {
      return {
        ok: false,
        provider: this.name,
        configured: true,
        latencyMs: Date.now() - start,
        detail: err instanceof Error ? err.message : String(err),
      };
    }
  }
}
