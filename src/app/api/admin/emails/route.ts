import { NextResponse } from 'next/server';
import { guardAdmin } from '@/lib/adminAuth';
import {
  getEmailLogs,
  sendTestEmail,
  sendWelcomeAccountEmail,
  sendMonthlyBonusEmail,
  sendAbandonedCartEmail,
  sendAdminCustomEmail,
} from '@/lib/email';
import { recordAdminAudit } from '@/lib/enterpriseDb';
import { cleanPlainText, sanitizeEmail } from '@/lib/sanitize';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const g = await guardAdmin(request, 'notifications.manage');
  if (!g.ok) return g.response;

  const { searchParams } = new URL(request.url);
  const limitParam = searchParams.get('limit');
  const limit = limitParam ? Math.min(Math.max(parseInt(limitParam, 10) || 80, 1), 200) : 80;

  try {
    const logs = await getEmailLogs(limit);
    return NextResponse.json({
      logs,
      templates: [
        {
          id: 'welcome',
          name: 'Welcome to Deen Drip',
          category: 'Onboarding',
          description: 'Sent automatically after account onboarding with DEEN10 privilege code.',
          sampleSubject: 'Welcome to Deen Drip',
        },
        {
          id: 'monthly_bonus',
          name: 'Monthly Loyalty Privilege',
          category: 'Marketing & VIP',
          description: 'Curated loyalty reward featuring a tap-to-copy promo voucher.',
          sampleSubject: 'Your Deen Drip Member Reward Inside',
        },
        {
          id: 'abandoned_cart',
          name: 'Abandoned Cart Reminder',
          category: 'Recovery',
          description: 'Editorial showcase card reminding a customer of reserved drip in their bag.',
          sampleSubject: 'You left something behind in your Deen Drip bag',
        },
        {
          id: 'custom_admin',
          name: 'Direct Concierge Message',
          category: 'Customer Care',
          description: 'Custom Deen Drip editorial note with optional promo badge & call-to-action button.',
          sampleSubject: 'An update from Deen Drip Concierge',
        },
        {
          id: 'test',
          name: 'System Delivery Diagnostic',
          category: 'System',
          description: 'Verifies live Resend DKIM signature & inline calligraphic logo delivery.',
          sampleSubject: 'Deen Drip Email System Verification',
        },
      ],
    });
  } catch {
    return NextResponse.json({ error: 'Failed to load email logs.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const g = await guardAdmin(request, 'notifications.manage');
  if (!g.ok) return g.response;

  try {
    const body = await request.json().catch(() => null);
    const rawEmail = body?.toEmail || body?.recipient || '';
    const cleanEmail = sanitizeEmail(String(rawEmail));

    if (!cleanEmail) {
      return NextResponse.json({ error: 'A valid recipient email address is required.' }, { status: 400 });
    }

    const templateType = String(body?.templateType || 'test').trim();
    const customerName = cleanPlainText(body?.customerName || 'Deen Drip Member', 80);

    if (templateType === 'welcome') {
      const success = await sendWelcomeAccountEmail({ fullName: customerName, email: cleanEmail });
      await recordAdminAudit({
        adminId: g.admin.id,
        adminEmail: g.admin.email,
        actorRole: g.admin.role,
        action: 'SEND_WELCOME_EMAIL',
        resourceType: 'email',
        resourceId: cleanEmail,
        ipAddress: g.ip,
      });
      return NextResponse.json({ success, templateType });
    }

    if (templateType === 'monthly_bonus') {
      const success = await sendMonthlyBonusEmail({
        customerName,
        email: cleanEmail,
        voucherCode: body?.voucherCode ? cleanPlainText(body.voucherCode, 24) : undefined,
        discountLabel: body?.discountLabel ? cleanPlainText(body.discountLabel, 120) : undefined,
      });
      await recordAdminAudit({
        adminId: g.admin.id,
        adminEmail: g.admin.email,
        actorRole: g.admin.role,
        action: 'SEND_MONTHLY_BONUS_EMAIL',
        resourceType: 'email',
        resourceId: cleanEmail,
        ipAddress: g.ip,
      });
      return NextResponse.json({ success, templateType });
    }

    if (templateType === 'abandoned_cart') {
      const items =
        Array.isArray(body?.items) && body.items.length > 0
          ? body.items
          : [
              {
                name: cleanPlainText(body?.productName || 'Deen Drip Heavyweight Graphic Tee', 100),
                size: 'L',
                priceKobo: 3500000,
                imageUrl: '/assets/products/deendrip-tshirt-grey.jpg',
              },
            ];
      const success = await sendAbandonedCartEmail({
        customerName,
        email: cleanEmail,
        items,
      });
      await recordAdminAudit({
        adminId: g.admin.id,
        adminEmail: g.admin.email,
        actorRole: g.admin.role,
        action: 'SEND_ABANDONED_CART_EMAIL',
        resourceType: 'email',
        resourceId: cleanEmail,
        ipAddress: g.ip,
      });
      return NextResponse.json({ success, templateType });
    }

    if (templateType === 'custom_admin') {
      const subject = cleanPlainText(body?.subject || '', 140);
      const bodyText = cleanPlainText(body?.body || '', 3000);
      const headline = cleanPlainText(body?.headline || subject || 'A NOTE FROM DEEN DRIP.', 100);
      if (!subject || !bodyText) {
        return NextResponse.json({ error: 'Subject and message body are required.' }, { status: 400 });
      }
      const res = await sendAdminCustomEmail({
        toEmail: cleanEmail,
        subject,
        headline,
        bodyText,
        ctaLabel: body?.ctaLabel ? cleanPlainText(body.ctaLabel, 40) : undefined,
        ctaUrl: body?.ctaUrl ? cleanPlainText(body.ctaUrl, 200) : undefined,
        promoCode: body?.promoCode ? cleanPlainText(body.promoCode, 24) : undefined,
        orderReference: body?.orderReference ? cleanPlainText(body.orderReference, 32) : null,
      });
      await recordAdminAudit({
        adminId: g.admin.id,
        adminEmail: g.admin.email,
        actorRole: g.admin.role,
        action: 'SEND_CUSTOM_EMAIL',
        resourceType: 'email',
        resourceId: cleanEmail,
        detail: subject,
        ipAddress: g.ip,
      });
      return NextResponse.json(res);
    }

    const result = await sendTestEmail(cleanEmail);
    await recordAdminAudit({
      adminId: g.admin.id,
      adminEmail: g.admin.email,
      actorRole: g.admin.role,
      action: 'SEND_TEST_EMAIL',
      resourceType: 'email',
      resourceId: cleanEmail,
      detail: `Provider: ${result.provider}, Success: ${result.success}`,
      ipAddress: g.ip,
    });
    return NextResponse.json(result);
  } catch (error) {
    console.error('Admin email dispatch error:', error);
    return NextResponse.json({ error: 'Failed to dispatch email.' }, { status: 500 });
  }
}
