import { NextResponse } from 'next/server';
import { guardAdmin } from '@/lib/adminAuth';
import { getOrderByReferenceAsync } from '@/lib/db';
import {
  sendOrderConfirmationEmail,
  sendOrderShippedEmail,
  sendOrderDeliveredEmail,
} from '@/lib/email';
import { recordAdminAudit } from '@/lib/enterpriseDb';

export async function POST(request: Request) {
  const g = await guardAdmin(request, ['orders.manage', 'notifications.manage']);
  if (!g.ok) return g.response;

  try {
    const body = await request.json().catch(() => null);
    if (!body || !body.orderReference || !body.type) {
      return NextResponse.json(
        { error: 'orderReference and type (confirmation | shipped | delivered) are required.' },
        { status: 400 }
      );
    }

    const { orderReference, type, targetEmail } = body;
    const order = await getOrderByReferenceAsync(String(orderReference));
    if (!order) {
      return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }

    const targetOrder = targetEmail
      ? { ...order, customerEmail: String(targetEmail).trim().toLowerCase() }
      : order;

    let success = false;
    if (type === 'confirmation') {
      success = await sendOrderConfirmationEmail(targetOrder);
    } else if (type === 'shipped') {
      success = await sendOrderShippedEmail(targetOrder, targetOrder.trackingReference || undefined);
    } else if (type === 'delivered') {
      success = await sendOrderDeliveredEmail(targetOrder);
    } else {
      return NextResponse.json(
        { error: 'Invalid email type. Must be confirmation, shipped, or delivered.' },
        { status: 400 }
      );
    }

    await recordAdminAudit({
      adminId: g.admin.id,
      adminEmail: g.admin.email,
      actorRole: g.admin.role,
      action: 'RESEND_ORDER_EMAIL',
      resourceType: 'order',
      resourceId: order.orderReference,
      detail: `${type} → ${targetOrder.customerEmail}`,
      ipAddress: g.ip,
    });

    return NextResponse.json({ success, recipient: targetOrder.customerEmail, type });
  } catch (error) {
    console.error('Resend order email error:', error);
    return NextResponse.json({ error: 'Failed to resend email.' }, { status: 500 });
  }
}
