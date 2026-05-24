import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

const MOVING_SPORTS = ['Run', 'Ride', 'Walk', 'Hike', 'VirtualRide', 'VirtualRun', 'TrailRun'];

type Totals = {
  count: number;
  distance_m: number;
  moving_time_s: number;
  elevation_m: number;
  kudos: number;
  active_days: number;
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

export async function GET(request: NextRequest) {
  const db = getDb();

  const yearsRows = db
    .prepare(
      `SELECT DISTINCT CAST(strftime('%Y', start_date_local) AS INTEGER) AS year
       FROM activities
       ORDER BY year ASC`,
    )
    .all() as Array<{ year: number }>;
  const years_available = yearsRows.map((r) => r.year);

  if (years_available.length === 0) {
    return NextResponse.json({
      year: new Date().getFullYear(),
      years_available: [],
      totals: { count: 0, distance_m: 0, moving_time_s: 0, elevation_m: 0, kudos: 0, active_days: 0 },
      favorite_sport: null,
      sport_breakdown: [],
      longest_activity: null,
      biggest_climb: null,
      fastest_activity: null,
      longest_streak: { days: 0, start: '', end: '' },
      biggest_week: { start: '', end: '', distance_m: 0, count: 0 },
      biggest_month: { month: '', distance_m: 0, count: 0 },
      favorite_hour: { hour: 0, count: 0 },
      favorite_weekday: { weekday: 0, count: 0 },
      most_kudoed: null,
      top_locations: [],
      comparison_prev_year: null,
    });
  }

  const sp = request.nextUrl.searchParams;
  const yearParam = sp.get('year');
  const parsedYear = yearParam ? parseInt(yearParam, 10) : NaN;
  const year =
    !Number.isNaN(parsedYear) && years_available.includes(parsedYear)
      ? parsedYear
      : years_available[years_available.length - 1];

  const params = { year: String(year) };

  const totalsRow = db
    .prepare(
      `SELECT
         COUNT(*) AS count,
         COALESCE(SUM(distance), 0) AS distance_m,
         COALESCE(SUM(moving_time), 0) AS moving_time_s,
         COALESCE(SUM(total_elevation_gain), 0) AS elevation_m,
         COALESCE(SUM(kudos_count), 0) AS kudos,
         COUNT(DISTINCT date(start_date_local)) AS active_days
       FROM activities
       WHERE strftime('%Y', start_date_local) = @year`,
    )
    .get(params) as Totals;

  const sport_breakdown = db
    .prepare(
      `SELECT sport_type,
              COUNT(*) AS count,
              COALESCE(SUM(distance), 0) AS distance_m
       FROM activities
       WHERE strftime('%Y', start_date_local) = @year
       GROUP BY sport_type
       ORDER BY distance_m DESC`,
    )
    .all(params) as Array<{ sport_type: string; count: number; distance_m: number }>;

  const favoriteSportRow = db
    .prepare(
      `SELECT sport_type,
              COUNT(*) AS count,
              COALESCE(SUM(distance), 0) AS distance_m
       FROM activities
       WHERE strftime('%Y', start_date_local) = @year
       GROUP BY sport_type
       ORDER BY count DESC, distance_m DESC
       LIMIT 1`,
    )
    .get(params) as { sport_type: string; count: number; distance_m: number } | undefined;

  const longest = db
    .prepare(
      `SELECT id, name, distance AS distance_m, start_date_local, sport_type
       FROM activities
       WHERE strftime('%Y', start_date_local) = @year
       ORDER BY distance DESC
       LIMIT 1`,
    )
    .get(params) as RecordActivity | undefined;

  const biggestClimb = db
    .prepare(
      `SELECT id, name, total_elevation_gain, start_date_local, sport_type
       FROM activities
       WHERE strftime('%Y', start_date_local) = @year
       ORDER BY total_elevation_gain DESC
       LIMIT 1`,
    )
    .get(params) as RecordActivity | undefined;

  const placeholders = MOVING_SPORTS.map((_, i) => `@s${i}`).join(', ');
  const movingParams = MOVING_SPORTS.reduce<Record<string, unknown>>(
    (acc, sport, i) => ({ ...acc, [`s${i}`]: sport }),
    {},
  );
  const fastestRow = db
    .prepare(
      `SELECT id, name, distance AS distance_m, moving_time, start_date_local, sport_type
       FROM activities
       WHERE strftime('%Y', start_date_local) = @year
         AND sport_type IN (${placeholders})
         AND moving_time > 0
         AND distance >= 3000
       ORDER BY (distance * 1.0 / moving_time) DESC
       LIMIT 1`,
    )
    .get({ ...params, ...movingParams }) as
    | {
        id: number;
        name: string;
        distance_m: number;
        moving_time: number;
        start_date_local: string;
        sport_type: string;
      }
    | undefined;

  const fastest_activity = fastestRow
    ? {
        id: fastestRow.id,
        name: fastestRow.name,
        average_speed: fastestRow.distance_m / fastestRow.moving_time,
        start_date_local: fastestRow.start_date_local,
        sport_type: fastestRow.sport_type,
      }
    : null;

  const distinctDays = db
    .prepare(
      `SELECT DISTINCT date(start_date_local) AS d
       FROM activities
       WHERE strftime('%Y', start_date_local) = @year
       ORDER BY d ASC`,
    )
    .all(params) as Array<{ d: string }>;

  const longest_streak = computeLongestStreak(distinctDays.map((r) => r.d));

  const dailyRows = db
    .prepare(
      `SELECT date(start_date_local) AS d,
              COUNT(*) AS count,
              COALESCE(SUM(distance), 0) AS distance_m
       FROM activities
       WHERE strftime('%Y', start_date_local) = @year
       GROUP BY d
       ORDER BY d ASC`,
    )
    .all(params) as Array<{ d: string; count: number; distance_m: number }>;

  const biggest_week = computeBiggestWeek(dailyRows, year);

  const biggestMonthRow = db
    .prepare(
      `SELECT strftime('%Y-%m', start_date_local) AS month,
              COUNT(*) AS count,
              COALESCE(SUM(distance), 0) AS distance_m
       FROM activities
       WHERE strftime('%Y', start_date_local) = @year
       GROUP BY month
       ORDER BY distance_m DESC
       LIMIT 1`,
    )
    .get(params) as { month: string; count: number; distance_m: number } | undefined;

  const favoriteHourRow = db
    .prepare(
      `SELECT CAST(strftime('%H', start_date_local) AS INTEGER) AS hour,
              COUNT(*) AS count
       FROM activities
       WHERE strftime('%Y', start_date_local) = @year
       GROUP BY hour
       ORDER BY count DESC
       LIMIT 1`,
    )
    .get(params) as { hour: number; count: number } | undefined;

  const favoriteWeekdayRow = db
    .prepare(
      `SELECT CAST(strftime('%w', start_date_local) AS INTEGER) AS weekday,
              COUNT(*) AS count
       FROM activities
       WHERE strftime('%Y', start_date_local) = @year
       GROUP BY weekday
       ORDER BY count DESC
       LIMIT 1`,
    )
    .get(params) as { weekday: number; count: number } | undefined;

  const mostKudoed = db
    .prepare(
      `SELECT id, name, kudos_count, start_date_local
       FROM activities
       WHERE strftime('%Y', start_date_local) = @year
         AND kudos_count IS NOT NULL
       ORDER BY kudos_count DESC
       LIMIT 1`,
    )
    .get(params) as
    | { id: number; name: string; kudos_count: number; start_date_local: string }
    | undefined;

  const top_locations = db
    .prepare(
      `SELECT COALESCE(NULLIF(location_city, ''), NULLIF(location_country, '')) AS location,
              COUNT(*) AS count
       FROM activities
       WHERE strftime('%Y', start_date_local) = @year
         AND COALESCE(NULLIF(location_city, ''), NULLIF(location_country, '')) IS NOT NULL
       GROUP BY location
       ORDER BY count DESC
       LIMIT 5`,
    )
    .all(params) as Array<{ location: string; count: number }>;

  const prevYear = year - 1;
  let comparison_prev_year: { distance_m_delta: number; count_delta: number } | null = null;
  if (years_available.includes(prevYear)) {
    const prev = db
      .prepare(
        `SELECT COUNT(*) AS count,
                COALESCE(SUM(distance), 0) AS distance_m
         FROM activities
         WHERE strftime('%Y', start_date_local) = @year`,
      )
      .get({ year: String(prevYear) }) as { count: number; distance_m: number };
    comparison_prev_year = {
      distance_m_delta: totalsRow.distance_m - prev.distance_m,
      count_delta: totalsRow.count - prev.count,
    };
  }

  return NextResponse.json({
    year,
    years_available,
    totals: totalsRow,
    favorite_sport: favoriteSportRow ?? null,
    sport_breakdown,
    longest_activity: longest ?? null,
    biggest_climb: biggestClimb ?? null,
    fastest_activity,
    longest_streak,
    biggest_week,
    biggest_month: biggestMonthRow ?? { month: '', distance_m: 0, count: 0 },
    favorite_hour: favoriteHourRow ?? { hour: 0, count: 0 },
    favorite_weekday: favoriteWeekdayRow ?? { weekday: 0, count: 0 },
    most_kudoed: mostKudoed ?? null,
    top_locations,
    comparison_prev_year,
  });
}

function computeLongestStreak(days: string[]): { days: number; start: string; end: string } {
  if (days.length === 0) return { days: 0, start: '', end: '' };
  let bestLen = 1;
  let bestStart = days[0];
  let bestEnd = days[0];
  let curLen = 1;
  let curStart = days[0];
  for (let i = 1; i < days.length; i++) {
    const prev = new Date(days[i - 1] + 'T00:00:00Z').getTime();
    const cur = new Date(days[i] + 'T00:00:00Z').getTime();
    const diffDays = Math.round((cur - prev) / 86400000);
    if (diffDays === 1) {
      curLen += 1;
    } else {
      curLen = 1;
      curStart = days[i];
    }
    if (curLen > bestLen) {
      bestLen = curLen;
      bestStart = curStart;
      bestEnd = days[i];
    }
  }
  return { days: bestLen, start: bestStart, end: bestEnd };
}

function computeBiggestWeek(
  daily: Array<{ d: string; count: number; distance_m: number }>,
  year: number,
): { start: string; end: string; distance_m: number; count: number } {
  if (daily.length === 0) return { start: '', end: '', distance_m: 0, count: 0 };
  const map = new Map<string, { count: number; distance_m: number }>();
  for (const row of daily) map.set(row.d, { count: row.count, distance_m: row.distance_m });

  const start = new Date(Date.UTC(year, 0, 1));
  const end = new Date(Date.UTC(year, 11, 31));
  let best = { start: '', end: '', distance_m: 0, count: 0 };

  for (let t = start.getTime(); t <= end.getTime(); t += 86400000) {
    let sumDist = 0;
    let sumCount = 0;
    for (let i = 0; i < 7; i++) {
      const dt = new Date(t + i * 86400000);
      const iso = dt.toISOString().slice(0, 10);
      const row = map.get(iso);
      if (row) {
        sumDist += row.distance_m;
        sumCount += row.count;
      }
    }
    if (sumDist > best.distance_m) {
      const startIso = new Date(t).toISOString().slice(0, 10);
      const endIso = new Date(t + 6 * 86400000).toISOString().slice(0, 10);
      best = { start: startIso, end: endIso, distance_m: sumDist, count: sumCount };
    }
  }
  return best;
}
