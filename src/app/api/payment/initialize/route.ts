import { NextResponse } from 'next/server';
import { getOrderByReferenceAsync } from '@/lib/db';
import { sanitizeIdentifier } from '@/lib/sanitize';
import { checkRateLimit, createRateLimitResponse } from '@/lib/rateLimit';

export async function POST(request: Request) {
  try {
    const rateCheck = checkRateLimit(request, 'payment-init', 15, 300);
    if (!rateCheck.allowed) {
      return createRateLimitResponse(rateCheck, 'Too many payment initialization attempts. Please wait.');
    }

    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: 'Invalid request payload' }, { status: 400 });
    }

    const orderReference = sanitizeIdentifier(body.orderReference, 32);
    if (!orderReference) {
      return NextResponse.json({ error: 'Order reference is required' }, { status: 400 });
    }

    const order = await getOrderByReferenceAsync(orderReference);
    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    if (order.paymentStatus === 'paid') {
      return NextResponse.json({ error: 'Order is already paid', alreadyPaid: true }, { status: 400 });
    }

    const paystackSecret = process.env.PAYSTACK_SECRET_KEY;
    if (!paystackSecret) {
      return NextResponse.json({
        error: 'PAYSTACK_SECRET_KEY is not configured on server',
        simulation: true,
      }, { status: 400 });
    }

    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://deendrip.vercel.app';
    const callbackUrl = `${siteUrl}/order/${order.orderReference}`;

    const paystackRes = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${paystackSecret}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: order.customerEmail,
        amount: order.totalKobo,
        reference: order.orderReference,
        callback_url: callbackUrl,
        metadata: {
          orderReference: order.orderReference,
          customerName: order.customerName,
          customerPhone: order.customerPhone,
        },
      }),
    });

    const paystackData = await paystackRes.json();
    if (!paystackRes.ok || !paystackData.status) {
      return NextResponse.json({
        error: paystackData.message || 'Failed to initialize Paystack transaction',
      }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      authorizationUrl: paystackData.data.authorization_url,
      accessCode: paystackData.data.access_code,
      reference: paystackData.data.reference,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Initialization failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
