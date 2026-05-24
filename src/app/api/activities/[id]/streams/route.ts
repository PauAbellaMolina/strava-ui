import { NextResponse } from 'next/server';
import { getValidAccessToken } from '@/lib/auth';
import { fetchActivityStreams, StravaApiError } from '@/lib/strava';
import { getCachedStreams, saveCachedStreams } from '@/lib/streams-db';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const numId = Number(id);
  if (!Number.isFinite(numId)) {
    return NextResponse.json({ error: 'invalid id' }, { status: 400 });
  }

  const cached = getCachedStreams(numId);
  if (cached) {
    return NextResponse.json({ streams: cached });
  }

  const token = await getValidAccessToken();
  if (!token) {
    return NextResponse.json({ error: 'not connected' }, { status: 401 });
  }

  try {
    const streams = await fetchActivityStreams({
      accessToken: token.accessToken,
      id: numId,
    });
    saveCachedStreams(numId, streams);
    return NextResponse.json({ streams });
  } catch (err) {
    if (err instanceof StravaApiError) {
      return NextResponse.json(
        { error: 'strava api error', status: err.status, body: err.body },
        { status: 502 },
      );
    }
    return NextResponse.json(
      { error: 'unknown error', message: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
