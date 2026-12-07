import type { SupportedLanguage } from '@qurvanta/shared';

export type EmailProviderType = 'resend' | 'smtp' | 'console';

export interface ResolvedEmailConfig {
  provider: EmailProviderType;
  fromName: string;
  fromAddress: string;
  verificationRequired: boolean;
  resendApiKey: string;
  smtpHost: string;
  smtpPort: number;
  smtpEncryption: 'tls' | 'starttls' | 'none';
  smtpUsername: string;
  smtpPassword: string;
}

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  template: string;
  dedupKey?: string;
  sentByUserId?: string;
}

export interface EmailSendResult {
  status: 'sent' | 'failed' | 'dry_run' | 'deduplicated';
  provider: EmailProviderType;
  providerMessageId?: string;
  errorMessage?: string;
  logId: string;
}

export interface TemplateContext {
  displayName?: string;
  actionUrl?: string;
  token?: string;
  subject?: string;
  message?: string;
  streakDays?: number;
  lessonTitle?: string;
  language?: SupportedLanguage;
  appUrl?: string;
}
