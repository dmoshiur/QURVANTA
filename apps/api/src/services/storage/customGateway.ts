import { Readable } from 'node:stream';
import { sanitizeStorageKey, sha256Hex } from '../../utils/crypto.js';
import type {
  StorageAdapter,
  StorageHealthResult,
  StoredFileMeta,
  StreamRangeResult,
} from './adapter.js';

export interface CustomGatewayConfig {
  baseUrl: string;
  apiKey: string;
  authHeader: string;
  authScheme: string;
  uploadPath: string;
  downloadPath: string;
  deletePath: string;
  metadataPath: string;
  healthPath: string;
  timeoutMs: number;
}

/**
 * Configurable Custom Storage Gateway HTTP adapter.
 * Strictly requires explicit endpoint paths and credentials supplied via `.env`
 * or Admin > Storage Management — NEVER invents undocumented gateway endpoints.
 */
export class CustomStorageGatewayAdapter implements StorageAdapter {
  readonly name = 'custom_gateway' as const;
  private cfg: CustomGatewayConfig;

  constructor(cfg: CustomGatewayConfig) {
    this.cfg = cfg;
  }

  isConfigured(): boolean {
    return Boolean(this.cfg.baseUrl && this.cfg.uploadPath && this.cfg.downloadPath);
  }

  private buildUrl(template: string, key?: string): string {
    if (!this.cfg.baseUrl || !template) {
      throw new Error(
        'Custom Storage Gateway endpoint is not documented/configured. Set CUSTOM_STORAGE_* env vars or update Admin > Storage.',
      );
    }
    const base = this.cfg.baseUrl.replace(/\/+$/, '');
    const cleanKey = key ? encodeURIComponent(sanitizeStorageKey(key)) : '';
    const resolvedPath = template.replace('{key}', cleanKey);
    return `${base}${resolvedPath.startsWith('/') ? '' : '/'}${resolvedPath}`;
  }

  private authHeaders(extra?: Record<string, string>): Record<string, string> {
    const headers: Record<string, string> = { ...(extra || {}) };
    if (this.cfg.apiKey && this.cfg.authHeader) {
      headers[this.cfg.authHeader] = this.cfg.authScheme
        ? `${this.cfg.authScheme} ${this.cfg.apiKey}`
        : this.cfg.apiKey;
    }
    return headers;
  }

  private async timedFetch(url: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.cfg.timeoutMs || 15000);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  async upload(input: {
    key: string;
    buffer: Buffer;
    mimeType: string;
    metadata?: Record<string, string>;
  }): Promise<StoredFileMeta> {
    const key = sanitizeStorageKey(input.key);
    const url = this.buildUrl(this.cfg.uploadPath, key);
    const form = new FormData();
    form.append('key', key);
    form.append('file', new Blob([new Uint8Array(input.buffer)], { type: input.mimeType }), key.split('/').pop() || 'file');
    if (input.metadata) {
      form.append('metadata', JSON.stringify(input.metadata));
    }

    const res = await this.timedFetch(url, {
      method: 'POST',
      headers: this.authHeaders(),
      body: form,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Custom gateway upload failed (HTTP ${res.status}): ${txt.slice(0, 200)}`);
    }
    const checksumSha256 = sha256Hex(input.buffer);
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
    const key = sanitizeStorageKey(rawKey);
    const url = this.buildUrl(this.cfg.downloadPath, key);
    const res = await this.timedFetch(url, {
      method: 'GET',
      headers: this.authHeaders(),
    });
    if (!res.ok) {
      throw new Error(`Custom gateway download failed (HTTP ${res.status})`);
    }
    const arr = await res.arrayBuffer();
    const buffer = Buffer.from(arr);
    return {
      buffer,
      mimeType: res.headers.get('content-type') || 'application/octet-stream',
      sizeBytes: buffer.length,
    };
  }

  async openStream(rawKey: string, rangeHeader?: string): Promise<StreamRangeResult> {
    const key = sanitizeStorageKey(rawKey);
    const url = this.buildUrl(this.cfg.downloadPath, key);
    const headers = this.authHeaders(rangeHeader ? { Range: rangeHeader } : undefined);
    const res = await this.timedFetch(url, { method: 'GET', headers });
    if (!res.ok && res.status !== 206) {
      throw new Error(`Custom gateway stream failed (HTTP ${res.status})`);
    }
    const mimeType = res.headers.get('content-type') || 'application/octet-stream';
    const contentLength = Number.parseInt(res.headers.get('content-length') || '0', 10);
    const contentRange = res.headers.get('content-range') || '';
    const isPartial = res.status === 206 && Boolean(contentRange);
    let start = 0;
    let end = Math.max(0, contentLength - 1);
    let totalSize = contentLength;
    if (isPartial) {
      const m = /bytes (\d+)-(\d+)\/(\d+|\*)/.exec(contentRange);
      if (m) {
        start = Number.parseInt(m[1]!, 10);
        end = Number.parseInt(m[2]!, 10);
        totalSize = m[3] === '*' ? end + 1 : Number.parseInt(m[3]!, 10);
      }
    }
    const body = res.body;
    const stream = body
      ? Readable.fromWeb(body as Parameters<typeof Readable.fromWeb>[0])
      : Readable.from(Buffer.from(await res.arrayBuffer()));
    return { stream, totalSize, start, end, mimeType, isPartial };
  }

  async getMetadata(rawKey: string): Promise<StoredFileMeta | null> {
    if (!this.cfg.metadataPath) return null;
    const key = sanitizeStorageKey(rawKey);
    const url = this.buildUrl(this.cfg.metadataPath, key);
    const res = await this.timedFetch(url, { method: 'GET', headers: this.authHeaders() });
    if (res.status === 404) return null;
    if (!res.ok) return null;
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return {
      key,
      provider: this.name,
      sizeBytes: Number(data.sizeBytes || data.size || 0),
      mimeType: String(data.mimeType || data.contentType || 'application/octet-stream'),
      checksumSha256: data.checksumSha256 ? String(data.checksumSha256) : undefined,
      lastModified: data.lastModified ? String(data.lastModified) : undefined,
    };
  }

  async delete(rawKey: string): Promise<boolean> {
    if (!this.cfg.deletePath) {
      throw new Error('Custom gateway delete endpoint path is not configured.');
    }
    const key = sanitizeStorageKey(rawKey);
    const url = this.buildUrl(this.cfg.deletePath, key);
    const res = await this.timedFetch(url, { method: 'DELETE', headers: this.authHeaders() });
    return res.ok || res.status === 404;
  }

  async healthCheck(): Promise<StorageHealthResult> {
    const start = Date.now();
    if (!this.isConfigured()) {
      return {
        ok: false,
        provider: this.name,
        configured: false,
        latencyMs: 0,
        detail:
          'Custom Storage Gateway not configured. Supply base URL, API credentials, and documented endpoints in .env or Admin > Storage.',
      };
    }
    if (!this.cfg.healthPath) {
      return {
        ok: true,
        provider: this.name,
        configured: true,
        latencyMs: 0,
        detail: 'Configured (no health check path provided).',
      };
    }
    try {
      const res = await this.timedFetch(this.buildUrl(this.cfg.healthPath), {
        method: 'GET',
        headers: this.authHeaders(),
      });
      return {
        ok: res.ok,
        provider: this.name,
        configured: true,
        latencyMs: Date.now() - start,
        detail: res.ok ? `Gateway responded HTTP ${res.status}` : `Gateway error HTTP ${res.status}`,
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
