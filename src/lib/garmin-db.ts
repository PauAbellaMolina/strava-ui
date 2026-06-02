import { getDb } from './db';

const GARMIN_SCHEMA = `
CREATE TABLE IF NOT EXISTS garmin_daily (
  date TEXT PRIMARY KEY,
  steps INTEGER,
  floors INTEGER,
  intensity_minutes INTEGER,
  calories INTEGER,
  resting_hr INTEGER,
  stress_avg INTEGER,
  body_battery_high INTEGER,
  body_battery_low INTEGER,
  hrv_last_night_avg INTEGER,
  hrv_status TEXT,
  readiness_score INTEGER,
  readiness_level TEXT,
  raw_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS garmin_sleep (
  date TEXT PRIMARY KEY,
  total_seconds INTEGER,
  deep_seconds INTEGER,
  light_seconds INTEGER,
  rem_seconds INTEGER,
  awake_seconds INTEGER,
  sleep_score INTEGER,
  raw_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS garmin_vo2max (
  date TEXT PRIMARY KEY,
  running_vo2max REAL,
  cycling_vo2max REAL,
  raw_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
`;

let ensured = false;
function ensureGarminSchema() {
  if (ensured) return;
  getDb().exec(GARMIN_SCHEMA);
  ensured = true;
}

export type GarminDaily = {
  date: string;
  steps: number | null;
  floors: number | null;
  intensity_minutes: number | null;
  calories: number | null;
  resting_hr: number | null;
  stress_avg: number | null;
  body_battery_high: number | null;
  body_battery_low: number | null;
  hrv_last_night_avg: number | null;
  hrv_status: string | null;
  readiness_score: number | null;
  readiness_level: string | null;
};

export type GarminSleep = {
  date: string;
  total_seconds: number | null;
  deep_seconds: number | null;
  light_seconds: number | null;
  rem_seconds: number | null;
  awake_seconds: number | null;
  sleep_score: number | null;
};

export type GarminVo2max = {
  date: string;
  running_vo2max: number | null;
  cycling_vo2max: number | null;
};

const DAILY_COLS =
  'date, steps, floors, intensity_minutes, calories, resting_hr, stress_avg, body_battery_high, body_battery_low, hrv_last_night_avg, hrv_status, readiness_score, readiness_level';
const SLEEP_COLS =
  'date, total_seconds, deep_seconds, light_seconds, rem_seconds, awake_seconds, sleep_score';
const VO2_COLS = 'date, running_vo2max, cycling_vo2max';

export function getDailyRange(from: string, to: string): GarminDaily[] {
  ensureGarminSchema();
  return getDb()
    .prepare(
      `SELECT ${DAILY_COLS} FROM garmin_daily WHERE date >= @from AND date <= @to ORDER BY date ASC`,
    )
    .all({ from, to }) as GarminDaily[];
}

export function getSleepRange(from: string, to: string): GarminSleep[] {
  ensureGarminSchema();
  return getDb()
    .prepare(
      `SELECT ${SLEEP_COLS} FROM garmin_sleep WHERE date >= @from AND date <= @to ORDER BY date ASC`,
    )
    .all({ from, to }) as GarminSleep[];
}

export function getVo2maxHistory(): GarminVo2max[] {
  ensureGarminSchema();
  return getDb()
    .prepare(`SELECT ${VO2_COLS} FROM garmin_vo2max ORDER BY date ASC`)
    .all() as GarminVo2max[];
}

export function getLatestDaily(): GarminDaily | null {
  ensureGarminSchema();
  const row = getDb()
    .prepare(`SELECT ${DAILY_COLS} FROM garmin_daily ORDER BY date DESC LIMIT 1`)
    .get() as GarminDaily | undefined;
  return row ?? null;
}

export function getLatestSleep(): GarminSleep | null {
  ensureGarminSchema();
  const row = getDb()
    .prepare(`SELECT ${SLEEP_COLS} FROM garmin_sleep ORDER BY date DESC LIMIT 1`)
    .get() as GarminSleep | undefined;
  return row ?? null;
}

export function getLatestVo2max(): GarminVo2max | null {
  ensureGarminSchema();
  const row = getDb()
    .prepare(`SELECT ${VO2_COLS} FROM garmin_vo2max ORDER BY date DESC LIMIT 1`)
    .get() as GarminVo2max | undefined;
  return row ?? null;
}

export function getLastSyncedAt(): number | null {
  ensureGarminSchema();
  const row = getDb()
    .prepare(
      `SELECT MAX(m) AS m FROM (
         SELECT MAX(updated_at) AS m FROM garmin_daily
         UNION ALL SELECT MAX(updated_at) FROM garmin_sleep
         UNION ALL SELECT MAX(updated_at) FROM garmin_vo2max
       )`,
    )
    .get() as { m: number | null };
  return row?.m ?? null;
}
