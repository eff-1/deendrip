import { NextRequest, NextResponse } from 'next/server';
import {
  isMarketingUnsubscribed,
  maskEmailForDisplay,
  setMarketingUnsubscribed,
  verifyUnsubscribeToken,
} from '@/lib/emailPreferences';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('token');
  const email = verifyUnsubscribeToken(token);
  if (!email) {
    return NextResponse.json(
      { error: 'This unsubscribe link is invalid or malformed.' },
      { status: 400 }
    );
  }

  const unsubscribed = await isMarketingUnsubscribed(email);
  return NextResponse.json(
    {
      valid: true,
      emailMasked: maskEmailForDisplay(email),
      unsubscribed,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  const contentType = req.headers.get('content-type') || '';
  let token: string | null = req.nextUrl.searchParams.get('token');
  let action: 'unsubscribe' | 'resubscribe' = 'unsubscribe';

  if (contentType.includes('application/json')) {
    const body = await req.json().catch(() => null);
    if (typeof body?.token === 'string') token = body.token;
    if (body?.action === 'resubscribe') action = 'resubscribe';
  } else if (contentType.includes('application/x-www-form-urlencoded')) {
    const form = await req.formData().catch(() => null);
    const formToken = form?.get('token');
    if (typeof formToken === 'string') token = formToken;
  }

  const email = verifyUnsubscribeToken(token);
  if (!email) {
    return NextResponse.json(
      { error: 'This unsubscribe link is invalid or malformed.' },
      { status: 400 }
    );
  }

  const nextUnsubscribed = action !== 'resubscribe';
  await setMarketingUnsubscribed(email, nextUnsubscribed);

  return NextResponse.json(
    {
      success: true,
      emailMasked: maskEmailForDisplay(email),
      unsubscribed: nextUnsubscribed,
      message: nextUnsubscribed
        ? 'You have been unsubscribed from Deen Drip promotional and marketing emails.'
        : 'You are subscribed again to Deen Drip drop rewards and promotional emails.',
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
