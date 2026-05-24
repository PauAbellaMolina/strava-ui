import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getCachedStreams } from '@/lib/streams-db';

export const dynamic = 'force-dynamic';

type Split = { km: number; time_s: number; pace_s_per_km: number };

function computeKmSplits(distance: number[], time: number[]): Split[] | null {
  if (!distance.length || distance.length !== time.length) return null;
  const splits: Split[] = [];
  let nextKm = 1;
  let prevTime = 0;
  let prevDist = 0;
  for (let i = 1; i < distance.length; i++) {
    const d = distance[i];
    const t = time[i];
    while (d >= nextKm * 1000) {
      const targetDist = nextKm * 1000;
      const segDist = d - distance[i - 1];
      const segTime = t - time[i - 1];
      const frac = segDist > 0 ? (targetDist - distance[i - 1]) / segDist : 0;
      const tAtKm = time[i - 1] + frac * segTime;
      const splitTime = tAtKm - prevTime;
      splits.push({
        km: nextKm,
        time_s: Math.round(splitTime),
        pace_s_per_km: Math.round(splitTime),
      });
      prevTime = tAtKm;
      prevDist = targetDist;
      nextKm += 1;
    }
  }
  const lastDist = distance[distance.length - 1];
  const lastTime = time[time.length - 1];
  if (lastDist > prevDist + 50) {
    const remainingDist = lastDist - prevDist;
    const remainingTime = lastTime - prevTime;
    const pace = remainingDist > 0 ? (remainingTime * 1000) / remainingDist : 0;
    splits.push({
      km: splits.length + 1,
      time_s: Math.round(remainingTime),
      pace_s_per_km: Math.round(pace),
    });
  }
  return splits;
}

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const numId = Number(id);
  if (!Number.isFinite(numId)) {
    return NextResponse.json({ error: 'invalid id' }, { status: 400 });
  }

  const db = getDb();
  const row = db
    .prepare('SELECT raw_json FROM activities WHERE id = ?')
    .get(numId) as { raw_json: string } | undefined;

  if (!row) {
    return NextResponse.json({ error: 'not found' }, { status: 404 });
  }

  let activity: unknown;
  try {
    activity = JSON.parse(row.raw_json);
  } catch {
    return NextResponse.json({ error: 'corrupt cache' }, { status: 500 });
  }

  const streams = getCachedStreams(numId);
  let splits_km: Split[] | null = null;
  if (streams?.distance && streams.time) {
    splits_km = computeKmSplits(streams.distance, streams.time);
  }

  return NextResponse.json({
    activity,
    splits_km,
    has_streams: !!streams,
  });
}
