import { NextRequest, NextResponse } from 'next/server';
import { getGoogleOAuthConfig, verifyPendingGooglePayload } from '@/lib/googleOAuth';

export async function GET(req: NextRequest) {
  const { clientSecret } = getGoogleOAuthConfig(req);
  const token = req.cookies.get('deendrip_google_pending')?.value;
  const payload = verifyPendingGooglePayload(token, clientSecret);

  if (!payload) {
    return NextResponse.json({ pending: null }, { status: 404 });
  }

  return NextResponse.json({
    pending: {
      id: payload.id,
      username: payload.username,
      fullName: payload.fullName,
      email: payload.email,
      phone: payload.phone,
      streetAddress: payload.streetAddress,
      city: payload.city,
      state: payload.state,
      mode: payload.mode,
      otpSent: payload.otpSent,
    },
  });
}

export async function DELETE() {
  const res = NextResponse.json({ cleared: true });
  res.cookies.delete('deendrip_google_pending');
  return res;
}
