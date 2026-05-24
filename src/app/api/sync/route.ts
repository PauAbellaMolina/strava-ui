import { NextResponse, type NextRequest } from 'next/server';
import { listActivities, StravaApiError } from '@/lib/strava';
import { upsertActivitiesMany } from '@/lib/db';
import { getValidAccessToken } from '@/lib/auth';

export async function POST(request: NextRequest) {
  const token = await getValidAccessToken();
  if (!token) return NextResponse.json({ error: 'not_authenticated' }, { status: 401 });

  const url = request.nextUrl;
  const maxPagesParam = url.searchParams.get('maxPages');
  const maxPages = maxPagesParam ? Math.max(1, parseInt(maxPagesParam, 10)) : 50;

  let total = 0;
  try {
    for (let page = 1; page <= maxPages; page++) {
      const batch = await listActivities({ accessToken: token.accessToken, page, perPage: 200 });
      if (batch.length === 0) break;
      const withAthlete = batch.map((a) => ({ ...a, athlete: { id: token.athleteId } }));
      upsertActivitiesMany(withAthlete);
      total += batch.length;
      if (batch.length < 200) break;
    }
  } catch (err) {
    if (err instanceof StravaApiError) {
      return NextResponse.json(
        { error: 'strava_api', status: err.status, body: err.body, synced: total },
        { status: 502 },
      );
    }
    throw err;
  }

  return NextResponse.json({ synced: total });
}
