import { NextResponse } from 'next/server';
import { getStoreSettingsAsync, getPromotionsAsync } from '@/lib/enterpriseDb';
import { getCategoriesAsync, DEFAULT_STORE_CATEGORIES } from '@/lib/categories';
import { getAllDeliveryZones } from '@/lib/db';
import { getTursoClient } from '@/lib/turso';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const [settings, promotions, categories] = await Promise.all([
      getStoreSettingsAsync(),
      getPromotionsAsync(true),
      getCategoriesAsync({ activeOnly: true }),
    ]);

    let zones = getAllDeliveryZones();
    const turso = getTursoClient();
    if (turso) {
      try {
        const rs = await turso.execute('SELECT * FROM delivery_zones WHERE is_active = 1 ORDER BY sort_order ASC');
        if (rs.rows.length > 0) {
          zones = rs.rows.map((z) => ({
            id: String(z.id),
            zoneName: String(z.zone_name),
            stateMatch: String(z.state_match),
            feeKobo: Number(z.fee_kobo),
            freeThresholdKobo: z.free_threshold_kobo !== null && z.free_threshold_kobo !== undefined ? Number(z.free_threshold_kobo) : null,
            isActive: Number(z.is_active) === 1,
            sortOrder: Number(z.sort_order || 0),
          }));
        }
      } catch {}
    }

    let paystackChannels: string[] = ['card', 'bank_transfer', 'ussd', 'bank'];
    try {
      const parsed = JSON.parse(settings.paystack_channels_json || '[]');
      if (Array.isArray(parsed) && parsed.length > 0) {
        paystackChannels = parsed;
      }
    } catch {}

    const nowMs = Date.now();
    const activePromos = promotions
      .filter((p) => {
        if (!p.isActive) return false;
        if (p.startsAt && new Date(p.startsAt).getTime() > nowMs) return false;
        if (p.expiresAt && new Date(p.expiresAt).getTime() < nowMs) return false;
        if (p.usageLimit && p.usedCount >= p.usageLimit) return false;
        return true;
      })
      .map((p) => ({
        id: p.id,
        code: p.code,
        title: p.title,
        description: p.description,
        discountType: p.discountType,
        discountValue: p.discountValue,
        minOrderKobo: p.minOrderKobo,
        maxDiscountKobo: p.maxDiscountKobo,
        lagosOnly: p.lagosOnly,
        campaignTag: p.campaignTag,
        expiresAt: p.expiresAt,
      }));

    return NextResponse.json(
      {
        storeName: settings.store_name || 'Deen Drip',
        supportEmail: settings.support_email || 'orders@deendrip.shop',
        supportPhone: settings.support_phone || '',
        announcementBarEnabled: settings.announcement_bar_enabled !== 'false',
        announcementBar: settings.announcement_bar || '',
        announcementLink: settings.announcement_link || '/vouchers',
        freeShippingThresholdKobo: Number(settings.free_shipping_threshold_kobo || 12000000),
        maintenanceMode: settings.maintenance_mode === 'true',
        checkoutEnabled: settings.checkout_enabled !== 'false',
        paystackChannels,
        deliveryZones: zones,
        categories,
        activePromotions: activePromos,
        promoCount: activePromos.length,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Store config GET error:', error);
    return NextResponse.json({
      storeName: 'Deen Drip',
      announcementBarEnabled: true,
      announcementBar: 'FREE LAGOS DELIVERY ON ORDERS OVER ₦120,000',
      announcementLink: '/vouchers',
      freeShippingThresholdKobo: 12000000,
      maintenanceMode: false,
      checkoutEnabled: true,
      paystackChannels: ['card', 'bank_transfer', 'ussd', 'bank'],
      deliveryZones: [],
      categories: DEFAULT_STORE_CATEGORIES,
      activePromotions: [],
      promoCount: 0,
    });
  }
}
