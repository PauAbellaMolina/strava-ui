import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

type ActivityRow = {
  id: number;
  name: string;
  sport_type: string;
  distance_m: number;
  moving_time_s: number;
  total_elevation_gain: number;
  start_date_local: string;
};

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const date = sp.get('date');
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: 'Invalid or missing date' }, { status: 400 });
  }

  const db = getDb();
  const activities = db
    .prepare(
      `SELECT id, name, sport_type,
              distance AS distance_m,
              moving_time AS moving_time_s,
              total_elevation_gain,
              start_date_local
       FROM activities
       WHERE date(start_date_local) = @date
       ORDER BY start_date_local ASC`,
    )
    .all({ date }) as ActivityRow[];

  return NextResponse.json({ date, activities });
}
