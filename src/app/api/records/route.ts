import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

type PaceRecord = {
  sport_type: string;
  distance_km: number;
  activity_id: number;
  name: string;
  moving_time_s: number;
  distance_m: number;
  start_date_local: string;
  pace_s_per_km: number;
};

type Streak = { days: number; start: string; end: string };

type SportStreak = {
  sport_type: string;
  longest_days: number;
  start: string;
  end: string;
};

type WindowRecord = {
  start?: string;
  end?: string;
  month?: string;
  year?: number;
  distance_m: number;
  count: number;
  moving_time_s: number;
};

type SingleRecord = {
  id: number;
  name: string;
  sport_type: string;
  start_date_local: string;
  distance_m?: number;
  moving_time_s?: number;
  total_elevation_gain?: number;
  kudos_count?: number;
} | null;

type Milestone = {
  label: string;
  distance_m: number;
  crossed_on: string;
};

const PACE_SPORTS = ['Run', 'Ride', 'Walk', 'Hike'];
const PACE_BRACKETS_M = [
  { km: 1, m: 1000 },
  { km: 5, m: 5000 },
  { km: 10, m: 10000 },
  { km: 21.1, m: 21097.5 },
  { km: 42.2, m: 42195 },
];
const MILESTONE_KM = [1000, 5000, 10000, 25000, 50000, 100000, 250000];

function dateFromYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function addDays(d: Date, n: number): Date {
  const c = new Date(d.getTime());
  c.setUTCDate(c.getUTCDate() + n);
  return c;
}

function ymdOf(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function mondayOf(dateStr: string): Date {
  const d = dateFromYmd(dateStr);
  const dow = d.getUTCDay();
  const offset = dow === 0 ? -6 : 1 - dow;
  return addDays(d, offset);
}

function computeStreaks(dates: string[]): { longest: Streak; current: Streak } {
  if (dates.length === 0) {
    return {
      longest: { days: 0, start: '', end: '' },
      current: { days: 0, start: '', end: '' },
    };
  }
  const unique = Array.from(new Set(dates)).sort();
  let bestLen = 1;
  let bestStart = unique[0];
  let bestEnd = unique[0];
  let curLen = 1;
  let curStart = unique[0];
  for (let i = 1; i < unique.length; i++) {
    const prev = dateFromYmd(unique[i - 1]);
    const cur = dateFromYmd(unique[i]);
    const gap = Math.round((cur.getTime() - prev.getTime()) / 86400000);
    if (gap === 1) {
      curLen++;
    } else {
      curLen = 1;
      curStart = unique[i];
    }
    if (curLen > bestLen) {
      bestLen = curLen;
      bestStart = curStart;
      bestEnd = unique[i];
    }
  }

  const today = ymdOf(new Date());
  const yesterday = ymdOf(addDays(new Date(), -1));
  const last = unique[unique.length - 1];
  let current: Streak = { days: 0, start: '', end: '' };
  if (last === today || last === yesterday) {
    let len = 1;
    let start = last;
    for (let i = unique.length - 2; i >= 0; i--) {
      const next = dateFromYmd(unique[i + 1]);
      const cur = dateFromYmd(unique[i]);
      const gap = Math.round((next.getTime() - cur.getTime()) / 86400000);
      if (gap === 1) {
        len++;
        start = unique[i];
      } else {
        break;
      }
    }
    current = { days: len, start, end: last };
  }

  return {
    longest: { days: bestLen, start: bestStart, end: bestEnd },
    current,
  };
}

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const yearParam = sp.get('year');
  const year = yearParam ? parseInt(yearParam, 10) : null;
  const validYear = year && !Number.isNaN(year) ? year : null;

  const db = getDb();

  const yearsRows = db
    .prepare(
      `SELECT DISTINCT CAST(strftime('%Y', start_date_local) AS INTEGER) AS year
       FROM activities
       ORDER BY year DESC`,
    )
    .all() as Array<{ year: number }>;
  const years_available = yearsRows.map((r) => r.year);

  const whereYear = validYear ? `WHERE strftime('%Y', start_date_local) = @year` : '';
  const params: Record<string, unknown> = validYear ? { year: String(validYear) } : {};

  const pace_records: PaceRecord[] = [];
  for (const sport of PACE_SPORTS) {
    for (const bracket of PACE_BRACKETS_M) {
      const where = validYear
        ? `WHERE strftime('%Y', start_date_local) = @year AND sport_type = @sport AND distance >= @minDist AND moving_time > 0`
        : `WHERE sport_type = @sport AND distance >= @minDist AND moving_time > 0`;
      const row = db
        .prepare(
          `SELECT id, name, moving_time, distance, start_date_local, sport_type,
                  (moving_time * 1.0 / (distance / 1000.0)) AS pace_s_per_km
           FROM activities ${where}
           ORDER BY pace_s_per_km ASC
           LIMIT 1`,
        )
        .get({
          ...(validYear ? { year: String(validYear) } : {}),
          sport,
          minDist: bracket.m,
        }) as
        | {
            id: number;
            name: string;
            moving_time: number;
            distance: number;
            start_date_local: string;
            sport_type: string;
            pace_s_per_km: number;
          }
        | undefined;
      if (!row) continue;
      pace_records.push({
        sport_type: row.sport_type,
        distance_km: bracket.km,
        activity_id: row.id,
        name: row.name,
        moving_time_s: row.moving_time,
        distance_m: row.distance,
        start_date_local: row.start_date_local,
        pace_s_per_km: row.pace_s_per_km,
      });
    }
  }

  const allDatesRows = db
    .prepare(
      `SELECT DISTINCT date(start_date_local) AS d, sport_type
       FROM activities
       ORDER BY d ASC`,
    )
    .all() as Array<{ d: string; sport_type: string }>;

  const yearDatesRows = validYear
    ? (db
        .prepare(
          `SELECT DISTINCT date(start_date_local) AS d, sport_type
           FROM activities
           WHERE strftime('%Y', start_date_local) = @year
           ORDER BY d ASC`,
        )
        .all(params) as Array<{ d: string; sport_type: string }>)
    : allDatesRows;

  const allDates = allDatesRows.map((r) => r.d);
  const yearDates = yearDatesRows.map((r) => r.d);

  const longestSource = validYear ? yearDates : allDates;
  const { longest: streak_longest } = computeStreaks(longestSource);
  const { current: streak_current } = computeStreaks(allDates);

  const sportSet = new Set(yearDatesRows.map((r) => r.sport_type));
  const streak_by_sport: SportStreak[] = [];
  for (const sport of sportSet) {
    const dates = yearDatesRows.filter((r) => r.sport_type === sport).map((r) => r.d);
    const { longest } = computeStreaks(dates);
    if (longest.days > 0) {
      streak_by_sport.push({
        sport_type: sport,
        longest_days: longest.days,
        start: longest.start,
        end: longest.end,
      });
    }
  }
  streak_by_sport.sort((a, b) => b.longest_days - a.longest_days);

  const weekRows = db
    .prepare(
      `SELECT date(start_date_local) AS d,
              SUM(distance) AS distance_m,
              COUNT(*) AS count,
              SUM(moving_time) AS moving_time_s
       FROM activities ${whereYear}
       GROUP BY d
       ORDER BY d ASC`,
    )
    .all(params) as Array<{ d: string; distance_m: number; count: number; moving_time_s: number }>;

  const weekMap = new Map<
    string,
    { start: string; end: string; distance_m: number; count: number; moving_time_s: number }
  >();
  for (const row of weekRows) {
    const monday = mondayOf(row.d);
    const sunday = addDays(monday, 6);
    const key = ymdOf(monday);
    const existing = weekMap.get(key);
    if (existing) {
      existing.distance_m += row.distance_m;
      existing.count += row.count;
      existing.moving_time_s += row.moving_time_s;
    } else {
      weekMap.set(key, {
        start: key,
        end: ymdOf(sunday),
        distance_m: row.distance_m,
        count: row.count,
        moving_time_s: row.moving_time_s,
      });
    }
  }
  let biggest_week: WindowRecord = {
    start: '',
    end: '',
    distance_m: 0,
    count: 0,
    moving_time_s: 0,
  };
  for (const w of weekMap.values()) {
    if (w.distance_m > biggest_week.distance_m) biggest_week = w;
  }

  const monthRow = db
    .prepare(
      `SELECT strftime('%Y-%m', start_date_local) AS month,
              SUM(distance) AS distance_m,
              COUNT(*) AS count,
              SUM(moving_time) AS moving_time_s
       FROM activities ${whereYear}
       GROUP BY month
       ORDER BY distance_m DESC
       LIMIT 1`,
    )
    .get(params) as
    | { month: string; distance_m: number; count: number; moving_time_s: number }
    | undefined;
  const biggest_month: WindowRecord = monthRow
    ? {
        month: monthRow.month,
        distance_m: monthRow.distance_m,
        count: monthRow.count,
        moving_time_s: monthRow.moving_time_s,
      }
    : { month: '', distance_m: 0, count: 0, moving_time_s: 0 };

  const yearRow = db
    .prepare(
      `SELECT CAST(strftime('%Y', start_date_local) AS INTEGER) AS year,
              SUM(distance) AS distance_m,
              COUNT(*) AS count,
              SUM(moving_time) AS moving_time_s
       FROM activities ${whereYear}
       GROUP BY year
       ORDER BY distance_m DESC
       LIMIT 1`,
    )
    .get(params) as
    | { year: number; distance_m: number; count: number; moving_time_s: number }
    | undefined;
  const biggest_year: WindowRecord = yearRow
    ? {
        year: yearRow.year,
        distance_m: yearRow.distance_m,
        count: yearRow.count,
        moving_time_s: yearRow.moving_time_s,
      }
    : { year: 0, distance_m: 0, count: 0, moving_time_s: 0 };

  const longest_distance = (db
    .prepare(
      `SELECT id, name, distance AS distance_m, sport_type, start_date_local
       FROM activities ${whereYear}
       ORDER BY distance DESC
       LIMIT 1`,
    )
    .get(params) ?? null) as SingleRecord;

  const longest_time = (db
    .prepare(
      `SELECT id, name, moving_time AS moving_time_s, sport_type, start_date_local
       FROM activities ${whereYear}
       ORDER BY moving_time DESC
       LIMIT 1`,
    )
    .get(params) ?? null) as SingleRecord;

  const biggest_elevation = (db
    .prepare(
      `SELECT id, name, total_elevation_gain, sport_type, start_date_local
       FROM activities ${whereYear}
       ORDER BY total_elevation_gain DESC
       LIMIT 1`,
    )
    .get(params) ?? null) as SingleRecord;

  const highest_kudos = (db
    .prepare(
      `SELECT id, name, kudos_count, sport_type, start_date_local
       FROM activities ${whereYear}
       ORDER BY kudos_count DESC
       LIMIT 1`,
    )
    .get(params) ?? null) as SingleRecord;

  const cumRows = db
    .prepare(
      `SELECT date(start_date_local) AS d, distance
       FROM activities
       WHERE distance > 0
       ORDER BY start_date_local ASC`,
    )
    .all() as Array<{ d: string; distance: number }>;
  const milestones: Milestone[] = [];
  const targets = MILESTONE_KM.map((km) => km * 1000);
  let cum = 0;
  let nextIdx = 0;
  for (const r of cumRows) {
    cum += r.distance;
    while (nextIdx < targets.length && cum >= targets[nextIdx]) {
      const km = MILESTONE_KM[nextIdx];
      milestones.push({
        label: `${km.toLocaleString('en-US')} km`,
        distance_m: targets[nextIdx],
        crossed_on: r.d,
      });
      nextIdx++;
    }
    if (nextIdx >= targets.length) break;
  }

  return NextResponse.json({
    year: validYear ?? 'all',
    years_available,
    pace_records,
    streak_current,
    streak_longest,
    streak_by_sport,
    biggest_week,
    biggest_month,
    biggest_year,
    longest_distance,
    longest_time,
    biggest_elevation,
    highest_kudos,
    milestones,
  });
}
