import Database from 'better-sqlite3';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const DB_PATH = join(process.cwd(), 'data', 'strava.db');

export const GARMIN_SCHEMA = `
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

export function openDb() {
  if (!existsSync(DB_PATH)) {
    throw new Error(`Database not found at ${DB_PATH}. Run the Strava UI at least once first.`);
  }
  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.exec(GARMIN_SCHEMA);
  return db;
}

// Daily upsert uses COALESCE so a missing source (e.g. HRV failed for one date)
// never wipes columns populated by another source.
export function upsertDaily(db, row) {
  db.prepare(
    `INSERT INTO garmin_daily (
       date, steps, floors, intensity_minutes, calories, resting_hr, stress_avg,
       body_battery_high, body_battery_low, hrv_last_night_avg, hrv_status,
       readiness_score, readiness_level, raw_json, updated_at
     ) VALUES (
       @date, @steps, @floors, @intensity_minutes, @calories, @resting_hr, @stress_avg,
       @body_battery_high, @body_battery_low, @hrv_last_night_avg, @hrv_status,
       @readiness_score, @readiness_level, @raw_json, @updated_at
     )
     ON CONFLICT(date) DO UPDATE SET
       steps = COALESCE(excluded.steps, steps),
       floors = COALESCE(excluded.floors, floors),
       intensity_minutes = COALESCE(excluded.intensity_minutes, intensity_minutes),
       calories = COALESCE(excluded.calories, calories),
       resting_hr = COALESCE(excluded.resting_hr, resting_hr),
       stress_avg = COALESCE(excluded.stress_avg, stress_avg),
       body_battery_high = COALESCE(excluded.body_battery_high, body_battery_high),
       body_battery_low = COALESCE(excluded.body_battery_low, body_battery_low),
       hrv_last_night_avg = COALESCE(excluded.hrv_last_night_avg, hrv_last_night_avg),
       hrv_status = COALESCE(excluded.hrv_status, hrv_status),
       readiness_score = COALESCE(excluded.readiness_score, readiness_score),
       readiness_level = COALESCE(excluded.readiness_level, readiness_level),
       raw_json = excluded.raw_json,
       updated_at = excluded.updated_at`,
  ).run(row);
}

export function upsertSleep(db, row) {
  db.prepare(
    `INSERT INTO garmin_sleep (
       date, total_seconds, deep_seconds, light_seconds, rem_seconds, awake_seconds,
       sleep_score, raw_json, updated_at
     ) VALUES (
       @date, @total_seconds, @deep_seconds, @light_seconds, @rem_seconds, @awake_seconds,
       @sleep_score, @raw_json, @updated_at
     )
     ON CONFLICT(date) DO UPDATE SET
       total_seconds = excluded.total_seconds,
       deep_seconds = excluded.deep_seconds,
       light_seconds = excluded.light_seconds,
       rem_seconds = excluded.rem_seconds,
       awake_seconds = excluded.awake_seconds,
       sleep_score = excluded.sleep_score,
       raw_json = excluded.raw_json,
       updated_at = excluded.updated_at`,
  ).run(row);
}

export function upsertVo2max(db, row) {
  db.prepare(
    `INSERT INTO garmin_vo2max (
       date, running_vo2max, cycling_vo2max, raw_json, updated_at
     ) VALUES (
       @date, @running_vo2max, @cycling_vo2max, @raw_json, @updated_at
     )
     ON CONFLICT(date) DO UPDATE SET
       running_vo2max = COALESCE(excluded.running_vo2max, running_vo2max),
       cycling_vo2max = COALESCE(excluded.cycling_vo2max, cycling_vo2max),
       raw_json = excluded.raw_json,
       updated_at = excluded.updated_at`,
  ).run(row);
}
