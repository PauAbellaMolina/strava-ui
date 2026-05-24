import { NextResponse } from 'next/server';
import { getAuthorizeUrl } from '@/lib/strava';
import { requireEnv } from '@/lib/auth';

export async function GET() {
  const { clientId, redirectUri } = requireEnv();
  const url = getAuthorizeUrl({ clientId, redirectUri });
  return NextResponse.redirect(url);
}
