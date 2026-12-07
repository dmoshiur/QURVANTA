import type { SystemSettingsEntity } from '@qurvanta/shared';
import { env } from '../../config/env.js';
import { getStore } from '../../db/index.js';
import { decryptSecret, encryptSecret, maskSecret } from '../../utils/crypto.js';
import { logger } from '../../utils/logger.js';
import type { StorageAdapter, StorageProviderName, StoredFileMeta, StreamRangeResult } from './adapter.js';
import { CustomStorageGatewayAdapter, type CustomGatewayConfig } from './customGateway.js';
import { FirebaseStorageAdapter } from './firebaseStorage.js';
import { LocalDiskStorageAdapter } from './localStorage.js';

interface StoredStorageSettings {
  provider?: StorageProviderName;
  fallbackProvider?: 'local' | 'firebase';
  customGatewayBaseUrl?: string;
  customGatewayApiKeyEnc?: string;
  customGatewayAuthHeader?: string;
  customGatewayAuthScheme?: string;
  customGatewayUploadPath?: string;
  customGatewayDownloadPath?: string;
  customGatewayDeletePath?: string;
  customGatewayMetadataPath?: string;
  customGatewayHealthPath?: string;
  customGatewayTimeoutMs?: number;
}

const localAdapter = new LocalDiskStorageAdapter(env.storage.localDir);
const firebaseAdapter = new FirebaseStorageAdapter();

async function getResolvedStorageConfig() {
  const store = getStore();
  const doc = await store.getById<SystemSettingsEntity>('systemSettings', 'storage');
  const saved = (doc?.value || {}) as StoredStorageSettings;

  let apiKey = env.storage.customGateway.apiKey;
  if (saved.customGatewayApiKeyEnc) {
    try {
      apiKey = decryptSecret(saved.customGatewayApiKeyEnc);
    } catch {
      logger.warn('Failed to decrypt custom storage gateway API key.');
    }
  }

  const gw: CustomGatewayConfig = {
    baseUrl: saved.customGatewayBaseUrl ?? env.storage.customGateway.baseUrl,
    apiKey,
    authHeader: saved.customGatewayAuthHeader || env.storage.customGateway.authHeader || 'Authorization',
    authScheme: saved.customGatewayAuthScheme ?? env.storage.customGateway.authScheme ?? 'Bearer',
    uploadPath: saved.customGatewayUploadPath ?? env.storage.customGateway.uploadPath,
    downloadPath: saved.customGatewayDownloadPath ?? env.storage.customGateway.downloadPath,
    deletePath: saved.customGatewayDeletePath ?? env.storage.customGateway.deletePath,
    metadataPath: saved.customGatewayMetadataPath ?? env.storage.customGateway.metadataPath,
    healthPath: saved.customGatewayHealthPath ?? env.storage.customGateway.healthPath,
    timeoutMs: saved.customGatewayTimeoutMs ?? env.storage.customGateway.timeoutMs ?? 15000,
  };

  return {
    provider: saved.provider || env.storage.provider,
    fallbackProvider: saved.fallbackProvider || env.storage.fallbackProvider || 'local',
    customGateway: gw,
  };
}

export async function getSanitizedStorageConfig() {
  const cfg = await getResolvedStorageConfig();
  const gw = new CustomStorageGatewayAdapter(cfg.customGateway);
  return {
    provider: cfg.provider,
    fallbackProvider: cfg.fallbackProvider,
    localDir: env.storage.localDir,
    customGatewayConfigured: gw.isConfigured(),
    customGatewayBaseUrl: cfg.customGateway.baseUrl,
    hasCustomGatewayApiKey: Boolean(cfg.customGateway.apiKey),
    customGatewayApiKeyMasked: maskSecret(cfg.customGateway.apiKey),
    customGatewayAuthHeader: cfg.customGateway.authHeader,
    customGatewayAuthScheme: cfg.customGateway.authScheme,
    customGatewayUploadPath: cfg.customGateway.uploadPath,
    customGatewayDownloadPath: cfg.customGateway.downloadPath,
    customGatewayDeletePath: cfg.customGateway.deletePath,
    customGatewayMetadataPath: cfg.customGateway.metadataPath,
    customGatewayHealthPath: cfg.customGateway.healthPath,
    customGatewayTimeoutMs: cfg.customGateway.timeoutMs,
    firebaseConfigured: firebaseAdapter.isConfigured(),
  };
}

export async function saveStorageConfig(
  input: {
    provider: StorageProviderName;
    fallbackProvider: 'local' | 'firebase';
    customGatewayBaseUrl?: string;
    customGatewayApiKey?: string;
    customGatewayAuthHeader?: string;
    customGatewayAuthScheme?: string;
    customGatewayUploadPath?: string;
    customGatewayDownloadPath?: string;
    customGatewayDeletePath?: string;
    customGatewayMetadataPath?: string;
    customGatewayHealthPath?: string;
    customGatewayTimeoutMs?: number;
  },
  updatedBy: string,
) {
  const store = getStore();
  const existingDoc = await store.getById<SystemSettingsEntity>('systemSettings', 'storage');
  const existing = (existingDoc?.value || {}) as StoredStorageSettings;
  const isMask = (v?: string) => !v || v.includes('•');

  const customGatewayApiKeyEnc =
    input.customGatewayApiKey !== undefined && !isMask(input.customGatewayApiKey)
      ? encryptSecret(input.customGatewayApiKey.trim())
      : existing.customGatewayApiKeyEnc;

  const now = new Date().toISOString();
  const next: StoredStorageSettings = {
    provider: input.provider,
    fallbackProvider: input.fallbackProvider,
    customGatewayBaseUrl: input.customGatewayBaseUrl ?? existing.customGatewayBaseUrl,
    customGatewayApiKeyEnc,
    customGatewayAuthHeader: input.customGatewayAuthHeader ?? existing.customGatewayAuthHeader,
    customGatewayAuthScheme: input.customGatewayAuthScheme ?? existing.customGatewayAuthScheme,
    customGatewayUploadPath: input.customGatewayUploadPath ?? existing.customGatewayUploadPath,
    customGatewayDownloadPath: input.customGatewayDownloadPath ?? existing.customGatewayDownloadPath,
    customGatewayDeletePath: input.customGatewayDeletePath ?? existing.customGatewayDeletePath,
    customGatewayMetadataPath: input.customGatewayMetadataPath ?? existing.customGatewayMetadataPath,
    customGatewayHealthPath: input.customGatewayHealthPath ?? existing.customGatewayHealthPath,
    customGatewayTimeoutMs: input.customGatewayTimeoutMs ?? existing.customGatewayTimeoutMs,
  };

  await store.upsert<SystemSettingsEntity>('systemSettings', {
    id: 'storage',
    key: 'storage',
    value: next as unknown as Record<string, unknown>,
    updatedBy,
    createdAt: existingDoc?.createdAt || now,
    updatedAt: now,
  });

  return getSanitizedStorageConfig();
}

export async function getAdapterByName(name: StorageProviderName): Promise<StorageAdapter> {
  if (name === 'local') return localAdapter;
  if (name === 'firebase') return firebaseAdapter;
  const cfg = await getResolvedStorageConfig();
  return new CustomStorageGatewayAdapter(cfg.customGateway);
}

export const storageService = {
  async upload(input: {
    key: string;
    buffer: Buffer;
    mimeType: string;
    metadata?: Record<string, string>;
  }): Promise<StoredFileMeta> {
    const cfg = await getResolvedStorageConfig();
    const primary = await getAdapterByName(cfg.provider);
    if (primary.isConfigured()) {
      try {
        return await primary.upload(input);
      } catch (err) {
        logger.warn('Primary storage upload failed; falling back', {
          primary: primary.name,
          fallback: cfg.fallbackProvider,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    const fallback = await getAdapterByName(cfg.fallbackProvider);
    if (fallback.isConfigured()) {
      return fallback.upload(input);
    }
    return localAdapter.upload(input);
  },

  async openStream(
    provider: StorageProviderName,
    key: string,
    rangeHeader?: string,
  ): Promise<StreamRangeResult> {
    const adapter = await getAdapterByName(provider);
    return adapter.openStream(key, rangeHeader);
  },

  async download(provider: StorageProviderName, key: string) {
    const adapter = await getAdapterByName(provider);
    return adapter.download(key);
  },

  async delete(provider: StorageProviderName, key: string): Promise<boolean> {
    const adapter = await getAdapterByName(provider);
    return adapter.delete(key);
  },

  async healthSummary() {
    const cfg = await getResolvedStorageConfig();
    const gw = new CustomStorageGatewayAdapter(cfg.customGateway);
    const [local, customGateway, firebase] = await Promise.all([
      localAdapter.healthCheck(),
      gw.healthCheck(),
      firebaseAdapter.healthCheck(),
    ]);
    const active =
      cfg.provider === 'custom_gateway'
        ? customGateway
        : cfg.provider === 'firebase'
          ? firebase
          : local;
    return {
      activeProvider: cfg.provider,
      fallbackProvider: cfg.fallbackProvider,
      effectiveOk: active.ok || local.ok,
      providers: { local, custom_gateway: customGateway, firebase },
    };
  },
};
