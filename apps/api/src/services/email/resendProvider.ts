import type { EmailMessage, ResolvedEmailConfig } from './types.js';

/**
 * Primary transactional email provider using the official Resend REST API.
 * Credentials are kept strictly server-side.
 */
export async function sendWithResend(
  config: ResolvedEmailConfig,
  msg: EmailMessage,
): Promise<{ messageId: string }> {
  if (!config.resendApiKey) {
    throw new Error('Resend API key is not configured.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `${config.fromName} <${config.fromAddress}>`,
        to: [msg.to],
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
      }),
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string; error?: string };
    if (!res.ok) {
      throw new Error(data.message || data.error || `Resend API error (HTTP ${res.status})`);
    }
    return { messageId: data.id || `resend-${Date.now()}` };
  } finally {
    clearTimeout(timer);
  }
}
