import nodemailer from 'nodemailer';
import type { EmailMessage, ResolvedEmailConfig } from './types.js';

/**
 * Secondary configurable email provider using Nodemailer SMTP.
 * Supports TLS (port 465), STARTTLS (port 587), or plain internal relay ('none').
 */
export async function sendWithSmtp(
  config: ResolvedEmailConfig,
  msg: EmailMessage,
): Promise<{ messageId: string }> {
  if (!config.smtpHost || !config.smtpPort) {
    throw new Error('SMTP host and port must be configured.');
  }

  const transporter = nodemailer.createTransport({
    host: config.smtpHost,
    port: config.smtpPort,
    secure: config.smtpEncryption === 'tls',
    requireTLS: config.smtpEncryption === 'starttls',
    ignoreTLS: config.smtpEncryption === 'none',
    auth:
      config.smtpUsername || config.smtpPassword
        ? { user: config.smtpUsername, pass: config.smtpPassword }
        : undefined,
    connectionTimeout: 12000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });

  const info = await transporter.sendMail({
    from: `"${config.fromName.replace(/"/g, '')}" <${config.fromAddress}>`,
    to: msg.to,
    subject: msg.subject,
    html: msg.html,
    text: msg.text,
  });

  return { messageId: info.messageId || `smtp-${Date.now()}` };
}

export async function verifySmtpConnection(config: ResolvedEmailConfig): Promise<{ ok: boolean; error?: string }> {
  if (!config.smtpHost || !config.smtpPort) {
    return { ok: false, error: 'SMTP host and port are required.' };
  }
  try {
    const transporter = nodemailer.createTransport({
      host: config.smtpHost,
      port: config.smtpPort,
      secure: config.smtpEncryption === 'tls',
      requireTLS: config.smtpEncryption === 'starttls',
      ignoreTLS: config.smtpEncryption === 'none',
      auth:
        config.smtpUsername || config.smtpPassword
          ? { user: config.smtpUsername, pass: config.smtpPassword }
          : undefined,
      connectionTimeout: 8000,
    });
    await transporter.verify();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
