import { NextResponse, type NextRequest } from 'next/server';
import { exchangeCodeForTokens } from '@/lib/strava';
import { requireEnv } from '@/lib/auth';
import { saveTokens } from '@/lib/db';

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code');
  const error = request.nextUrl.searchParams.get('error');
  if (error) return new Response(`Strava auth error: ${error}`, { status: 400 });
  if (!code) return new Response('Missing code', { status: 400 });

  const { clientId, clientSecret } = requireEnv();
  const result = await exchangeCodeForTokens({ clientId, clientSecret, code });

  saveTokens({
    athlete_id: result.athlete.id,
    access_token: result.access_token,
    refresh_token: result.refresh_token,
    expires_at: result.expires_at,
    username: result.athlete.username,
    firstname: result.athlete.firstname,
    lastname: result.athlete.lastname,
  });

  return NextResponse.redirect(new URL('/', request.url));
}
