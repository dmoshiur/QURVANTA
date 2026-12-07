import type { Readable } from 'node:stream';

export type StorageProviderName = 'local' | 'custom_gateway' | 'firebase';

export interface StoredFileMeta {
  key: string;
  provider: StorageProviderName;
  sizeBytes: number;
  mimeType: string;
  checksumSha256?: string;
  etag?: string;
  lastModified?: string;
}

export interface StreamRangeResult {
  stream: Readable;
  totalSize: number;
  start: number;
  end: number;
  mimeType: string;
  isPartial: boolean;
}

export interface StorageHealthResult {
  ok: boolean;
  provider: StorageProviderName;
  configured: boolean;
  latencyMs: number;
  detail: string;
}

export interface StorageAdapter {
  readonly name: StorageProviderName;
  isConfigured(): boolean;
  upload(input: {
    key: string;
    buffer: Buffer;
    mimeType: string;
    metadata?: Record<string, string>;
  }): Promise<StoredFileMeta>;
  download(key: string): Promise<{ buffer: Buffer; mimeType: string; sizeBytes: number }>;
  openStream(key: string, rangeHeader?: string): Promise<StreamRangeResult>;
  getMetadata(key: string): Promise<StoredFileMeta | null>;
  delete(key: string): Promise<boolean>;
  healthCheck(): Promise<StorageHealthResult>;
}
