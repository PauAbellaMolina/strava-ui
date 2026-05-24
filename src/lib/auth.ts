import { refreshTokens } from './strava';
import { getTokens, saveTokens } from './db';

export function requireEnv() {
  const clientId = process.env.STRAVA_CLIENT_ID;
  const clientSecret = process.env.STRAVA_CLIENT_SECRET;
  const redirectUri =
    process.env.STRAVA_REDIRECT_URI ?? 'http://localhost:3000/api/auth/strava/callback';
  if (!clientId || !clientSecret) {
    throw new Error('STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET must be set in .env.local');
  }
  return { clientId, clientSecret, redirectUri };
}

export async function getValidAccessToken(): Promise<{ accessToken: string; athleteId: number } | null> {
  const t = getTokens();
  if (!t) return null;
  const nowSec = Math.floor(Date.now() / 1000);
  if (t.expires_at > nowSec + 60) {
    return { accessToken: t.access_token, athleteId: t.athlete_id };
  }
  const { clientId, clientSecret } = requireEnv();
  const fresh = await refreshTokens({ clientId, clientSecret, refreshToken: t.refresh_token });
  saveTokens({
    athlete_id: t.athlete_id,
    access_token: fresh.access_token,
    refresh_token: fresh.refresh_token,
    expires_at: fresh.expires_at,
    username: t.username,
    firstname: t.firstname,
    lastname: t.lastname,
  });
  return { accessToken: fresh.access_token, athleteId: t.athlete_id };
}
