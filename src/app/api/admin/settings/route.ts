import { NextResponse } from 'next/server';
import { guardAdmin } from '@/lib/adminAuth';
import {
  DEFAULT_STORE_SETTINGS,
  getStoreSettingsAsync,
  recordAdminAudit,
  upsertStoreSettingsAsync,
} from '@/lib/enterpriseDb';
import { hasAdminPermission } from '@/lib/adminRbac';
import { getPaystackConfig } from '@/lib/payment';
import { cleanPlainText } from '@/lib/sanitize';

export const dynamic = 'force-dynamic';

const CMS_KEYS = new Set([
  'announcement_bar_enabled',
  'announcement_bar',
  'announcement_link',
  'hero_headline_primary',
  'hero_headline_secondary',
  'hero_mobile_line1',
  'hero_mobile_line2',
  'hero_subtitle',
  'hero_primary_cta_label',
  'hero_primary_cta_href',
  'hero_secondary_cta_label',
  'hero_secondary_cta_href',
  'hero_specs_line',
  'about_headline',
  'about_body',
  'return_policy_summary',
  'shipping_policy_summary',
  'instagram_url',
  'tiktok_url',
  'twitter_url',
]);

const SYSTEM_SETTINGS_KEYS = new Set(Object.keys(DEFAULT_STORE_SETTINGS));

export async function GET(request: Request) {
  const g = await guardAdmin(request, ['settings.manage', 'cms.manage', 'dashboard.view']);
  if (!g.ok) return g.response;

  const settings = await getStoreSettingsAsync();
  const { publicKey, secretKey } = getPaystackConfig();

  return NextResponse.json(
    {
      settings,
      integrations: {
        resendConfigured: Boolean(process.env.RESEND_API_KEY),
        paystackConfigured: Boolean(secretKey && publicKey),
        paystackMode: secretKey.startsWith('sk_live_') ? 'live' : secretKey ? 'test' : 'none',
        paystackPublicKeyMasked: publicKey ? `${publicKey.slice(0, 12)}••••` : null,
        tursoConnected: Boolean(process.env.TURSO_DATABASE_URL || true),
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function PATCH(request: Request) {
  const g = await guardAdmin(request, ['settings.manage', 'cms.manage']);
  if (!g.ok) return g.response;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid settings payload.' }, { status: 400 });
    }

    const canSettings = hasAdminPermission(g.admin, 'settings.manage');
    const canCms = hasAdminPermission(g.admin, 'cms.manage');

    const safeUpdates: Record<string, string> = {};
    for (const [k, rawVal] of Object.entries(body)) {
      if (!SYSTEM_SETTINGS_KEYS.has(k)) continue;
      if (CMS_KEYS.has(k)) {
        if (!canCms && !canSettings) continue;
      } else if (!canSettings) {
        continue;
      }

      // Strip HTML/script injection while preserving clean text/URLs
      if (k === 'paystack_channels_json' && Array.isArray(rawVal)) {
        const allowed = ['card', 'bank_transfer', 'ussd', 'bank', 'qr'];
        safeUpdates[k] = JSON.stringify(rawVal.filter((c) => allowed.includes(String(c))));
      } else {
        safeUpdates[k] = cleanPlainText(String(rawVal ?? ''), 2000);
      }
    }

    if (Object.keys(safeUpdates).length === 0) {
      return NextResponse.json(
        { error: 'No permitted settings fields provided.' },
        { status: 403 }
      );
    }

    const updated = await upsertStoreSettingsAsync(safeUpdates);

    await recordAdminAudit({
      adminId: g.admin.id,
      adminEmail: g.admin.email,
      actorRole: g.admin.role,
      action: 'UPDATE_STORE_SETTINGS',
      resourceType: 'settings',
      detail: `Updated keys: ${Object.keys(safeUpdates).join(', ')}`,
      after: safeUpdates,
      ipAddress: g.ip,
    });

    return NextResponse.json({ success: true, settings: updated });
  } catch (error) {
    console.error('Settings PATCH error:', error);
    return NextResponse.json({ error: 'Failed to update store settings.' }, { status: 500 });
  }
}
