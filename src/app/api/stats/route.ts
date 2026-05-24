import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

type Totals = {
  count: number;
  distance_m: number;
  moving_time_s: number;
  elevation_m: number;
  kudos: number;
};

type RecordActivity = {
  id: number;
  name: string;
  distance_m?: number;
  total_elevation_gain?: number;
  average_speed?: number;
  start_date_local: string;
  sport_type: string;
};

const MOVING_SPORTS = ['Run', 'Ride', 'Walk', 'Hike'];

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const yearParam = sp.get('year');
  const year = yearParam ? parseInt(yearParam, 10) : null;
  const validYear = year && !Number.isNaN(year) ? year : null;

  const db = getDb();

  const whereYear = validYear ? `WHERE strftime('%Y', start_date_local) = @year` : '';
  const params: Record<string, unknown> = validYear ? { year: String(validYear) } : {};

  const totalsRow = db
    .prepare(
      `SELECT
         COUNT(*) AS count,
         COALESCE(SUM(distance), 0) AS distance_m,
         COALESCE(SUM(moving_time), 0) AS moving_time_s,
         COALESCE(SUM(total_elevation_gain), 0) AS elevation_m,
         COALESCE(SUM(kudos_count), 0) AS kudos
       FROM activities ${whereYear}`,
    )
    .get(params) as Totals;

  const longest = db
    .prepare(
      `SELECT id, name, distance AS distance_m, start_date_local, sport_type
       FROM activities ${whereYear}
       ORDER BY distance DESC
       LIMIT 1`,
    )
    .get(params) as RecordActivity | undefined;

  const placeholders = MOVING_SPORTS.map((_, i) => `@s${i}`).join(', ');
  const movingParams = MOVING_SPORTS.reduce<Record<string, unknown>>(
    (acc, sport, i) => ({ ...acc, [`s${i}`]: sport }),
    {},
  );
  const fastestWhere = validYear
    ? `WHERE strftime('%Y', start_date_local) = @year AND sport_type IN (${placeholders}) AND average_speed IS NOT NULL`
    : `WHERE sport_type IN (${placeholders}) AND average_speed IS NOT NULL`;
  const fastest = db
    .prepare(
      `SELECT id, name, average_speed, distance AS distance_m, start_date_local, sport_type
       FROM activities ${fastestWhere}
       ORDER BY average_speed DESC
       LIMIT 1`,
    )
    .get({ ...params, ...movingParams }) as RecordActivity | undefined;

  const biggestClimb = db
    .prepare(
      `SELECT id, name, total_elevation_gain, start_date_local, sport_type
       FROM activities ${whereYear}
       ORDER BY total_elevation_gain DESC
       LIMIT 1`,
    )
    .get(params) as RecordActivity | undefined;

  const bySport = db
    .prepare(
      `SELECT sport_type,
              COUNT(*) AS count,
              COALESCE(SUM(distance), 0) AS distance_m,
              COALESCE(SUM(moving_time), 0) AS moving_time_s
       FROM activities ${whereYear}
       GROUP BY sport_type
       ORDER BY distance_m DESC`,
    )
    .all(params);

  const byMonth = db
    .prepare(
      `SELECT strftime('%Y-%m', start_date_local) AS month,
              COUNT(*) AS count,
              COALESCE(SUM(distance), 0) AS distance_m,
              COALESCE(SUM(moving_time), 0) AS moving_time_s,
              COALESCE(SUM(total_elevation_gain), 0) AS elevation_m
       FROM activities ${whereYear}
       GROUP BY month
       ORDER BY month ASC`,
    )
    .all(params);

  const byWeekday = db
    .prepare(
      `SELECT CAST(strftime('%w', start_date_local) AS INTEGER) AS weekday,
              COUNT(*) AS count,
              COALESCE(SUM(distance), 0) AS distance_m
       FROM activities ${whereYear}
       GROUP BY weekday
       ORDER BY weekday ASC`,
    )
    .all(params);

  const byYear = validYear
    ? []
    : (db
        .prepare(
          `SELECT CAST(strftime('%Y', start_date_local) AS INTEGER) AS year,
                  COUNT(*) AS count,
                  COALESCE(SUM(distance), 0) AS distance_m
           FROM activities
           GROUP BY year
           ORDER BY year ASC`,
        )
        .all() as Array<{ year: number; count: number; distance_m: number }>);

  const byVisibility = db
    .prepare(
      `SELECT visibility, COUNT(*) AS count
       FROM activities ${whereYear}
       GROUP BY visibility
       ORDER BY count DESC`,
    )
    .all(params);

  const yearsRows = db
    .prepare(
      `SELECT DISTINCT CAST(strftime('%Y', start_date_local) AS INTEGER) AS year
       FROM activities
       ORDER BY year ASC`,
    )
    .all() as Array<{ year: number }>;
  const years_available = yearsRows.map((r) => r.year);

  return NextResponse.json({
    totals: totalsRow,
    longest: longest ?? null,
    fastest: fastest ?? null,
    biggest_climb: biggestClimb ?? null,
    by_sport: bySport,
    by_month: byMonth,
    by_weekday: byWeekday,
    by_year: byYear,
    by_visibility: byVisibility,
    years_available,
  });
}
