import type { SupportedLanguage } from '@qurvanta/shared';
import type { TemplateContext } from './types.js';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapBrandHtml(title: string, bodyHtml: string, cta?: { label: string; url: string }): string {
  const safeTitle = escapeHtml(title);
  const ctaBlock = cta
    ? `<p style="margin:28px 0 12px;text-align:center;">
         <a href="${escapeHtml(cta.url)}" style="display:inline-block;background:#084C37;color:#F8F5EE;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:600;border:1px solid #C89B3C;">${escapeHtml(cta.label)}</a>
       </p>`
    : '';
  return `<!doctype html>
<html>
<body style="margin:0;padding:24px;background:#F8F5EE;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#12211C;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;margin:0 auto;background:#FFFFFF;border:1px solid #E6DFD1;border-radius:14px;overflow:hidden;">
    <tr>
      <td style="background:#063B2B;padding:24px 28px;text-align:center;border-bottom:2px solid #C89B3C;">
        <div style="font-size:22px;font-weight:700;letter-spacing:0.14em;color:#E5C169;">QURVANTA</div>
        <div style="font-size:12px;color:#DCEAE4;margin-top:4px;letter-spacing:0.08em;">Learn &bull; Recite &bull; Understand</div>
      </td>
    </tr>
    <tr>
      <td style="padding:28px 30px;line-height:1.65;font-size:15px;">
        <h2 style="margin:0 0 14px;color:#063B2B;font-size:20px;">${safeTitle}</h2>
        ${bodyHtml}
        ${ctaBlock}
      </td>
    </tr>
    <tr>
      <td style="background:#FAF8F2;padding:16px 28px;text-align:center;font-size:12px;color:#5A6C64;border-top:1px solid #ECE6D9;">
        &copy; ${new Date().getFullYear()} QURVANTA Multilingual Quran Learning Platform
      </td>
    </tr>
  </table>
</body>
</html>`;
}

const GREETINGS: Record<SupportedLanguage, string> = {
  en: 'Assalamu Alaikum',
  bn: 'আসসালামু আলাইকুম',
  zh: '色兰 (Assalamu Alaikum)',
  ja: 'アッサラーム・アライクム',
  hi: 'अस्सलामु अलैकुम',
  tr: 'Selâmün Aleyküm',
};

export function renderEmailTemplate(
  template: string,
  ctx: TemplateContext,
): { subject: string; html: string; text: string } {
  const lang: SupportedLanguage = ctx.language || 'en';
  const greeting = GREETINGS[lang] || GREETINGS.en;
  const name = ctx.displayName ? `, ${ctx.displayName}` : '';
  const safeName = escapeHtml(name);

  switch (template) {
    case 'welcome': {
      const subject = 'Welcome to QURVANTA — Begin Your Quran Learning Journey';
      const text = `${greeting}${name}!\n\nWelcome to QURVANTA (Learn • Recite • Understand). Start from Level 01 (Arabic Alphabet) or continue reading verified Uthmani Surahs in your preferred language.\n\nOpen QURVANTA: ${ctx.appUrl || ''}`;
      const html = wrapBrandHtml(
        `${greeting}${safeName}!`,
        `<p>Welcome to <strong>QURVANTA</strong>. Your structured 8-level journey—from Arabic Alphabet &amp; Harakat to authentic Quran reading, Makharij, and Tajweed—is ready.</p>
         <p>You can switch interface &amp; translation languages anytime between Bengali, English, Chinese, Japanese, Hindi, and Turkish, and download lessons for offline study.</p>`,
        ctx.appUrl ? { label: 'Open Your Dashboard', url: ctx.appUrl } : undefined,
      );
      return { subject, html, text };
    }

    case 'verification': {
      const subject = 'Verify Your QURVANTA Email Address';
      const url = ctx.actionUrl || '#';
      const text = `${greeting}${name},\n\nPlease verify your email address for QURVANTA by visiting:\n${url}\n\nThis link expires in 24 hours.`;
      const html = wrapBrandHtml(
        'Verify Your Email Address',
        `<p>${escapeHtml(greeting)}${safeName},</p>
         <p>Please confirm your email address to complete your QURVANTA account setup. This verification link expires in <strong>24 hours</strong>.</p>
         <p style="font-size:12px;color:#5A6C64;word-break:break-all;">If the button doesn’t open, copy this link: ${escapeHtml(url)}</p>`,
        { label: 'Verify Email', url },
      );
      return { subject, html, text };
    }

    case 'password_reset': {
      const subject = 'Reset Your QURVANTA Password';
      const url = ctx.actionUrl || '#';
      const text = `${greeting}${name},\n\nWe received a request to reset your QURVANTA password. Reset it here (expires in 1 hour):\n${url}\n\nIf you did not request this, you may safely ignore this email.`;
      const html = wrapBrandHtml(
        'Password Reset Request',
        `<p>${escapeHtml(greeting)}${safeName},</p>
         <p>We received a request to reset your QURVANTA password. Click below to set a new password (valid for <strong>1 hour</strong>).</p>
         <p style="font-size:13px;color:#5A6C64;">If you did not request a password reset, please ignore this email—your account remains secure.</p>`,
        { label: 'Reset Password', url },
      );
      return { subject, html, text };
    }

    case 'reminder': {
      const subject = 'Your Daily QURVANTA Recitation Reminder';
      const text = `${greeting}${name},\n\nTake a few calm minutes today to continue your Quran learning${ctx.lessonTitle ? `: ${ctx.lessonTitle}` : ''}.`;
      const html = wrapBrandHtml(
        'Daily Learning Reminder',
        `<p>${escapeHtml(greeting)}${safeName},</p>
         <p>Consistency brings mastery. Even 10–15 mindful minutes of recitation builds lasting fluency${ctx.streakDays ? ` — you are on a <strong>${ctx.streakDays}-day streak</strong>` : ''}.</p>
         ${ctx.lessonTitle ? `<p><strong>Up next:</strong> ${escapeHtml(ctx.lessonTitle)}</p>` : ''}`,
        ctx.appUrl ? { label: 'Continue Learning', url: ctx.appUrl } : undefined,
      );
      return { subject, html, text };
    }

    case 'teacher_notification':
    case 'feedback':
    case 'admin_notification':
    default: {
      const subject = ctx.subject || 'Notification from QURVANTA';
      const bodyMsg = ctx.message || 'You have a new update on your QURVANTA learning portal.';
      const text = `${greeting}${name},\n\n${bodyMsg}`;
      const html = wrapBrandHtml(
        subject,
        `<p>${escapeHtml(greeting)}${safeName},</p><p>${escapeHtml(bodyMsg).replace(/\n/g, '<br/>')}</p>`,
        ctx.actionUrl ? { label: 'View in QURVANTA', url: ctx.actionUrl } : undefined,
      );
      return { subject, html, text };
    }
  }
}
