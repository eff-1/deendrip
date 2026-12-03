import type { Order } from './types';
import { formatNaira } from './formatters';
import { getTursoClient } from './turso';
import { getDb } from './db';
import { getAdminPortalPath } from './adminRoute';
import { getUnsubscribeUrl, isMarketingUnsubscribed } from './emailPreferences';
import nodemailer from 'nodemailer';
import fs from 'node:fs';
import path from 'node:path';

const STORE_OWNER_EMAIL = process.env.STORE_NOTIFICATION_EMAIL || 'deendripclothing@gmail.com';
const PUBLIC_BRAND_SITE = 'https://deendrip.shop';
const INSTAGRAM_URL = 'https://www.instagram.com/deendripclothing';
const TIKTOK_URL = 'https://www.tiktok.com/@deendrip_clothing';

function getSiteUrl(): string {
  const envUrl = (process.env.NEXT_PUBLIC_SITE_URL || '').trim();
  if (envUrl && !envUrl.includes('localhost')) {
    return envUrl.replace(/\/$/, '');
  }
  return PUBLIC_BRAND_SITE;
}

function getActionSiteUrl(): string {
  const envUrl = (process.env.NEXT_PUBLIC_SITE_URL || '').trim();
  if (envUrl) return envUrl.replace(/\/$/, '');
  return PUBLIC_BRAND_SITE;
}

function getEmailConfig() {
  let apiKey = process.env.RESEND_API_KEY;
  let fromEmail = process.env.RESEND_FROM_EMAIL;
  const storeOwner = process.env.STORE_NOTIFICATION_EMAIL || 'deendripclothing@gmail.com';

  if (!apiKey || !fromEmail) {
    try {
      const envPath = path.join(process.cwd(), '.env.local');
      if (fs.existsSync(envPath)) {
        const content = fs.readFileSync(envPath, 'utf8');
        for (const line of content.split('\n')) {
          const trimmed = line.trim();
          if (trimmed.startsWith('RESEND_API_KEY=')) {
            apiKey =
              apiKey ||
              trimmed
                .slice('RESEND_API_KEY='.length)
                .trim()
                .replace(/^["']|["']$/g, '');
          }
          if (trimmed.startsWith('RESEND_FROM_EMAIL=')) {
            fromEmail =
              fromEmail ||
              trimmed
                .slice('RESEND_FROM_EMAIL='.length)
                .trim()
                .replace(/^["']|["']$/g, '');
          }
        }
      }
    } catch {
      // Ignore read errors
    }
  }

  return {
    apiKey,
    fromEmail: fromEmail || 'Deen Drip <orders@deendrip.shop>',
    storeOwner,
  };
}

export interface InlineEmailAttachment {
  filename: string;
  contentBase64: string;
  contentType: string;
  contentId: string;
}

let cachedLogoBase64: string | null = null;

function getBrandLogoAttachment(): InlineEmailAttachment | null {
  try {
    if (!cachedLogoBase64) {
      const logoPath = path.join(process.cwd(), 'public', 'assets', 'brand', 'deen-drip-logo-black.png');
      if (fs.existsSync(logoPath)) {
        cachedLogoBase64 = fs.readFileSync(logoPath).toString('base64');
      }
    }
    if (!cachedLogoBase64) return null;
    return {
      filename: 'deen-drip-logo.png',
      contentBase64: cachedLogoBase64,
      contentType: 'image/png',
      contentId: 'deendrip-logo',
    };
  } catch {
    return null;
  }
}

let cachedIgIconBase64: string | null = null;
let cachedTikTokIconBase64: string | null = null;

function getSocialIconAttachments(): InlineEmailAttachment[] {
  const result: InlineEmailAttachment[] = [];
  try {
    if (!cachedIgIconBase64) {
      const igPath = path.join(process.cwd(), 'public', 'assets', 'icons', 'instagram.png');
      if (fs.existsSync(igPath)) {
        cachedIgIconBase64 = fs.readFileSync(igPath).toString('base64');
      }
    }
    if (cachedIgIconBase64) {
      result.push({
        filename: 'instagram.png',
        contentBase64: cachedIgIconBase64,
        contentType: 'image/png',
        contentId: 'icon-instagram',
      });
    }
    if (!cachedTikTokIconBase64) {
      const ttPath = path.join(process.cwd(), 'public', 'assets', 'icons', 'tiktok.png');
      if (fs.existsSync(ttPath)) {
        cachedTikTokIconBase64 = fs.readFileSync(ttPath).toString('base64');
      }
    }
    if (cachedTikTokIconBase64) {
      result.push({
        filename: 'tiktok.png',
        contentBase64: cachedTikTokIconBase64,
        contentType: 'image/png',
        contentId: 'icon-tiktok',
      });
    }
  } catch {
    // Ignore optional social icon read failure
  }
  return result;
}

/**
 * Resolves a product image for email rendering:
 * Attaches local `/assets/...` files under 350KB inline via CID so real photos render in Gmail
 * even when testing from localhost; otherwise falls back to the public HTTPS domain URL.
 */
function resolveProductImageForEmail(
  rawUrl: string | null | undefined,
  cidName: string,
  attachments: InlineEmailAttachment[]
): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }

  if (trimmed.startsWith('data:image/')) {
    const m = trimmed.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/);
    if (m) {
      attachments.push({
        filename: `${cidName}.${m[1].split('/')[1] || 'webp'}`,
        contentBase64: m[2],
        contentType: m[1],
        contentId: cidName,
      });
      return `cid:${cidName}`;
    }
    return null;
  }

  if (trimmed.startsWith('/api/media/')) {
    const assetId = trimmed.slice('/api/media/'.length).split('?')[0].trim();
    if (assetId) {
      try {
        const db = getDb();
        const row = db
          .prepare('SELECT filename, mime_type, data_base64 FROM media_assets WHERE id = ? LIMIT 1')
          .get(assetId) as { filename: string; mime_type: string; data_base64: string } | undefined;
        if (row?.data_base64) {
          attachments.push({
            filename: row.filename || `${cidName}.webp`,
            contentBase64: row.data_base64,
            contentType: row.mime_type || 'image/webp',
            contentId: cidName,
          });
          return `cid:${cidName}`;
        }
      } catch {}
    }
    return `${getSiteUrl()}${trimmed}`;
  }

  if (trimmed.startsWith('/')) {
    try {
      const diskPath = path.join(process.cwd(), 'public', trimmed.replace(/^\//, ''));
      if (fs.existsSync(diskPath)) {
        const stat = fs.statSync(diskPath);
        if (stat.size > 0 && stat.size <= 360 * 1024) {
          const ext = path.extname(diskPath).toLowerCase();
          const mime =
            ext === '.png'
              ? 'image/png'
              : ext === '.webp'
              ? 'image/webp'
              : 'image/jpeg';
          attachments.push({
            filename: path.basename(diskPath),
            contentBase64: fs.readFileSync(diskPath).toString('base64'),
            contentType: mime,
            contentId: cidName,
          });
          return `cid:${cidName}`;
        }
      }
    } catch {
      // Fall back to public site URL
    }
    return `${getSiteUrl()}${trimmed}`;
  }

  return null;
}

export type EmailCategoryType =
  | 'welcome_account'
  | 'order_confirmation'
  | 'order_shipped'
  | 'order_delivered'
  | 'monthly_bonus'
  | 'abandoned_cart'
  | 'admin_alert'
  | 'contact_inquiry'
  | 'auth_otp'
  | 'password_reset'
  | 'password_changed'
  | 'refund_notice'
  | 'custom_admin'
  | 'test';

export interface SendEmailParams {
  to: string | string[];
  subject: string;
  html: string;
  emailType?: EmailCategoryType;
  orderReference?: string | null;
  inlineAttachments?: InlineEmailAttachment[];
}

export interface EmailLogEntry {
  id: string;
  recipient: string;
  subject: string;
  emailType: string;
  orderReference: string | null;
  status: 'delivered' | 'simulated' | 'failed';
  provider: 'resend' | 'smtp' | 'simulation';
  errorMessage: string | null;
  createdAt: string;
}

function escapeHtml(val: string): string {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Shared Editorial White Email Shell (Matches Official Deen Drip Email Reference Suite)
 * - Embeds official calligraphic Deen Drip script logo via `cid:deendrip-logo`
 * - Zero "Unsubscribe" clutter on transactional/security emails
 * - Clean preference link only on promotional emails (`isMarketing = true`)
 */
function buildEditorialEmailShell(params: {
  title: string;
  preheader?: string;
  topNav?: boolean;
  bodyHtml: string;
  isMarketing?: boolean;
  recipientEmail?: string;
  hasLogoCid: boolean;
}): string {
  const siteUrl = getSiteUrl();
  const actionUrl = getActionSiteUrl();
  const logoHtml = params.hasLogoCid
    ? `<img src="cid:deendrip-logo" alt="Deen Drip" width="132" style="width: 132px; max-width: 132px; height: auto; display: block; margin: 0 auto; border: 0;" />`
    : `<img src="${siteUrl}/assets/brand/deen-drip-logo-black.png" alt="Deen Drip" width="132" style="width: 132px; max-width: 132px; height: auto; display: block; margin: 0 auto; border: 0;" />`;

  const navBarHtml = params.topNav
    ? `
      <tr>
        <td align="center" style="padding: 14px 20px 6px 20px; border-bottom: 1px solid #eef0f4;">
          <div style="font-size: 11px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: #111827;">
            <a href="${siteUrl}/shop" style="color: #111827; text-decoration: none; margin: 0 8px;">NEW ARRIVALS</a>
            <span style="color: #cbd5e1;">|</span>
            <a href="${siteUrl}/shop" style="color: #111827; text-decoration: none; margin: 0 8px;">SHOP ALL</a>
            <span style="color: #cbd5e1;">|</span>
            <a href="${siteUrl}/shop?category=hoodies-polos" style="color: #111827; text-decoration: none; margin: 0 8px;">OUTERWEAR</a>
            <span style="color: #cbd5e1;">|</span>
            <a href="${siteUrl}/shop?category=caps" style="color: #111827; text-decoration: none; margin: 0 8px;">ACCESSORIES</a>
          </div>
        </td>
      </tr>
    `
    : '';

  const unsubscribeUrl =
    params.isMarketing && params.recipientEmail
      ? getUnsubscribeUrl(params.recipientEmail, actionUrl)
      : `${actionUrl}/contact?topic=email-preferences`;

  const socialIconsHtml = `
    <div style="margin-top: 12px; text-align: center;">
      <a href="${INSTAGRAM_URL}" aria-label="Instagram" title="Instagram" style="display: inline-block; margin: 0 5px; width: 30px; height: 30px; line-height: 30px; border-radius: 999px; border: 1px solid #e2e8f0; background-color: #ffffff; text-decoration: none; vertical-align: middle; text-align: center;">
        <img src="cid:icon-instagram" alt="Instagram" width="15" height="15" style="width: 15px; height: 15px; vertical-align: middle; border: 0; display: inline-block;" />
      </a>
      <a href="${TIKTOK_URL}" aria-label="TikTok" title="TikTok" style="display: inline-block; margin: 0 5px; width: 30px; height: 30px; line-height: 30px; border-radius: 999px; border: 1px solid #e2e8f0; background-color: #ffffff; text-decoration: none; vertical-align: middle; text-align: center;">
        <img src="cid:icon-tiktok" alt="TikTok" width="14" height="14" style="width: 14px; height: 14px; vertical-align: middle; border: 0; display: inline-block;" />
      </a>
    </div>
  `;

  const footerLinksHtml = params.isMarketing
    ? `
      ${socialIconsHtml}
      <div style="margin-top: 10px; font-size: 11px; color: #94a3b8;">
        <a href="${siteUrl}/shop" style="color: #64748b; text-decoration: none; font-weight: 600;">Shop</a>
        &nbsp;&middot;&nbsp;
        <a href="${siteUrl}/contact" style="color: #64748b; text-decoration: none; font-weight: 600;">Contact Us</a>
        &nbsp;&middot;&nbsp;
        <a href="${unsubscribeUrl}" style="color: #64748b; text-decoration: underline;">Unsubscribe from marketing emails</a>
      </div>
    `
    : `
      ${socialIconsHtml}
      <div style="margin-top: 10px; font-size: 11px; color: #64748b; letter-spacing: 0.04em;">
        <a href="${siteUrl}/shop" style="color: #475569; text-decoration: none; font-weight: 700;">SHOP</a>
        &nbsp;&nbsp;&middot;&nbsp;&nbsp;
        <a href="${siteUrl}/orders" style="color: #475569; text-decoration: none; font-weight: 700;">TRACK ORDER</a>
      </div>
    `;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <title>${escapeHtml(params.title)}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f5f6f8; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #0f172a; -webkit-font-smoothing: antialiased;">
  ${
    params.preheader
      ? `<div style="display: none; max-height: 0; overflow: hidden; opacity: 0; font-size: 1px; line-height: 1px;">${escapeHtml(
          params.preheader
        )}</div>`
      : ''
  }
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f6f8; padding: 32px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 580px; background-color: #ffffff; border: 1px solid #e6e8ec; border-radius: 14px; overflow: hidden;">
          <!-- Official Deen Drip Script Logo Header -->
          <tr>
            <td align="center" style="padding: 36px 32px 14px 32px;">
              <a href="${siteUrl}" style="text-decoration: none; display: inline-block;">
                ${logoHtml}
              </a>
            </td>
          </tr>
          ${navBarHtml}

          <!-- Main Content -->
          <tr>
            <td style="padding: 18px 36px 34px 36px;">
              ${params.bodyHtml}
            </td>
          </tr>

          <!-- Clean Brand Footer -->
          <tr>
            <td align="center" style="padding: 24px 32px 30px 32px; border-top: 1px solid #eef0f4; background-color: #fafbfc;">
              <div style="font-size: 11.5px; color: #1e293b; letter-spacing: 0.03em;">
                <strong style="font-weight: 800; letter-spacing: 0.08em;">DEEN DRIP</strong>
                <span style="color: #cbd5e1; margin: 0 6px;">|</span>
                <span style="color: #475569;">Built with purpose. Worn with identity.</span>
              </div>
              <div style="margin-top: 8px; font-size: 12px; color: #64748b;">
                Need help? Contact us at <a href="mailto:orders@deendrip.shop" style="color: #0284c7; text-decoration: none; font-weight: 600;">orders@deendrip.shop</a>
              </div>
              ${footerLinksHtml}
              <div style="margin-top: 12px; font-size: 11px; color: #94a3b8;">
                &copy; ${new Date().getFullYear()} DEEN DRIP. All rights reserved.
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Universal Email Dispatcher (Resend REST API with CID inline attachments -> Nodemailer -> Safe Simulation)
 */
export async function sendEmail({
  to,
  subject,
  html,
  emailType = 'test',
  orderReference,
  inlineAttachments = [],
}: SendEmailParams): Promise<{ success: boolean; provider: string; error?: string }> {
  const recipientStr = Array.isArray(to) ? to.join(', ') : to;
  const primaryRecipient = Array.isArray(to) ? to[0] : to;
  const now = new Date().toISOString();
  const logId = `eml_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const config = getEmailConfig();

  const isMarketingEmail = emailType === 'monthly_bonus' || emailType === 'abandoned_cart';
  if (isMarketingEmail && primaryRecipient) {
    const suppressed = await isMarketingUnsubscribed(primaryRecipient);
    if (suppressed) {
      await recordEmailLog({
        id: logId,
        recipient: recipientStr,
        subject,
        emailType,
        orderReference: orderReference || null,
        status: 'failed',
        provider: 'simulation',
        errorMessage: 'Recipient unsubscribed from marketing emails',
        createdAt: now,
      });
      return {
        success: false,
        provider: 'suppressed',
        error: 'Recipient has unsubscribed from marketing emails.',
      };
    }
  }

  // Auto-attach Deen Drip logo & social icons if HTML references their CIDs
  const allAttachments: InlineEmailAttachment[] = [...inlineAttachments];
  if (html.includes('cid:deendrip-logo') && !allAttachments.some(a => a.contentId === 'deendrip-logo')) {
    const logoAtt = getBrandLogoAttachment();
    if (logoAtt) allAttachments.unshift(logoAtt);
  }
  if (html.includes('cid:icon-instagram') || html.includes('cid:icon-tiktok')) {
    for (const iconAtt of getSocialIconAttachments()) {
      if (html.includes(`cid:${iconAtt.contentId}`) && !allAttachments.some(a => a.contentId === iconAtt.contentId)) {
        allAttachments.push(iconAtt);
      }
    }
  }

  const marketingHeaders =
    isMarketingEmail && primaryRecipient
      ? {
          'List-Unsubscribe': `<${getUnsubscribeUrl(primaryRecipient, getActionSiteUrl())}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        }
      : undefined;

  // 1. Resend REST API
  if (config.apiKey && process.env.DEENDRIP_EMAIL_SIMULATE !== '1') {
    let resendFailureMsg = 'Email service temporarily unavailable.';
    try {
      const resendPayload: Record<string, unknown> = {
        from: config.fromEmail,
        to: Array.isArray(to) ? to : [to],
        subject,
        html,
      };
      if (marketingHeaders) {
        resendPayload.headers = marketingHeaders;
      }

      if (allAttachments.length > 0) {
        resendPayload.attachments = allAttachments.map(att => ({
          filename: att.filename,
          content: att.contentBase64,
          content_type: att.contentType,
          content_id: att.contentId,
        }));
      }

      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(resendPayload),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        console.log(`✓ Email delivered via Resend API to ${recipientStr} (ID: ${data.id})`);
        await recordEmailLog({
          id: logId,
          recipient: recipientStr,
          subject,
          emailType,
          orderReference: orderReference || null,
          status: 'delivered',
          provider: 'resend',
          errorMessage: null,
          createdAt: now,
        });
        return { success: true, provider: 'resend' };
      } else {
        resendFailureMsg = data?.message || `Resend HTTP ${res.status}`;
        console.warn(`Resend response warning: ${resendFailureMsg}`);
      }
    } catch (err: unknown) {
      resendFailureMsg = err instanceof Error ? err.message : 'Resend connection error';
      console.warn('Resend fetch error:', resendFailureMsg);
    }

    if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
      await recordEmailLog({
        id: logId,
        recipient: recipientStr,
        subject,
        emailType,
        orderReference: orderReference || null,
        status: 'failed',
        provider: 'resend',
        errorMessage: resendFailureMsg,
        createdAt: now,
      });
      return { success: false, provider: 'resend', error: resendFailureMsg };
    }
  }

  // 2. Nodemailer SMTP Fallback
  const smtpHost = process.env.SMTP_HOST;
  const smtpPort = process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : 465;
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;

  if (smtpHost && smtpUser && smtpPass && process.env.DEENDRIP_EMAIL_SIMULATE !== '1') {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: { user: smtpUser, pass: smtpPass },
      });

      await transporter.sendMail({
        from: `"${process.env.SMTP_FROM_NAME || 'Deen Drip'}" <${smtpUser}>`,
        to: recipientStr,
        subject,
        html,
        attachments: allAttachments.map(att => ({
          filename: att.filename,
          content: Buffer.from(att.contentBase64, 'base64'),
          contentType: att.contentType,
          cid: att.contentId,
        })),
      });

      await recordEmailLog({
        id: logId,
        recipient: recipientStr,
        subject,
        emailType,
        orderReference: orderReference || null,
        status: 'delivered',
        provider: 'smtp',
        errorMessage: null,
        createdAt: now,
      });
      return { success: true, provider: 'smtp' };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      await recordEmailLog({
        id: logId,
        recipient: recipientStr,
        subject,
        emailType,
        orderReference: orderReference || null,
        status: 'failed',
        provider: 'smtp',
        errorMessage: errorMsg,
        createdAt: now,
      });
      return { success: false, provider: 'smtp', error: errorMsg };
    }
  }

  // 3. Safe Simulation Mode (Test suites / local offline mode)
  console.log(`\n[EMAIL SIMULATION] To: ${recipientStr} | Subject: ${subject} | Type: ${emailType}`);
  await recordEmailLog({
    id: logId,
    recipient: recipientStr,
    subject,
    emailType,
    orderReference: orderReference || null,
    status: 'simulated',
    provider: 'simulation',
    errorMessage: null,
    createdAt: now,
  });

  return { success: true, provider: 'simulation' };
}

async function recordEmailLog(entry: EmailLogEntry) {
  try {
    const db = getDb();
    db.prepare(`
      INSERT INTO email_logs (id, recipient, subject, email_type, order_reference, status, provider, error_message, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      entry.id,
      entry.recipient,
      entry.subject,
      entry.emailType,
      entry.orderReference,
      entry.status,
      entry.provider,
      entry.errorMessage,
      entry.createdAt
    );
  } catch (err) {
    console.warn('Local email log save error:', err);
  }

  try {
    const turso = getTursoClient();
    if (turso) {
      await turso.execute({
        sql: `INSERT INTO email_logs (id, recipient, subject, email_type, order_reference, status, provider, error_message, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          entry.id,
          entry.recipient,
          entry.subject,
          entry.emailType,
          entry.orderReference,
          entry.status,
          entry.provider,
          entry.errorMessage,
          entry.createdAt,
        ],
      });
    }
  } catch (err) {
    console.warn('Turso email log sync error:', err);
  }
}

export async function getEmailLogs(limit = 20): Promise<EmailLogEntry[]> {
  const turso = getTursoClient();
  if (turso) {
    try {
      const res = await turso.execute({
        sql: `SELECT * FROM email_logs ORDER BY created_at DESC LIMIT ?`,
        args: [limit],
      });
      return res.rows.map(r => ({
        id: String(r.id),
        recipient: String(r.recipient),
        subject: String(r.subject),
        emailType: String(r.email_type),
        orderReference: r.order_reference ? String(r.order_reference) : null,
        status: String(r.status) as 'delivered' | 'simulated' | 'failed',
        provider: String(r.provider) as 'resend' | 'smtp' | 'simulation',
        errorMessage: r.error_message ? String(r.error_message) : null,
        createdAt: String(r.created_at),
      }));
    } catch {
      // Fall back to local SQLite
    }
  }

  try {
    const db = getDb();
    const rows = db.prepare('SELECT * FROM email_logs ORDER BY created_at DESC LIMIT ?').all(limit) as any[];
    return rows.map(r => ({
      id: r.id,
      recipient: r.recipient,
      subject: r.subject,
      emailType: r.email_type,
      orderReference: r.order_reference,
      status: r.status,
      provider: r.provider,
      errorMessage: r.error_message,
      createdAt: r.created_at,
    }));
  } catch {
    return [];
  }
}

// =========================================================================
// 1. WELCOME EMAIL (Triggered once after full account onboarding)
// =========================================================================
export async function sendWelcomeAccountEmail(params: {
  fullName: string;
  email: string;
  username?: string;
}): Promise<boolean> {
  const cleanMail = params.email.trim().toLowerCase();
  if (!cleanMail) return false;

  try {
    const db = getDb();
    const alreadySent = db
      .prepare(
        "SELECT id FROM email_logs WHERE LOWER(recipient) = LOWER(?) AND email_type = 'welcome_account' AND status IN ('delivered', 'simulated') LIMIT 1"
      )
      .get(cleanMail) as { id: string } | undefined;
    if (alreadySent) return true;
  } catch {}

  const logoAtt = getBrandLogoAttachment();
  const siteUrl = getActionSiteUrl();
  const firstName = escapeHtml((params.fullName || 'Member').split(' ')[0]);

  const bodyHtml = `
    <div style="text-align: center;">
      <h1 style="font-size: 28px; font-weight: 900; letter-spacing: -0.02em; color: #0a0a0c; margin: 0 0 10px 0; text-transform: uppercase;">
        WELCOME TO DEEN DRIP.
      </h1>
      <p style="font-size: 15px; line-height: 1.6; color: #374151; margin: 0 auto 26px auto; max-width: 440px;">
        Salam ${firstName}, your member profile is officially active. Saved addresses, live dispatch tracking, and early drop access are now unlocked on your account.
      </p>

      <!-- Copyable Welcome Privilege Box -->
      <div style="background-color: #e6f4fe; border: 1px solid #bae6fd; border-radius: 12px; padding: 20px 24px; margin: 0 auto 26px auto; max-width: 420px;">
        <div style="font-size: 11px; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; color: #0369a1; margin-bottom: 6px;">
          YOUR WELCOME PRIVILEGE (10% OFF)
        </div>
        <div style="font-family: 'SF Mono', Consolas, 'Courier New', monospace; font-size: 28px; font-weight: 900; letter-spacing: 6px; padding-left: 6px; color: #0a0a0c; user-select: all; -webkit-user-select: all; cursor: pointer;">
          DEEN10
        </div>
        <div style="font-size: 12px; color: #475569; margin-top: 6px;">
          Tap or double-click code to copy and apply at checkout.
        </div>
      </div>

      <div style="margin: 0 0 18px 0;">
        <a href="${siteUrl}/shop" style="display: block; width: 100%; box-sizing: border-box; background-color: #38b6ff; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; padding: 16px 24px; border-radius: 999px;">
          EXPLORE THE COLLECTION
        </a>
      </div>

      <p style="font-size: 13.5px; font-style: italic; color: #475569; margin: 0;">
        Crafted in Lagos for the global movement.
      </p>
    </div>
  `;

  const html = buildEditorialEmailShell({
    title: 'Welcome to Deen Drip',
    preheader: 'Your Deen Drip member profile is live — enjoy 10% off with code DEEN10.',
    topNav: true,
    bodyHtml,
    hasLogoCid: Boolean(logoAtt),
  });

  const res = await sendEmail({
    to: cleanMail,
    subject: 'Welcome to Deen Drip',
    html,
    emailType: 'welcome_account',
    inlineAttachments: logoAtt ? [logoAtt] : [],
  });

  return res.success;
}

// =========================================================================
// 2. ORDER CONFIRMATION EMAIL (Matches Reference #1: ORDER CONFIRMED.)
// =========================================================================
export async function sendOrderConfirmationEmail(order: Order): Promise<boolean> {
  const logoAtt = getBrandLogoAttachment();
  const attachments: InlineEmailAttachment[] = logoAtt ? [logoAtt] : [];
  const siteUrl = getActionSiteUrl();
  const items = order.items || [];

  const orderDate = new Date(order.paidAt || order.createdAt || Date.now())
    .toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
    .toUpperCase();

  const itemsRowsHtml = items
    .map((item, idx) => {
      const resolvedImg =
        idx < 4
          ? resolveProductImageForEmail(item.imageUrlSnapshot, `ord-item-${idx}`, attachments)
          : null;

      const thumbCell = resolvedImg
        ? `<td width="72" valign="top" style="padding: 14px 14px 14px 0;">
             <div style="width: 64px; height: 68px; border-radius: 8px; background-color: #f3f4f6; overflow: hidden; border: 1px solid #e5e7eb;">
               <img src="${resolvedImg}" alt="${escapeHtml(item.productNameSnapshot)}" width="64" height="68" style="width: 64px; height: 68px; object-fit: cover; display: block; border: 0;" />
             </div>
           </td>`
        : '';

      return `
        <tr>
          ${thumbCell}
          <td valign="middle" style="padding: 14px 8px 14px 0;">
            <div style="font-size: 14.5px; font-weight: 700; color: #0a0a0c; line-height: 1.35;">
              ${escapeHtml(item.productNameSnapshot)}
            </div>
            <div style="font-size: 13px; color: #4b5563; margin-top: 3px;">
              ${escapeHtml(item.variantNameSnapshot)}
            </div>
            <div style="font-size: 13px; color: #4b5563; margin-top: 1px;">
              Qty: ${item.quantity}
            </div>
          </td>
          <td valign="middle" align="right" style="padding: 14px 0; font-size: 14.5px; font-weight: 600; color: #0a0a0c; white-space: nowrap;">
            ${formatNaira(item.subtotalKobo)}
          </td>
        </tr>
      `;
    })
    .join('');

  const hasBespokeOrPreorder = items.some(
    (it) =>
      it.variantNameSnapshot.includes('[MADE TO ORDER') ||
      it.variantNameSnapshot.includes('[PRE-ORDER')
  );

  const bespokeNoticeHtml = hasBespokeOrPreorder
    ? `
      <div style="margin: 18px 0 6px 0; padding: 14px 16px; border-radius: 10px; background-color: #f0f9ff; border: 1px solid #bae6fd;">
        <div style="font-size: 12px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: #0369a1; margin-bottom: 4px;">
          Custom-Made / Pre-Order Production Confirmed
        </div>
        <div style="font-size: 13.5px; color: #0c4a6e; line-height: 1.55;">
          One or more pieces in your order are crafted specifically after payment. Our Lagos atelier has queued your piece for production and we will message you directly via email &amp; WhatsApp as soon as it is finished and ready for dispatch.
        </div>
      </div>
    `
    : '';

  const discountLineHtml =
    (order.discountKobo ?? 0) > 0
      ? `<tr>
           <td align="right" style="padding: 3px 0; font-size: 13.5px; color: #0284c7;">
             Discount${order.discountCode ? ` (${escapeHtml(order.discountCode)})` : ''}: &minus;${formatNaira(order.discountKobo || 0)}
           </td>
         </tr>`
      : '';

  const bodyHtml = `
    <div style="text-align: center; margin-bottom: 24px;">
      <h1 style="font-size: 29px; font-weight: 900; letter-spacing: -0.02em; color: #0a0a0c; margin: 0 0 8px 0; text-transform: uppercase;">
        ORDER CONFIRMED.
      </h1>
      <p style="font-size: 14.5px; color: #374151; margin: 0;">
        We&rsquo;ve received your order. Thanks for choosing Deen Drip.
      </p>
    </div>

    <!-- Order Number & Date Header -->
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top: 1px solid #cfe8fc; padding-top: 14px; margin-bottom: 6px;">
      <tr>
        <td align="left" style="font-size: 15px; font-weight: 900; color: #0a0a0c; letter-spacing: -0.01em;">
          ORDER #<span style="user-select: all; -webkit-user-select: all;">${escapeHtml(order.orderReference)}</span>
        </td>
        <td align="right" style="font-size: 11.5px; font-weight: 600; color: #4b5563; letter-spacing: 0.04em;">
          ${escapeHtml(orderDate)}
        </td>
      </tr>
    </table>

    <!-- Purchased Items -->
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-bottom: 1px solid #cfe8fc;">
      ${itemsRowsHtml}
    </table>
    ${bespokeNoticeHtml}

    <!-- Right-Aligned Totals -->
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding: 14px 0 18px 0; border-bottom: 1px solid #cfe8fc; margin-bottom: 24px;">
      <tr>
        <td align="right" style="padding: 3px 0; font-size: 13.5px; color: #374151;">
          Subtotal: ${formatNaira(order.subtotalKobo)}
        </td>
      </tr>
      ${discountLineHtml}
      <tr>
        <td align="right" style="padding: 3px 0; font-size: 13.5px; color: #374151;">
          Delivery fee: ${order.deliveryFeeKobo === 0 ? 'FREE' : formatNaira(order.deliveryFeeKobo)}
        </td>
      </tr>
      <tr>
        <td align="right" style="padding: 8px 0 0 0; font-size: 18px; font-weight: 900; color: #0a0a0c;">
          Total: ${formatNaira(order.totalKobo)}
        </td>
      </tr>
    </table>

    <!-- Shipping Address Summary -->
    <div style="background-color: #f8fafc; border: 1px solid #e5e7eb; border-radius: 10px; padding: 14px 16px; margin-bottom: 24px; font-size: 13px; color: #475569; line-height: 1.5;">
      <strong style="color: #0f172a; display: block; font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.06em; margin-bottom: 3px;">Shipping Destination</strong>
      ${escapeHtml(order.customerName)} &middot; ${escapeHtml(order.customerPhone)}<br />
      ${escapeHtml(order.deliveryAddress)}, ${escapeHtml(order.deliveryCity)}, ${escapeHtml(order.deliveryState)}
    </div>

    <!-- Primary Sky-Blue Pill CTA -->
    <div style="text-align: center; margin-bottom: 14px;">
      <a href="${siteUrl}/order/${encodeURIComponent(order.orderReference)}" style="display: block; width: 100%; box-sizing: border-box; background-color: #46b8ff; color: #ffffff; text-decoration: none; font-size: 14.5px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; padding: 16px 24px; border-radius: 999px;">
        VIEW YOUR ORDER
      </a>
    </div>

    <div style="text-align: center; font-size: 13.5px; font-style: italic; color: #1f2937;">
      We&rsquo;re getting your pieces ready.
    </div>
  `;

  const html = buildEditorialEmailShell({
    title: `Order Confirmed #${order.orderReference} - Deen Drip`,
    preheader: `Order #${order.orderReference} confirmed (${formatNaira(order.totalKobo)}). We're getting your pieces ready.`,
    bodyHtml,
    hasLogoCid: Boolean(logoAtt),
  });

  const res = await sendEmail({
    to: order.customerEmail,
    subject: `Order Confirmed: #${order.orderReference} (${formatNaira(order.totalKobo)})`,
    html,
    emailType: 'order_confirmation',
    orderReference: order.orderReference,
    inlineAttachments: attachments,
  });

  return res.success;
}

// =========================================================================
// 3. ORDER SHIPPED EMAIL (Matches Reference #2: YOUR DRIP IS ON THE WAY.)
// =========================================================================
export async function sendOrderShippedEmail(
  order: Order,
  trackingReference?: string
): Promise<boolean> {
  const logoAtt = getBrandLogoAttachment();
  const siteUrl = getActionSiteUrl();
  const trackingDisplay =
    trackingReference || order.trackingReference || `DD-TRK-${order.orderReference.replace(/[^0-9A-Z]/gi, '')}`;

  const s = (order.deliveryState || '').toLowerCase();
  const estWindow = s.includes('lagos')
    ? '24 – 48 Hours'
    : ['oyo', 'ogun', 'osun', 'ondo', 'ekiti', 'edo'].some(w => s.includes(w))
    ? '2 – 4 Business Days'
    : '3 – 5 Business Days';

  const bodyHtml = `
    <div style="text-align: center; margin-bottom: 26px;">
      <h1 style="font-size: 28px; font-weight: 900; letter-spacing: -0.02em; color: #0a0a0c; margin: 0 0 8px 0; text-transform: uppercase;">
        YOUR DRIP IS ON THE WAY.
      </h1>
      <p style="font-size: 14.5px; line-height: 1.55; color: #374151; margin: 0 auto; max-width: 380px;">
        Good news. Your order has been dispatched and is heading your way.
      </p>
    </div>

    <!-- Clean 4-Row Dispatch Table (Exact Reference Layout) -->
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 26px; border-top: 1px solid #e5e7eb;">
      <tr>
        <td style="padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 12px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; color: #111827;">
          ORDER NUMBER
        </td>
        <td align="right" style="padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 14px; font-weight: 600; color: #111827;">
          #${escapeHtml(order.orderReference)}
        </td>
      </tr>
      <tr>
        <td style="padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 12px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; color: #111827;">
          SHIPPING STATUS
        </td>
        <td align="right" style="padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 14px; font-weight: 600; color: #0284c7;">
          Dispatched
        </td>
      </tr>
      <tr>
        <td style="padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 12px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; color: #111827;">
          EST. DELIVERY
        </td>
        <td align="right" style="padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 14px; font-weight: 600; color: #111827;">
          ${escapeHtml(estWindow)}
        </td>
      </tr>
      <tr>
        <td style="padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 12px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; color: #111827;">
          TRACKING NUMBER
        </td>
        <td align="right" style="padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-family: 'SF Mono', Consolas, monospace; font-size: 13.5px; font-weight: 700; color: #0a0a0c; user-select: all; -webkit-user-select: all;">
          ${escapeHtml(trackingDisplay)}
        </td>
      </tr>
    </table>

    <!-- Sky-Blue Track Button -->
    <div style="text-align: center; margin-bottom: 16px;">
      <a href="${siteUrl}/orders?ref=${encodeURIComponent(order.orderReference)}" style="display: block; width: 100%; box-sizing: border-box; background-color: #38b6ff; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; padding: 15px 24px; border-radius: 8px;">
        TRACK MY ORDER
      </a>
    </div>

    <div style="text-align: center; font-size: 13.5px; color: #1f2937;">
      Stay ready. Your next favourite fit is almost there.
    </div>
  `;

  const html = buildEditorialEmailShell({
    title: `Your Order Has Shipped (#${order.orderReference}) - Deen Drip`,
    preheader: `Good news — Order #${order.orderReference} has been dispatched (${trackingDisplay}).`,
    bodyHtml,
    hasLogoCid: Boolean(logoAtt),
  });

  const res = await sendEmail({
    to: order.customerEmail,
    subject: `Your Drip Is On The Way: #${order.orderReference}`,
    html,
    emailType: 'order_shipped',
    orderReference: order.orderReference,
    inlineAttachments: logoAtt ? [logoAtt] : [],
  });

  return res.success;
}

// =========================================================================
// 4. ORDER DELIVERED EMAIL (Triggered when Admin marks order 'delivered')
// =========================================================================
export async function sendOrderDeliveredEmail(order: Order): Promise<boolean> {
  const logoAtt = getBrandLogoAttachment();
  const siteUrl = getActionSiteUrl();
  const deliveredDate = new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const bodyHtml = `
    <div style="text-align: center; margin-bottom: 26px;">
      <h1 style="font-size: 28px; font-weight: 900; letter-spacing: -0.02em; color: #0a0a0c; margin: 0 0 8px 0; text-transform: uppercase;">
        YOUR ORDER HAS ARRIVED.
      </h1>
      <p style="font-size: 14.5px; line-height: 1.55; color: #374151; margin: 0 auto; max-width: 420px;">
        Your Deen Drip package for Order <strong>#${escapeHtml(order.orderReference)}</strong> has been marked as delivered. Thank you for wearing the movement.
      </p>
    </div>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 26px; border-top: 1px solid #e5e7eb;">
      <tr>
        <td style="padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 12px; font-weight: 800; text-transform: uppercase; color: #111827;">
          ORDER NUMBER
        </td>
        <td align="right" style="padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 14px; font-weight: 600; color: #111827;">
          #${escapeHtml(order.orderReference)}
        </td>
      </tr>
      <tr>
        <td style="padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 12px; font-weight: 800; text-transform: uppercase; color: #111827;">
          STATUS
        </td>
        <td align="right" style="padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 14px; font-weight: 700; color: #16a34a;">
          Delivered (${escapeHtml(deliveredDate)})
        </td>
      </tr>
      <tr>
        <td style="padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 12px; font-weight: 800; text-transform: uppercase; color: #111827;">
          DESTINATION
        </td>
        <td align="right" style="padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 14px; color: #374151;">
          ${escapeHtml(order.deliveryCity)}, ${escapeHtml(order.deliveryState)}
        </td>
      </tr>
    </table>

    <div style="text-align: center; margin-bottom: 16px;">
      <a href="${siteUrl}/shop" style="display: block; width: 100%; box-sizing: border-box; background-color: #38b6ff; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; padding: 15px 24px; border-radius: 999px;">
        EXPLORE LATEST DROPS
      </a>
    </div>

    <div style="text-align: center; font-size: 13px; color: #64748b; line-height: 1.5;">
      Tag <strong>@deendrip</strong> in your fit check — or reply to this email within 7 days if you need a size exchange.
    </div>
  `;

  const html = buildEditorialEmailShell({
    title: `Order Delivered (#${order.orderReference}) - Deen Drip`,
    preheader: `Your Deen Drip order #${order.orderReference} has been delivered.`,
    bodyHtml,
    hasLogoCid: Boolean(logoAtt),
  });

  const res = await sendEmail({
    to: order.customerEmail,
    subject: `Order Delivered: #${order.orderReference} - Deen Drip`,
    html,
    emailType: 'order_delivered',
    orderReference: order.orderReference,
    inlineAttachments: logoAtt ? [logoAtt] : [],
  });

  return res.success;
}

// =========================================================================
// 5. MONTHLY BONUS / LOYALTY GREETING EMAIL (Matches Editorial Drop Style)
// =========================================================================
export async function sendMonthlyBonusEmail(params: {
  customerName: string;
  email: string;
  voucherCode?: string;
  discountLabel?: string;
  monthLabel?: string;
}): Promise<boolean> {
  const logoAtt = getBrandLogoAttachment();
  const siteUrl = getActionSiteUrl();
  const code = (params.voucherCode || 'DRIPVIP').toUpperCase();
  const offer = params.discountLabel || '₦5,000 OFF YOUR NEXT CURATED BAG';
  const month =
    params.monthLabel ||
    new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const firstName = escapeHtml((params.customerName || 'Member').split(' ')[0]);

  const bodyHtml = `
    <div style="text-align: center; margin-bottom: 24px;">
      <div style="font-size: 11px; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; color: #0284c7; margin-bottom: 8px;">
        ${escapeHtml(month)} MEMBER PRIVILEGE
      </div>
      <h1 style="font-size: 27px; font-weight: 900; letter-spacing: -0.02em; color: #0a0a0c; margin: 0 0 10px 0; text-transform: uppercase;">
        BUILT FOR THE FAITHFUL.
      </h1>
      <p style="font-size: 14.5px; line-height: 1.6; color: #374151; margin: 0 auto; max-width: 440px;">
        Salam ${firstName}, thank you for riding with Deen Drip. As part of our community this month, we&rsquo;ve unlocked a dedicated loyalty reward for your next rotation.
      </p>
    </div>

    <!-- Framed Copyable Reward Box (Matches Editorial Promo Banner) -->
    <div style="border: 1.5px solid #38b6ff; background-color: #f0f9ff; border-radius: 10px; padding: 20px 18px; text-align: center; margin-bottom: 24px;">
      <div style="font-size: 12px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; color: #0f172a; margin-bottom: 8px;">
        ${escapeHtml(offer)}
      </div>
      <div style="display: inline-block; background-color: #ffffff; border: 1px dashed #38b6ff; border-radius: 8px; padding: 10px 22px; font-family: 'SF Mono', Consolas, monospace; font-size: 24px; font-weight: 900; letter-spacing: 5px; padding-left: 10px; color: #0284c7; user-select: all; -webkit-user-select: all;">
        ${escapeHtml(code)}
      </div>
      <div style="font-size: 11.5px; color: #64748b; margin-top: 8px;">
        Tap code to copy &middot; Redeemable at checkout
      </div>
    </div>

    <div style="text-align: center; margin-bottom: 14px;">
      <a href="${siteUrl}/shop" style="display: block; width: 100%; box-sizing: border-box; background-color: #0a0a0c; color: #ffffff; text-decoration: none; font-size: 13.5px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; padding: 16px 24px; border-radius: 8px;">
        SHOP THE COLLECTION
      </a>
    </div>
  `;

  const html = buildEditorialEmailShell({
    title: `${month} Member Reward - Deen Drip`,
    preheader: `Salam ${firstName}, unlock ${offer} with code ${code}.`,
    topNav: true,
    bodyHtml,
    isMarketing: true,
    recipientEmail: params.email,
    hasLogoCid: Boolean(logoAtt),
  });

  const res = await sendEmail({
    to: params.email.trim().toLowerCase(),
    subject: `Your ${month} Deen Drip Member Reward Inside`,
    html,
    emailType: 'monthly_bonus',
    inlineAttachments: logoAtt ? [logoAtt] : [],
  });

  return res.success;
}

// =========================================================================
// 6. ABANDONED CART REMINDER (Matches Reference #6: YOU LEFT SOMETHING BEHIND.)
// =========================================================================
export async function sendAbandonedCartEmail(params: {
  customerName?: string;
  email: string;
  items: Array<{
    name: string;
    size: string;
    priceKobo: number;
    imageUrl?: string | null;
  }>;
  cartUrl?: string;
}): Promise<boolean> {
  if (!params.items || params.items.length === 0) return false;

  const logoAtt = getBrandLogoAttachment();
  const attachments: InlineEmailAttachment[] = logoAtt ? [logoAtt] : [];
  const siteUrl = getActionSiteUrl();
  const heroItem = params.items[0];
  const heroImg = resolveProductImageForEmail(heroItem.imageUrl, 'cart-hero-0', attachments);
  const extraCount = params.items.length - 1;

  const bodyHtml = `
    <div style="text-align: center; margin-bottom: 24px;">
      <h1 style="font-size: 27px; font-weight: 900; letter-spacing: -0.015em; color: #0a0a0c; margin: 0 0 8px 0; text-transform: uppercase;">
        YOU LEFT SOMETHING BEHIND.
      </h1>
      <p style="font-size: 14.5px; color: #374151; margin: 0;">
        Your next favourite fit is still waiting for you.
      </p>
    </div>

    <!-- Centered Product Showcase Card (Exact Reference Design) -->
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 340px; margin: 0 auto 24px auto; background-color: #ffffff; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden;">
      ${
        heroImg
          ? `<tr>
               <td align="center" style="padding: 14px 14px 10px 14px; background-color: #f8f9fa;">
                 <img src="${heroImg}" alt="${escapeHtml(heroItem.name)}" width="290" style="width: 100%; max-width: 290px; height: auto; border-radius: 8px; display: block; border: 0;" />
               </td>
             </tr>`
          : ''
      }
      <tr>
        <td style="padding: 14px 18px 16px 18px;">
          <div style="font-size: 14px; font-weight: 800; text-transform: uppercase; color: #0a0a0c; margin-bottom: 6px; letter-spacing: 0.01em;">
            ${escapeHtml(heroItem.name)}
          </div>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td align="left" style="font-size: 13px; color: #4b5563;">
                Size: ${escapeHtml(heroItem.size)}
              </td>
              <td align="right" style="font-size: 14px; font-weight: 700; color: #0a0a0c;">
                ${formatNaira(heroItem.priceKobo)}
              </td>
            </tr>
          </table>
          ${
            extraCount > 0
              ? `<div style="margin-top: 8px; padding-top: 8px; border-top: 1px solid #f1f5f9; font-size: 12px; color: #64748b;">
                   + ${extraCount} more ${extraCount === 1 ? 'piece' : 'pieces'} reserved in your bag
                 </div>`
              : ''
          }
        </td>
      </tr>
    </table>

    <!-- Sky-Blue Return CTA -->
    <div style="text-align: center; max-width: 340px; margin: 0 auto 20px auto;">
      <a href="${params.cartUrl || `${siteUrl}/checkout`}" style="display: block; width: 100%; box-sizing: border-box; background-color: #5ab5f2; color: #ffffff; text-decoration: none; font-size: 13.5px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; padding: 15px 22px; border-radius: 8px;">
        RETURN TO YOUR CART
      </a>
    </div>

    <div style="text-align: center; font-family: Georgia, 'Times New Roman', serif; font-size: 16px; font-style: italic; color: #111827;">
      Good style is worth coming back for.
    </div>
  `;

  const html = buildEditorialEmailShell({
    title: 'You Left Something Behind - Deen Drip',
    preheader: `${heroItem.name} is still waiting in your Deen Drip bag.`,
    bodyHtml,
    isMarketing: true,
    recipientEmail: params.email,
    hasLogoCid: Boolean(logoAtt),
  });

  const res = await sendEmail({
    to: params.email.trim().toLowerCase(),
    subject: 'You left something behind in your Deen Drip bag',
    html,
    emailType: 'abandoned_cart',
    inlineAttachments: attachments,
  });

  return res.success;
}

// =========================================================================
// 7. OTP VERIFICATION EMAIL (Matches Reference #3: VERIFY YOUR ACCOUNT.)
// =========================================================================
export async function sendOtpVerificationEmail(params: {
  email: string;
  otpCode: string;
  heading?: string;
  intro?: string;
}): Promise<{ success: boolean; provider: string; error?: string }> {
  const logoAtt = getBrandLogoAttachment();
  const titleText = (params.heading || 'VERIFY YOUR ACCOUNT.').toUpperCase();
  const introText =
    params.intro ||
    'Use the verification code below to securely complete your sign-in or account verification.';

  const bodyHtml = `
    <div style="text-align: center;">
      <h1 style="font-size: 27px; font-weight: 900; letter-spacing: -0.02em; color: #0a0a0c; margin: 0 0 10px 0; text-transform: uppercase;">
        ${escapeHtml(titleText.endsWith('.') ? titleText : `${titleText}.`)}
      </h1>
      <p style="font-size: 14.5px; line-height: 1.55; color: #1f2937; margin: 0 auto 24px auto; max-width: 420px;">
        ${escapeHtml(introText)}
      </p>

      <!-- Light Sky Copyable Code Box (Contiguous digits with CSS letter-spacing so 1 tap copies clean 6 digits!) -->
      <div style="background-color: #e6f4fe; border-radius: 12px; padding: 22px 20px; max-width: 360px; margin: 0 auto 20px auto; text-align: center;">
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'SF Mono', Consolas, monospace; font-size: 38px; font-weight: 800; letter-spacing: 10px; padding-left: 10px; color: #0a0a0c; line-height: 1.15; user-select: all; -webkit-user-select: all; cursor: pointer;">${escapeHtml(params.otpCode)}</div>
      </div>

      <div style="font-size: 14px; color: #111827; margin-bottom: 6px;">
        This code expires in 10 minutes.
      </div>
      <div style="font-size: 13.5px; color: #1f2937; font-weight: 500; margin-bottom: 22px;">
        Never share this code with anyone.
      </div>

      <div style="font-size: 13px; font-style: italic; color: #6b7280;">
        If you didn&rsquo;t request this code, you can safely ignore this email.
      </div>
    </div>
  `;

  const html = buildEditorialEmailShell({
    title: 'Verify Your Account - Deen Drip',
    preheader: 'Your Deen Drip verification code is inside (expires in 10 minutes).',
    bodyHtml,
    hasLogoCid: Boolean(logoAtt),
  });

  return sendEmail({
    to: params.email.trim().toLowerCase(),
    subject: 'Your Deen Drip Verification Code',
    html,
    emailType: 'auth_otp',
    inlineAttachments: logoAtt ? [logoAtt] : [],
  });
}

// =========================================================================
// 8. PASSWORD RESET & PASSWORD UPDATED EMAILS (Copyable Code + Button)
// =========================================================================
export async function sendPasswordResetCodeEmail(params: {
  email: string;
  fullName?: string;
  resetCode: string;
  resetLink: string;
  isGoogleOnlyAccount?: boolean;
}): Promise<{ success: boolean; provider: string; error?: string }> {
  const logoAtt = getBrandLogoAttachment();
  const actionUrl = getActionSiteUrl();
  const isGoogleOnly = Boolean(params.isGoogleOnlyAccount);

  const heading = isGoogleOnly ? 'SET UP YOUR PASSWORD.' : 'RESET YOUR PASSWORD.';
  const introText = isGoogleOnly
    ? 'Your account was created using Google. You can continue signing in with Google anytime, or use the code or button below to set up a password so you can also sign in using your email address.'
    : 'Copy the 6-digit reset code below into your open window, or tap the button underneath to choose a new password.';
  const ctaLabel = isGoogleOnly ? 'SET UP PASSWORD' : 'SET NEW PASSWORD';

  const bodyHtml = `
    <div style="text-align: center;">
      <h1 style="font-size: 27px; font-weight: 900; letter-spacing: -0.02em; color: #0a0a0c; margin: 0 0 10px 0; text-transform: uppercase;">
        ${heading}
      </h1>
      <p style="font-size: 14.5px; line-height: 1.55; color: #374151; margin: 0 auto 22px auto; max-width: 430px;">
        ${introText}
      </p>

      ${
        isGoogleOnly
          ? `<div style="max-width: 360px; margin: 0 auto 18px auto;">
               <a href="${actionUrl}/api/auth/google?mode=signin" style="display: block; width: 100%; box-sizing: border-box; background-color: #0a0a0c; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; padding: 14px 22px; border-radius: 999px;">
                 CONTINUE WITH GOOGLE
               </a>
             </div>`
          : ''
      }

      <!-- 1-Tap Copyable 6-Digit Reset Code -->
      <div style="background-color: #e6f4fe; border-radius: 12px; padding: 20px 18px; max-width: 360px; margin: 0 auto 18px auto; text-align: center;">
        <div style="font-size: 10.5px; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; color: #0369a1; margin-bottom: 6px;">
          TAP TO COPY ${isGoogleOnly ? 'VERIFICATION' : 'RESET'} CODE
        </div>
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'SF Mono', Consolas, monospace; font-size: 36px; font-weight: 800; letter-spacing: 10px; padding-left: 10px; color: #0a0a0c; line-height: 1.15; user-select: all; -webkit-user-select: all; cursor: pointer;">${escapeHtml(params.resetCode)}</div>
      </div>

      <div style="max-width: 360px; margin: 0 auto 20px auto;">
        <a href="${params.resetLink}" style="display: block; width: 100%; box-sizing: border-box; background-color: #38b6ff; color: #ffffff; text-decoration: none; font-size: 13.5px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; padding: 15px 22px; border-radius: 999px;">
          ${ctaLabel}
        </a>
      </div>

      <div style="font-size: 13px; color: #374151; margin-bottom: 16px;">
        This code and link expire in <strong>15 minutes</strong> and can only be used once.
      </div>

      <div style="font-size: 12.5px; font-style: italic; color: #6b7280;">
        If you didn&rsquo;t request a password reset, no changes were made to your account.
      </div>
    </div>
  `;

  const html = buildEditorialEmailShell({
    title: 'Reset Your Password - Deen Drip',
    preheader: 'Use your 6-digit reset code or secure link to update your Deen Drip password.',
    bodyHtml,
    hasLogoCid: Boolean(logoAtt),
  });

  return sendEmail({
    to: params.email.trim().toLowerCase(),
    subject: 'Reset Your Deen Drip Password',
    html,
    emailType: 'password_reset',
    inlineAttachments: logoAtt ? [logoAtt] : [],
  });
}

export async function sendPasswordChangedNoticeEmail(params: {
  email: string;
  fullName?: string;
}): Promise<{ success: boolean; provider: string; error?: string }> {
  const logoAtt = getBrandLogoAttachment();

  const bodyHtml = `
    <div style="text-align: center;">
      <h1 style="font-size: 26px; font-weight: 900; letter-spacing: -0.02em; color: #0a0a0c; margin: 0 0 10px 0; text-transform: uppercase;">
        PASSWORD UPDATED.
      </h1>
      <p style="font-size: 14.5px; line-height: 1.6; color: #374151; margin: 0 auto 20px auto; max-width: 430px;">
        Hi ${escapeHtml(params.fullName || 'there')}, the password for your Deen Drip account (<strong>${escapeHtml(params.email)}</strong>) was just updated, and active sessions on other devices have been signed out.
      </p>
      <div style="background-color: #f8fafc; border: 1px solid #e5e7eb; border-radius: 10px; padding: 14px 18px; font-size: 13px; color: #475569; line-height: 1.55;">
        If you made this change, no further action is needed. If you did not authorize this update, contact <a href="mailto:orders@deendrip.shop" style="color: #0284c7; font-weight: 700;">orders@deendrip.shop</a> immediately.
      </div>
    </div>
  `;

  const html = buildEditorialEmailShell({
    title: 'Password Updated - Deen Drip',
    preheader: 'Security notice: your Deen Drip account password was updated.',
    bodyHtml,
    hasLogoCid: Boolean(logoAtt),
  });

  return sendEmail({
    to: params.email.trim().toLowerCase(),
    subject: 'Your Deen Drip Password Was Updated',
    html,
    emailType: 'password_changed',
    inlineAttachments: logoAtt ? [logoAtt] : [],
  });
}

// =========================================================================
// 9. SUPPORT INQUIRY FORWARDER & AUTO-REPLY (Matches Reference #5: WE'VE GOT YOUR MESSAGE.)
// =========================================================================
export async function sendContactInquiryEmail(inquiry: {
  name: string;
  email: string;
  orderRef?: string;
  message: string;
}): Promise<boolean> {
  const logoAtt = getBrandLogoAttachment();
  const siteUrl = getActionSiteUrl();
  const ticketId = Math.floor(100000 + Math.random() * 900000).toString();

  const adminHtml = `
    <!DOCTYPE html>
    <html>
    <head><meta charset="utf-8"></head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #f8fafc; color: #0f172a; padding: 24px;">
      <div style="max-width: 580px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 24px;">
        <div style="font-size: 11px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: #0284c7; margin-bottom: 6px;">
          SUPPORT TICKET #${ticketId}
        </div>
        <h2 style="color: #0f172a; margin: 0 0 14px 0;">New Customer Inquiry — ${escapeHtml(inquiry.name)}</h2>
        <p style="margin: 4px 0;"><strong>Email:</strong> <a href="mailto:${escapeHtml(inquiry.email)}">${escapeHtml(inquiry.email)}</a></p>
        <p style="margin: 4px 0;"><strong>Order Reference:</strong> ${escapeHtml(inquiry.orderRef || 'None specified')}</p>
        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 16px 0;" />
        <div style="background: #f8fafc; padding: 14px 16px; border-left: 3px solid #0284c7; border-radius: 4px; font-size: 14px; line-height: 1.6;">
          ${escapeHtml(inquiry.message).replace(/\n/g, '<br/>')}
        </div>
      </div>
    </body>
    </html>
  `;

  await sendEmail({
    to: STORE_OWNER_EMAIL,
    subject: `[Ticket #${ticketId}] Customer Inquiry: ${inquiry.name}${inquiry.orderRef ? ` (${inquiry.orderRef})` : ''}`,
    html: adminHtml,
    emailType: 'contact_inquiry',
    orderReference: inquiry.orderRef,
  });

  const customerBodyHtml = `
    <div style="text-align: center;">
      <h1 style="font-size: 26px; font-weight: 900; letter-spacing: -0.02em; color: #0a0a0c; margin: 0 0 10px 0; text-transform: uppercase;">
        WE&rsquo;VE GOT YOUR MESSAGE.
      </h1>
      <p style="font-size: 14.5px; line-height: 1.6; color: #374151; margin: 0 auto 24px auto; max-width: 440px;">
        Thanks for reaching out. Your message has landed with our team, and we&rsquo;ll get back to you as soon as possible.
      </p>

      <!-- Sky-Tinted Ticket Box (Exact Reference #5 Design) -->
      <div style="background-color: #e8f4fc; border: 1px solid #cce5f7; border-radius: 12px; padding: 20px 22px; margin: 0 auto 24px auto; max-width: 440px;">
        <div style="font-size: 12.5px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; color: #0a0a0c; margin-bottom: 8px;">
          TICKET REFERENCE: #<span style="user-select: all; -webkit-user-select: all;">${ticketId}</span>
        </div>
        <p style="font-size: 13.5px; line-height: 1.55; color: #1f2937; margin: 0;">
          Your request${inquiry.orderRef ? ` regarding Order <strong>#${escapeHtml(inquiry.orderRef)}</strong>` : ''} has been logged and is currently being reviewed by our support team. We respond within 24 hours, so please keep an eye on your inbox.
        </p>
      </div>

      <div style="margin-bottom: 22px;">
        <a href="${siteUrl}" style="display: inline-block; background-color: #5bb5f0; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; padding: 14px 34px; border-radius: 999px;">
          VISIT DEEN DRIP
        </a>
      </div>

      <div style="font-size: 13.5px; color: #111827; line-height: 1.5;">
        Thanks for your patience.<br />
        <strong>The Deen Drip Team</strong>
      </div>
    </div>
  `;

  const customerHtml = buildEditorialEmailShell({
    title: `Ticket #${ticketId} Received - Deen Drip`,
    preheader: `We've received your message (Ticket #${ticketId}) and will reply within 24 hours.`,
    bodyHtml: customerBodyHtml,
    hasLogoCid: Boolean(logoAtt),
  });

  const res = await sendEmail({
    to: inquiry.email,
    subject: `We've Got Your Message (Ticket #${ticketId}) - Deen Drip`,
    html: customerHtml,
    emailType: 'contact_inquiry',
    orderReference: inquiry.orderRef,
    inlineAttachments: logoAtt ? [logoAtt] : [],
  });

  return res.success;
}

// =========================================================================
// 10. ADMIN NEW ORDER ALERT & DIAGNOSTIC TEST EMAIL
// =========================================================================
export async function sendAdminOrderAlertEmail(order: Order): Promise<boolean> {
  const logoAtt = getBrandLogoAttachment();
  const siteUrl = getActionSiteUrl();
  const items = order.items || [];
  const itemsRows = items
    .map(
      i =>
        `<tr>
           <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; font-size: 13.5px; color: #0f172a;">
             <strong>${escapeHtml(i.productNameSnapshot)}</strong> (${escapeHtml(i.variantNameSnapshot)}) &times; ${i.quantity}
           </td>
           <td align="right" style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; font-size: 13.5px; font-weight: 700; color: #0f172a;">
             ${formatNaira(i.subtotalKobo)}
           </td>
         </tr>`
    )
    .join('');

  const cleanPhone = order.customerPhone.replace(/[^0-9]/g, '');

  const bodyHtml = `
    <div>
      <div style="display: inline-block; background-color: #e6f4fe; color: #0369a1; font-size: 11px; font-weight: 800; letter-spacing: 0.08em; padding: 4px 10px; border-radius: 999px; text-transform: uppercase; margin-bottom: 10px;">
        NEW PAID ORDER SETTLED
      </div>
      <h1 style="font-size: 24px; font-weight: 900; color: #0a0a0c; margin: 0 0 4px 0;">
        Order #${escapeHtml(order.orderReference)} &middot; ${formatNaira(order.totalKobo)}
      </h1>
      <p style="font-size: 13.5px; color: #475569; margin: 0 0 18px 0;">
        Customer: <strong>${escapeHtml(order.customerName)}</strong> &middot; <a href="https://wa.me/${cleanPhone}" style="color: #0284c7; font-weight: 700;">${escapeHtml(order.customerPhone)}</a>
      </p>

      <div style="background-color: #f8fafc; border: 1px solid #e5e7eb; border-radius: 10px; padding: 12px 16px; font-size: 13px; color: #334155; margin-bottom: 18px; line-height: 1.5;">
        <strong>Dispatch To:</strong><br />
        ${escapeHtml(order.deliveryAddress)}, ${escapeHtml(order.deliveryCity)}, ${escapeHtml(order.deliveryState)}
        ${order.deliveryLandmark ? `<br /><em>Landmark: ${escapeHtml(order.deliveryLandmark)}</em>` : ''}
      </div>

      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 22px;">
        ${itemsRows}
      </table>

      <div style="text-align: center;">
        <a href="${siteUrl}${getAdminPortalPath()}" style="display: inline-block; background-color: #0a0a0c; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; padding: 14px 28px; border-radius: 8px;">
          OPEN ADMIN FULFILLMENT
        </a>
      </div>
    </div>
  `;

  const html = buildEditorialEmailShell({
    title: `New Paid Order #${order.orderReference}`,
    bodyHtml,
    hasLogoCid: Boolean(logoAtt),
  });

  const res = await sendEmail({
    to: STORE_OWNER_EMAIL,
    subject: `NEW PAID ORDER: #${order.orderReference} - ${order.customerName} (${formatNaira(order.totalKobo)})`,
    html,
    emailType: 'admin_alert',
    orderReference: order.orderReference,
    inlineAttachments: logoAtt ? [logoAtt] : [],
  });

  return res.success;
}

export async function sendTestEmail(
  toEmail: string
): Promise<{ success: boolean; provider: string; error?: string }> {
  const logoAtt = getBrandLogoAttachment();
  const bodyHtml = `
    <div style="text-align: center;">
      <h1 style="font-size: 26px; font-weight: 900; color: #0a0a0c; margin: 0 0 10px 0; text-transform: uppercase;">
        EMAIL DELIVERY VERIFIED.
      </h1>
      <p style="font-size: 14.5px; line-height: 1.6; color: #374151; margin: 0 auto 20px auto; max-width: 420px;">
        Your official Deen Drip editorial email templates, inline brand logo, and Resend DKIM delivery pipeline are active.
      </p>
      <div style="background-color: #e6f4fe; border-radius: 10px; padding: 14px 18px; font-size: 13px; font-weight: 700; color: #0369a1;">
        Verified at ${escapeHtml(new Date().toLocaleString('en-NG', { timeZone: 'Africa/Lagos' }))} WAT
      </div>
    </div>
  `;

  const html = buildEditorialEmailShell({
    title: 'Email Verification - Deen Drip',
    bodyHtml,
    hasLogoCid: Boolean(logoAtt),
  });

  return sendEmail({
    to: toEmail,
    subject: 'Deen Drip Email System Verification',
    html,
    emailType: 'test',
    inlineAttachments: logoAtt ? [logoAtt] : [],
  });
}

export async function sendAdminCustomEmail(params: {
  toEmail: string;
  subject: string;
  headline: string;
  bodyText: string;
  ctaLabel?: string;
  ctaUrl?: string;
  promoCode?: string;
  orderReference?: string | null;
  emailType?: EmailCategoryType;
}): Promise<{ success: boolean; provider: string; error?: string }> {
  const logoAtt = getBrandLogoAttachment();
  const siteUrl = getActionSiteUrl();
  const paragraphs = params.bodyText
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map(
      (p) =>
        `<p style="font-size: 14.5px; line-height: 1.65; color: #374151; margin: 0 0 14px 0;">${escapeHtml(p).replace(/\n/g, '<br />')}</p>`
    )
    .join('');

  const promoBlock = params.promoCode
    ? `<div style="background-color: #f0f9ff; border: 1px dashed #38b6ff; border-radius: 10px; padding: 14px 16px; text-align: center; margin: 18px 0;">
         <div style="font-size: 11px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: #0369a1; margin-bottom: 4px;">Exclusive Code</div>
         <div style="font-family: 'SF Mono', Consolas, monospace; font-size: 22px; font-weight: 900; letter-spacing: 4px; color: #0a0a0c; user-select: all; -webkit-user-select: all;">${escapeHtml(params.promoCode.trim().toUpperCase())}</div>
       </div>`
    : '';

  const ctaBlock =
    params.ctaLabel && params.ctaUrl
      ? `<div style="text-align: center; margin: 22px 0 8px 0;">
           <a href="${escapeHtml(params.ctaUrl.startsWith('http') ? params.ctaUrl : `${siteUrl}${params.ctaUrl}`)}" style="display: inline-block; background-color: #38b6ff; color: #ffffff; text-decoration: none; font-size: 13.5px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; padding: 14px 28px; border-radius: 999px;">
             ${escapeHtml(params.ctaLabel)}
           </a>
         </div>`
      : '';

  const bodyHtml = `
    <div>
      <h1 style="font-size: 24px; font-weight: 900; color: #0a0a0c; margin: 0 0 16px 0; text-transform: uppercase; text-align: center;">
        ${escapeHtml(params.headline)}
      </h1>
      ${paragraphs}
      ${promoBlock}
      ${ctaBlock}
    </div>
  `;

  const html = buildEditorialEmailShell({
    title: params.subject,
    bodyHtml,
    hasLogoCid: Boolean(logoAtt),
  });

  return sendEmail({
    to: params.toEmail.trim().toLowerCase(),
    subject: params.subject,
    html,
    emailType: params.emailType || 'custom_admin',
    orderReference: params.orderReference || null,
    inlineAttachments: logoAtt ? [logoAtt] : [],
  });
}

export async function sendOrderRefundEmail(params: {
  order: Order;
  refundAmountKobo: number;
  reason: string;
}): Promise<boolean> {
  const logoAtt = getBrandLogoAttachment();
  const siteUrl = getActionSiteUrl();
  const bodyHtml = `
    <div style="text-align: center; margin-bottom: 22px;">
      <h1 style="font-size: 26px; font-weight: 900; color: #0a0a0c; margin: 0 0 8px 0; text-transform: uppercase;">
        REFUND INITIATED.
      </h1>
      <p style="font-size: 14.5px; line-height: 1.55; color: #374151; margin: 0 auto; max-width: 420px;">
        We have processed a refund for your Deen Drip order <strong>#${escapeHtml(params.order.orderReference)}</strong>.
      </p>
    </div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 24px; border-top: 1px solid #e5e7eb;">
      <tr>
        <td style="padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 12px; font-weight: 800; text-transform: uppercase; color: #111827;">ORDER NUMBER</td>
        <td align="right" style="padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 14px; font-weight: 600;">#${escapeHtml(params.order.orderReference)}</td>
      </tr>
      <tr>
        <td style="padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 12px; font-weight: 800; text-transform: uppercase; color: #111827;">REFUND AMOUNT</td>
        <td align="right" style="padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 14px; font-weight: 800; color: #0284c7;">${formatNaira(params.refundAmountKobo)}</td>
      </tr>
      <tr>
        <td style="padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 12px; font-weight: 800; text-transform: uppercase; color: #111827;">REASON</td>
        <td align="right" style="padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 13.5px; color: #374151;">${escapeHtml(params.reason)}</td>
      </tr>
    </table>
    <div style="text-align: center; margin-bottom: 14px;">
      <a href="${siteUrl}/order/${encodeURIComponent(params.order.orderReference)}" style="display: inline-block; background-color: #38b6ff; color: #ffffff; text-decoration: none; font-size: 13.5px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; padding: 14px 28px; border-radius: 999px;">
        VIEW ORDER RECEIPT
      </a>
    </div>
    <p style="text-align: center; font-size: 12.5px; color: #64748b; margin: 0;">
      Bank settlement typically reflects within 1–5 business days depending on your issuing bank.
    </p>
  `;

  const html = buildEditorialEmailShell({
    title: `Refund Processed #${params.order.orderReference} - Deen Drip`,
    bodyHtml,
    hasLogoCid: Boolean(logoAtt),
  });

  const res = await sendEmail({
    to: params.order.customerEmail,
    subject: `Refund Initiated: #${params.order.orderReference} (${formatNaira(params.refundAmountKobo)})`,
    html,
    emailType: 'refund_notice',
    orderReference: params.order.orderReference,
    inlineAttachments: logoAtt ? [logoAtt] : [],
  });

  return res.success;
}
