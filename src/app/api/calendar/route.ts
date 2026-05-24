import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

type DayRow = {
  date: string;
  count: number;
  distance_m: number;
  moving_time_s: number;
  elevation_m: number;
};

type Totals = {
  count: number;
  distance_m: number;
  moving_time_s: number;
  elevation_m: number;
  active_days: number;
};

export async function GET(request: NextRequest) {
  const db = getDb();
  const sp = request.nextUrl.searchParams;
  const yearParam = sp.get('year');

  const yearsRows = db
    .prepare(
      `SELECT DISTINCT CAST(strftime('%Y', start_date_local) AS INTEGER) AS year
       FROM activities
       ORDER BY year ASC`,
    )
    .all() as Array<{ year: number }>;
  const years_available = yearsRows.map((r) => r.year);

  const parsed = yearParam ? parseInt(yearParam, 10) : NaN;
  const requestedYear = !Number.isNaN(parsed) ? parsed : null;
  const year =
    requestedYear ?? (years_available.length > 0 ? years_available[years_available.length - 1] : new Date().getFullYear());

  const days = db
    .prepare(
      `SELECT date(start_date_local) AS date,
              COUNT(*) AS count,
              COALESCE(SUM(distance), 0) AS distance_m,
              COALESCE(SUM(moving_time), 0) AS moving_time_s,
              COALESCE(SUM(total_elevation_gain), 0) AS elevation_m
       FROM activities
       WHERE strftime('%Y', start_date_local) = @year
       GROUP BY date
       ORDER BY date ASC`,
    )
    .all({ year: String(year) }) as DayRow[];

  const totals: Totals = days.reduce<Totals>(
    (acc, d) => ({
      count: acc.count + d.count,
      distance_m: acc.distance_m + d.distance_m,
      moving_time_s: acc.moving_time_s + d.moving_time_s,
      elevation_m: acc.elevation_m + d.elevation_m,
      active_days: acc.active_days + 1,
    }),
    { count: 0, distance_m: 0, moving_time_s: 0, elevation_m: 0, active_days: 0 },
  );

  return NextResponse.json({ year, days, years_available, totals });
}
