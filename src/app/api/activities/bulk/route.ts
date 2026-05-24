import { NextResponse, type NextRequest } from 'next/server';
import { updateActivity, StravaApiError, type Visibility } from '@/lib/strava';
import { upsertActivity } from '@/lib/db';
import { getValidAccessToken } from '@/lib/auth';

type Updates = Partial<{
  name: string;
  description: string;
  type: string;
  sport_type: string;
  commute: boolean;
  trainer: boolean;
  hide_from_home: boolean;
  visibility: Visibility;
}>;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function POST(request: NextRequest) {
  const token = await getValidAccessToken();
  if (!token) return NextResponse.json({ error: 'not_authenticated' }, { status: 401 });

  const body = (await request.json()) as { ids: number[]; updates: Updates };
  if (!Array.isArray(body.ids) || body.ids.length === 0) {
    return NextResponse.json({ error: 'no_ids' }, { status: 400 });
  }
  if (!body.updates || Object.keys(body.updates).length === 0) {
    return NextResponse.json({ error: 'no_updates' }, { status: 400 });
  }

  const results: { id: number; ok: boolean; error?: unknown }[] = [];
  for (const id of body.ids) {
    try {
      const updated = await updateActivity({
        accessToken: token.accessToken,
        id,
        updates: body.updates,
      });
      upsertActivity({ ...updated, athlete: { id: token.athleteId } });
      results.push({ id, ok: true });
    } catch (err) {
      const error =
        err instanceof StravaApiError ? { status: err.status, body: err.body } : { message: String(err) };
      results.push({ id, ok: false, error });
    }
    await sleep(150);
  }

  const succeeded = results.filter((r) => r.ok).length;
  return NextResponse.json({ succeeded, failed: results.length - succeeded, results });
}
