import fs from 'node:fs';
import path from 'node:path';
import { sanitizeStorageKey, sha256Hex } from '../../utils/crypto.js';
import type {
  StorageAdapter,
  StorageHealthResult,
  StoredFileMeta,
  StreamRangeResult,
} from './adapter.js';

interface SidecarMeta {
  mimeType: string;
  sizeBytes: number;
  checksumSha256: string;
  createdAt: string;
  metadata?: Record<string, string>;
}

/**
 * Local disk storage adapter with strict path-traversal protection and
 * HTTP 206 Partial Content byte-range streaming for audio files.
 */
export class LocalDiskStorageAdapter implements StorageAdapter {
  readonly name = 'local' as const;
  private rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
    fs.mkdirSync(this.rootDir, { recursive: true });
  }

  isConfigured(): boolean {
    return true;
  }

  private resolveSafe(rawKey: string): { key: string; filePath: string; metaPath: string } {
    const key = sanitizeStorageKey(rawKey);
    if (!key) throw new Error('Invalid storage key');
    const filePath = path.resolve(this.rootDir, key);
    if (!filePath.startsWith(this.rootDir + path.sep) && filePath !== this.rootDir) {
      throw new Error('Storage path traversal blocked');
    }
    return { key, filePath, metaPath: `${filePath}.meta.json` };
  }

  private readSidecar(metaPath: string): SidecarMeta | null {
    if (!fs.existsSync(metaPath)) return null;
    try {
      return JSON.parse(fs.readFileSync(metaPath, 'utf8')) as SidecarMeta;
    } catch {
      return null;
    }
  }

  async upload(input: {
    key: string;
    buffer: Buffer;
    mimeType: string;
    metadata?: Record<string, string>;
  }): Promise<StoredFileMeta> {
    const { key, filePath, metaPath } = this.resolveSafe(input.key);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const checksumSha256 = sha256Hex(input.buffer);
    fs.writeFileSync(filePath, input.buffer);
    const now = new Date().toISOString();
    const sidecar: SidecarMeta = {
      mimeType: input.mimeType || 'application/octet-stream',
      sizeBytes: input.buffer.length,
      checksumSha256,
      createdAt: now,
      metadata: input.metadata,
    };
    fs.writeFileSync(metaPath, JSON.stringify(sidecar));
    return {
      key,
      provider: this.name,
      sizeBytes: sidecar.sizeBytes,
      mimeType: sidecar.mimeType,
      checksumSha256,
      etag: `"${checksumSha256.slice(0, 16)}"`,
      lastModified: now,
    };
  }

  async download(rawKey: string): Promise<{ buffer: Buffer; mimeType: string; sizeBytes: number }> {
    const { filePath, metaPath } = this.resolveSafe(rawKey);
    if (!fs.existsSync(filePath)) {
      throw new Error(`File not found in local storage: ${rawKey}`);
    }
    const buffer = fs.readFileSync(filePath);
    const sidecar = this.readSidecar(metaPath);
    return {
      buffer,
      mimeType: sidecar?.mimeType || 'application/octet-stream',
      sizeBytes: buffer.length,
    };
  }

  async openStream(rawKey: string, rangeHeader?: string): Promise<StreamRangeResult> {
    const { filePath, metaPath } = this.resolveSafe(rawKey);
    if (!fs.existsSync(filePath)) {
      throw new Error(`File not found in local storage: ${rawKey}`);
    }
    const stat = fs.statSync(filePath);
    const totalSize = stat.size;
    const sidecar = this.readSidecar(metaPath);
    const mimeType = sidecar?.mimeType || 'application/octet-stream';

    if (rangeHeader && rangeHeader.startsWith('bytes=') && totalSize > 0) {
      const [rawStart, rawEnd] = rangeHeader.replace('bytes=', '').split('-');
      const start = rawStart ? Number.parseInt(rawStart, 10) : 0;
      const end = rawEnd ? Math.min(Number.parseInt(rawEnd, 10), totalSize - 1) : totalSize - 1;
      if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && start <= end && start < totalSize) {
        return {
          stream: fs.createReadStream(filePath, { start, end }),
          totalSize,
          start,
          end,
          mimeType,
          isPartial: true,
        };
      }
    }

    return {
      stream: fs.createReadStream(filePath),
      totalSize,
      start: 0,
      end: Math.max(0, totalSize - 1),
      mimeType,
      isPartial: false,
    };
  }

  async getMetadata(rawKey: string): Promise<StoredFileMeta | null> {
    const { key, filePath, metaPath } = this.resolveSafe(rawKey);
    if (!fs.existsSync(filePath)) return null;
    const stat = fs.statSync(filePath);
    const sidecar = this.readSidecar(metaPath);
    return {
      key,
      provider: this.name,
      sizeBytes: stat.size,
      mimeType: sidecar?.mimeType || 'application/octet-stream',
      checksumSha256: sidecar?.checksumSha256,
      lastModified: stat.mtime.toISOString(),
    };
  }

  async delete(rawKey: string): Promise<boolean> {
    const { filePath, metaPath } = this.resolveSafe(rawKey);
    let removed = false;
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      removed = true;
    }
    if (fs.existsSync(metaPath)) {
      fs.unlinkSync(metaPath);
    }
    return removed;
  }

  async healthCheck(): Promise<StorageHealthResult> {
    const start = Date.now();
    try {
      fs.mkdirSync(this.rootDir, { recursive: true });
      fs.accessSync(this.rootDir, fs.constants.R_OK | fs.constants.W_OK);
      return {
        ok: true,
        provider: this.name,
        configured: true,
        latencyMs: Date.now() - start,
        detail: `Local disk directory writable (${this.rootDir})`,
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
