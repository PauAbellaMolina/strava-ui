import { NextResponse, type NextRequest } from 'next/server';
import {
  getDailyRange,
  getSleepRange,
  getVo2maxHistory,
  getLatestDaily,
  getLatestSleep,
  getLatestVo2max,
  getLastSyncedAt,
} from '@/lib/garmin-db';

export const dynamic = 'force-dynamic';

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

export async function GET(request: NextRequest) {
  const daysParam = request.nextUrl.searchParams.get('days');
  const parsed = daysParam ? parseInt(daysParam, 10) : 90;
  const days = !Number.isNaN(parsed) && parsed > 0 && parsed <= 1095 ? parsed : 90;

  const to = new Date();
  to.setUTCHours(0, 0, 0, 0);
  const toIso = to.toISOString().slice(0, 10);
  const fromIso = isoDaysAgo(days);

  return NextResponse.json({
    range: { from: fromIso, to: toIso, days },
    daily: getDailyRange(fromIso, toIso),
    sleep: getSleepRange(fromIso, toIso),
    vo2max: getVo2maxHistory(),
    latest: {
      daily: getLatestDaily(),
      sleep: getLatestSleep(),
      vo2max: getLatestVo2max(),
    },
    last_synced_at: getLastSyncedAt(),
  });
}
