import crypto from 'node:crypto';
import type { EmailLogEntity, SystemSettingsEntity } from '@qurvanta/shared';
import { env } from '../../config/env.js';
import { getStore } from '../../db/index.js';
import { decryptSecret, encryptSecret, maskSecret } from '../../utils/crypto.js';
import { logger } from '../../utils/logger.js';
import { sendWithResend } from './resendProvider.js';
import { sendWithSmtp } from './smtpProvider.js';
import { renderEmailTemplate } from './templates.js';
import type {
  EmailMessage,
  EmailProviderType,
  EmailSendResult,
  ResolvedEmailConfig,
  TemplateContext,
} from './types.js';

interface StoredEmailSettings {
  provider?: EmailProviderType;
  fromName?: string;
  fromAddress?: string;
  verificationRequired?: boolean;
  resendApiKeyEnc?: string;
  smtpHost?: string;
  smtpPort?: number;
  smtpEncryption?: 'tls' | 'starttls' | 'none';
  smtpUsername?: string;
  smtpPasswordEnc?: string;
}

export async function getResolvedEmailConfig(): Promise<ResolvedEmailConfig> {
  const store = getStore();
  const doc = await store.getById<SystemSettingsEntity>('systemSettings', 'email');
  const saved = (doc?.value || {}) as StoredEmailSettings;

  const decryptSafe = (v?: string): string => {
    if (!v) return '';
    try {
      return decryptSecret(v);
    } catch {
      logger.warn('Could not decrypt stored email credential; check SETTINGS_ENCRYPTION_KEY.');
      return '';
    }
  };

  return {
    provider: saved.provider || env.email.provider,
    fromName: saved.fromName || env.email.fromName,
    fromAddress: saved.fromAddress || env.email.fromAddress,
    verificationRequired:
      saved.verificationRequired !== undefined
        ? saved.verificationRequired
        : env.email.verificationRequired,
    resendApiKey: decryptSafe(saved.resendApiKeyEnc) || env.email.resendApiKey,
    smtpHost: saved.smtpHost ?? env.email.smtpHost,
    smtpPort: saved.smtpPort ?? env.email.smtpPort,
    smtpEncryption: saved.smtpEncryption || env.email.smtpEncryption,
    smtpUsername: saved.smtpUsername ?? env.email.smtpUsername,
    smtpPassword: decryptSafe(saved.smtpPasswordEnc) || env.email.smtpPassword,
  };
}

/**
 * Returns admin-safe masked email settings (NEVER exposes raw API keys or SMTP passwords).
 */
export async function getSanitizedEmailConfig() {
  const cfg = await getResolvedEmailConfig();
  return {
    provider: cfg.provider,
    fromName: cfg.fromName,
    fromAddress: cfg.fromAddress,
    verificationRequired: cfg.verificationRequired,
    hasResendApiKey: Boolean(cfg.resendApiKey),
    resendApiKeyMasked: maskSecret(cfg.resendApiKey),
    smtpHost: cfg.smtpHost,
    smtpPort: cfg.smtpPort,
    smtpEncryption: cfg.smtpEncryption,
    smtpUsername: cfg.smtpUsername,
    hasSmtpPassword: Boolean(cfg.smtpPassword),
    smtpPasswordMasked: maskSecret(cfg.smtpPassword),
  };
}

/**
 * Validates and encrypts sensitive credentials with AES-256-GCM before persisting.
 */
export async function saveEmailConfig(
  input: {
    provider: EmailProviderType;
    fromName: string;
    fromAddress: string;
    verificationRequired: boolean;
    resendApiKey?: string;
    smtpHost?: string;
    smtpPort?: number;
    smtpEncryption?: 'tls' | 'starttls' | 'none';
    smtpUsername?: string;
    smtpPassword?: string;
  },
  updatedBy: string,
) {
  const store = getStore();
  const existingDoc = await store.getById<SystemSettingsEntity>('systemSettings', 'email');
  const existing = (existingDoc?.value || {}) as StoredEmailSettings;

  const isUnchangedMask = (v?: string) => !v || v.includes('•');

  const resendApiKeyEnc =
    input.resendApiKey !== undefined && !isUnchangedMask(input.resendApiKey)
      ? encryptSecret(input.resendApiKey.trim())
      : existing.resendApiKeyEnc;

  const smtpPasswordEnc =
    input.smtpPassword !== undefined && !isUnchangedMask(input.smtpPassword)
      ? encryptSecret(input.smtpPassword)
      : existing.smtpPasswordEnc;

  if (input.provider === 'resend' && !resendApiKeyEnc && !env.email.resendApiKey) {
    throw new Error('A Resend API key is required when Resend is selected as the active provider.');
  }
  if (input.provider === 'smtp' && !(input.smtpHost || existing.smtpHost || env.email.smtpHost)) {
    throw new Error('An SMTP host is required when Custom SMTP is selected as the active provider.');
  }

  const now = new Date().toISOString();
  const nextValue: StoredEmailSettings = {
    provider: input.provider,
    fromName: input.fromName.trim(),
    fromAddress: input.fromAddress.trim().toLowerCase(),
    verificationRequired: Boolean(input.verificationRequired),
    resendApiKeyEnc,
    smtpHost: input.smtpHost !== undefined ? input.smtpHost.trim() : existing.smtpHost,
    smtpPort: input.smtpPort ?? existing.smtpPort ?? 587,
    smtpEncryption: input.smtpEncryption || existing.smtpEncryption || 'starttls',
    smtpUsername: input.smtpUsername !== undefined ? input.smtpUsername.trim() : existing.smtpUsername,
    smtpPasswordEnc,
  };

  await store.upsert<SystemSettingsEntity>('systemSettings', {
    id: 'email',
    key: 'email',
    value: nextValue as unknown as Record<string, unknown>,
    updatedBy,
    createdAt: existingDoc?.createdAt || now,
    updatedAt: now,
  });

  return getSanitizedEmailConfig();
}

export async function sendEmail(msg: EmailMessage): Promise<EmailSendResult> {
  const store = getStore();
  const cfg = await getResolvedEmailConfig();
  const now = new Date().toISOString();
  const logId = `eml-${crypto.randomUUID()}`;

  // Prevent duplicate delivery when dedupKey matches an already-sent / dry_run message
  if (msg.dedupKey) {
    const prior = await store.findOne<EmailLogEntity>('emailLogs', 'dedupKey', msg.dedupKey);
    if (prior && (prior.status === 'sent' || prior.status === 'dry_run')) {
      return {
        status: 'deduplicated',
        provider: prior.provider,
        providerMessageId: prior.providerMessageId,
        logId: prior.id,
      };
    }
  }

  if (cfg.provider === 'console') {
    logger.info('Email captured in dry-run console provider (configure Resend or SMTP in Admin > Email)', {
      to: msg.to,
      template: msg.template,
      subject: msg.subject,
    });
    await store.upsert<EmailLogEntity>('emailLogs', {
      id: logId,
      dedupKey: msg.dedupKey,
      provider: 'console',
      template: msg.template,
      to: msg.to,
      subject: msg.subject,
      status: 'dry_run',
      providerMessageId: `dry-${Date.now()}`,
      sentByUserId: msg.sentByUserId,
      createdAt: now,
      updatedAt: now,
    });
    return { status: 'dry_run', provider: 'console', logId };
  }

  try {
    const sent =
      cfg.provider === 'resend'
        ? await sendWithResend(cfg, msg)
        : await sendWithSmtp(cfg, msg);

    await store.upsert<EmailLogEntity>('emailLogs', {
      id: logId,
      dedupKey: msg.dedupKey,
      provider: cfg.provider,
      template: msg.template,
      to: msg.to,
      subject: msg.subject,
      status: 'sent',
      providerMessageId: sent.messageId,
      sentByUserId: msg.sentByUserId,
      createdAt: now,
      updatedAt: now,
    });
    return {
      status: 'sent',
      provider: cfg.provider,
      providerMessageId: sent.messageId,
      logId,
    };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    logger.error('Email delivery failed', {
      provider: cfg.provider,
      to: msg.to,
      template: msg.template,
      error: errorMessage,
    });
    await store.upsert<EmailLogEntity>('emailLogs', {
      id: logId,
      dedupKey: msg.dedupKey,
      provider: cfg.provider,
      template: msg.template,
      to: msg.to,
      subject: msg.subject,
      status: 'failed',
      errorMessage,
      sentByUserId: msg.sentByUserId,
      createdAt: now,
      updatedAt: now,
    });
    return {
      status: 'failed',
      provider: cfg.provider,
      errorMessage,
      logId,
    };
  }
}

export async function sendTemplatedEmail(
  to: string,
  template: string,
  ctx: TemplateContext,
  options?: { dedupKey?: string; sentByUserId?: string },
): Promise<EmailSendResult> {
  const rendered = renderEmailTemplate(template, {
    ...ctx,
    appUrl: ctx.appUrl || env.appUrl,
  });
  return sendEmail({
    to,
    template,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    dedupKey: options?.dedupKey,
    sentByUserId: options?.sentByUserId,
  });
}
