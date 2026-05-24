import Database from 'better-sqlite3';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const DB_DIR = join(process.cwd(), 'data');
const DB_PATH = join(DB_DIR, 'strava.db');

if (!existsSync(DB_DIR)) mkdirSync(DB_DIR, { recursive: true });

type Tokens = {
  athlete_id: number;
  access_token: string;
  refresh_token: string;
  expires_at: number;
  username: string | null;
  firstname: string | null;
  lastname: string | null;
};

export type CachedActivity = {
  id: number;
  athlete_id: number;
  name: string;
  type: string;
  sport_type: string;
  start_date: string;
  start_date_local: string;
  distance: number;
  moving_time: number;
  elapsed_time: number;
  total_elevation_gain: number;
  visibility: string;
  private: boolean;
  commute: boolean;
  trainer: boolean;
  manual: boolean;
  description: string | null;
  location_city: string | null;
  location_state: string | null;
  location_country: string | null;
  average_speed: number | null;
  max_speed: number | null;
  kudos_count: number | null;
  comment_count: number | null;
  photo_count: number | null;
  map_polyline: string | null;
  raw_json: string;
  updated_at: number;
};

type ActivityRow = Omit<
  CachedActivity,
  'private' | 'commute' | 'trainer' | 'manual'
> & {
  private: number;
  commute: number;
  trainer: number;
  manual: number;
};

const SCHEMA = `
CREATE TABLE IF NOT EXISTS tokens (
  athlete_id INTEGER PRIMARY KEY,
  access_token TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  username TEXT,
  firstname TEXT,
  lastname TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS activities (
  id INTEGER PRIMARY KEY,
  athlete_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  sport_type TEXT NOT NULL,
  start_date TEXT NOT NULL,
  start_date_local TEXT NOT NULL,
  distance REAL NOT NULL,
  moving_time INTEGER NOT NULL,
  elapsed_time INTEGER NOT NULL,
  total_elevation_gain REAL NOT NULL,
  visibility TEXT NOT NULL,
  private INTEGER NOT NULL,
  commute INTEGER NOT NULL,
  trainer INTEGER NOT NULL,
  manual INTEGER NOT NULL,
  description TEXT,
  location_city TEXT,
  location_state TEXT,
  location_country TEXT,
  average_speed REAL,
  max_speed REAL,
  kudos_count INTEGER,
  comment_count INTEGER,
  photo_count INTEGER,
  map_polyline TEXT,
  raw_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_activities_start_date ON activities(start_date DESC);
CREATE INDEX IF NOT EXISTS idx_activities_type ON activities(type);
CREATE INDEX IF NOT EXISTS idx_activities_visibility ON activities(visibility);
`;

type GlobalWithDb = typeof globalThis & { __stravaDb?: Database.Database };
const g = globalThis as GlobalWithDb;

export function getDb(): Database.Database {
  if (g.__stravaDb) return g.__stravaDb;
  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.exec(SCHEMA);
  g.__stravaDb = db;
  return db;
}

export function saveTokens(t: Tokens): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO tokens (athlete_id, access_token, refresh_token, expires_at, username, firstname, lastname, updated_at)
     VALUES (@athlete_id, @access_token, @refresh_token, @expires_at, @username, @firstname, @lastname, @updated_at)
     ON CONFLICT(athlete_id) DO UPDATE SET
       access_token = excluded.access_token,
       refresh_token = excluded.refresh_token,
       expires_at = excluded.expires_at,
       username = excluded.username,
       firstname = excluded.firstname,
       lastname = excluded.lastname,
       updated_at = excluded.updated_at`,
  ).run({ ...t, updated_at: Date.now() });
}

export function getTokens(): Tokens | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT athlete_id, access_token, refresh_token, expires_at, username, firstname, lastname
       FROM tokens LIMIT 1`,
    )
    .get() as Tokens | undefined;
  return row ?? null;
}

const toBit = (v: unknown): number => (v ? 1 : 0);

const buildUpsertActivityStmt = (db: Database.Database) =>
  db.prepare(
    `INSERT INTO activities (
       id, athlete_id, name, type, sport_type, start_date, start_date_local,
       distance, moving_time, elapsed_time, total_elevation_gain, visibility,
       private, commute, trainer, manual, description, location_city,
       location_state, location_country, average_speed, max_speed, kudos_count,
       comment_count, photo_count, map_polyline, raw_json, updated_at
     ) VALUES (
       @id, @athlete_id, @name, @type, @sport_type, @start_date, @start_date_local,
       @distance, @moving_time, @elapsed_time, @total_elevation_gain, @visibility,
       @private, @commute, @trainer, @manual, @description, @location_city,
       @location_state, @location_country, @average_speed, @max_speed, @kudos_count,
       @comment_count, @photo_count, @map_polyline, @raw_json, @updated_at
     )
     ON CONFLICT(id) DO UPDATE SET
       athlete_id = excluded.athlete_id,
       name = excluded.name,
       type = excluded.type,
       sport_type = excluded.sport_type,
       start_date = excluded.start_date,
       start_date_local = excluded.start_date_local,
       distance = excluded.distance,
       moving_time = excluded.moving_time,
       elapsed_time = excluded.elapsed_time,
       total_elevation_gain = excluded.total_elevation_gain,
       visibility = excluded.visibility,
       private = excluded.private,
       commute = excluded.commute,
       trainer = excluded.trainer,
       manual = excluded.manual,
       description = excluded.description,
       location_city = excluded.location_city,
       location_state = excluded.location_state,
       location_country = excluded.location_country,
       average_speed = excluded.average_speed,
       max_speed = excluded.max_speed,
       kudos_count = excluded.kudos_count,
       comment_count = excluded.comment_count,
       photo_count = excluded.photo_count,
       map_polyline = excluded.map_polyline,
       raw_json = excluded.raw_json,
       updated_at = excluded.updated_at`,
  );

function toRow(activity: any): ActivityRow {
  return {
    id: activity.id,
    athlete_id: activity.athlete?.id,
    name: activity.name,
    type: activity.type,
    sport_type: activity.sport_type,
    start_date: activity.start_date,
    start_date_local: activity.start_date_local,
    distance: activity.distance,
    moving_time: activity.moving_time,
    elapsed_time: activity.elapsed_time,
    total_elevation_gain: activity.total_elevation_gain,
    visibility: activity.visibility,
    private: toBit(activity.private),
    commute: toBit(activity.commute),
    trainer: toBit(activity.trainer),
    manual: toBit(activity.manual),
    description: activity.description ?? null,
    location_city: activity.location_city ?? null,
    location_state: activity.location_state ?? null,
    location_country: activity.location_country ?? null,
    average_speed: activity.average_speed ?? null,
    max_speed: activity.max_speed ?? null,
    kudos_count: activity.kudos_count ?? null,
    comment_count: activity.comment_count ?? null,
    photo_count: activity.photo_count ?? null,
    map_polyline: activity.map?.summary_polyline ?? activity.map?.polyline ?? null,
    raw_json: JSON.stringify(activity),
    updated_at: Date.now(),
  };
}

export function upsertActivity(activity: any): void {
  const db = getDb();
  buildUpsertActivityStmt(db).run(toRow(activity));
}

export function upsertActivitiesMany(activities: any[]): void {
  const db = getDb();
  const stmt = buildUpsertActivityStmt(db);
  const tx = db.transaction((rows: ActivityRow[]) => {
    for (const r of rows) stmt.run(r);
  });
  tx(activities.map(toRow));
}

function fromRow(r: ActivityRow): CachedActivity {
  return {
    ...r,
    private: !!r.private,
    commute: !!r.commute,
    trainer: !!r.trainer,
    manual: !!r.manual,
  };
}

type ListOpts = {
  limit?: number;
  offset?: number;
  type?: string;
  visibility?: string;
  search?: string;
  orderBy?: 'start_date' | 'distance' | 'kudos_count';
};

export function listCachedActivities(opts: ListOpts = {}): CachedActivity[] {
  const db = getDb();
  const { limit = 200, offset = 0, type, visibility, search, orderBy = 'start_date' } = opts;
  const where: string[] = [];
  const params: Record<string, unknown> = { limit, offset };
  if (type) {
    where.push('type = @type');
    params.type = type;
  }
  if (visibility) {
    where.push('visibility = @visibility');
    params.visibility = visibility;
  }
  if (search) {
    where.push('name LIKE @search');
    params.search = `%${search}%`;
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const sql = `SELECT * FROM activities ${whereSql} ORDER BY ${orderBy} DESC LIMIT @limit OFFSET @offset`;
  const rows = db.prepare(sql).all(params) as ActivityRow[];
  return rows.map(fromRow);
}

export function countCachedActivities(
  filters: { type?: string; visibility?: string; search?: string } = {},
): number {
  const db = getDb();
  const where: string[] = [];
  const params: Record<string, unknown> = {};
  if (filters.type) {
    where.push('type = @type');
    params.type = filters.type;
  }
  if (filters.visibility) {
    where.push('visibility = @visibility');
    params.visibility = filters.visibility;
  }
  if (filters.search) {
    where.push('name LIKE @search');
    params.search = `%${filters.search}%`;
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const row = db
    .prepare(`SELECT COUNT(*) as c FROM activities ${whereSql}`)
    .get(params) as { c: number };
  return row.c;
}
