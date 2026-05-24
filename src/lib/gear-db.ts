import { getDb } from './db';

getDb().exec(`
  CREATE TABLE IF NOT EXISTS gear (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    name TEXT NOT NULL,
    primary_gear INTEGER NOT NULL DEFAULT 0,
    brand_name TEXT,
    model_name TEXT,
    description TEXT,
    strava_distance REAL NOT NULL DEFAULT 0,
    retired INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
  );
`);

export type GearKind = 'bike' | 'shoe';

export type CachedGear = {
  id: string;
  kind: GearKind;
  name: string;
  primary: boolean;
  brand_name: string | null;
  model_name: string | null;
  description: string | null;
  strava_distance: number;
  retired: boolean;
  updated_at: number;
};

type GearRow = {
  id: string;
  kind: string;
  name: string;
  primary_gear: number;
  brand_name: string | null;
  model_name: string | null;
  description: string | null;
  strava_distance: number;
  retired: number;
  updated_at: number;
};

const toBit = (v: unknown): number => (v ? 1 : 0);

export function upsertGear(row: {
  id: string;
  kind: GearKind;
  name: string;
  primary: boolean;
  brand_name?: string | null;
  model_name?: string | null;
  description?: string | null;
  strava_distance: number;
  retired?: boolean;
}): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO gear (
       id, kind, name, primary_gear, brand_name, model_name, description,
       strava_distance, retired, updated_at
     ) VALUES (
       @id, @kind, @name, @primary_gear, @brand_name, @model_name, @description,
       @strava_distance, @retired, @updated_at
     )
     ON CONFLICT(id) DO UPDATE SET
       kind = excluded.kind,
       name = excluded.name,
       primary_gear = excluded.primary_gear,
       brand_name = excluded.brand_name,
       model_name = excluded.model_name,
       description = excluded.description,
       strava_distance = excluded.strava_distance,
       retired = excluded.retired,
       updated_at = excluded.updated_at`,
  ).run({
    id: row.id,
    kind: row.kind,
    name: row.name,
    primary_gear: toBit(row.primary),
    brand_name: row.brand_name ?? null,
    model_name: row.model_name ?? null,
    description: row.description ?? null,
    strava_distance: row.strava_distance,
    retired: toBit(row.retired),
    updated_at: Date.now(),
  });
}

function fromRow(r: GearRow): CachedGear {
  return {
    id: r.id,
    kind: r.kind as GearKind,
    name: r.name,
    primary: !!r.primary_gear,
    brand_name: r.brand_name,
    model_name: r.model_name,
    description: r.description,
    strava_distance: r.strava_distance,
    retired: !!r.retired,
    updated_at: r.updated_at,
  };
}

export function listGear(): CachedGear[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, kind, name, primary_gear, brand_name, model_name, description,
              strava_distance, retired, updated_at
       FROM gear
       ORDER BY kind, primary_gear DESC, name`,
    )
    .all() as GearRow[];
  return rows.map(fromRow);
}

export type GearActivityStats = {
  gear_id: string;
  count: number;
  distance_m: number;
  moving_time_s: number;
  first_used: string | null;
  last_used: string | null;
};

export function getGearActivityStats(): GearActivityStats[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT
         json_extract(raw_json, '$.gear_id') AS gear_id,
         COUNT(*) AS count,
         COALESCE(SUM(distance), 0) AS distance_m,
         COALESCE(SUM(moving_time), 0) AS moving_time_s,
         MIN(start_date_local) AS first_used,
         MAX(start_date_local) AS last_used
       FROM activities
       GROUP BY json_extract(raw_json, '$.gear_id')`,
    )
    .all() as Array<{
    gear_id: string | null;
    count: number;
    distance_m: number;
    moving_time_s: number;
    first_used: string | null;
    last_used: string | null;
  }>;
  return rows.map((r) => ({
    gear_id: r.gear_id ?? '',
    count: r.count,
    distance_m: r.distance_m,
    moving_time_s: r.moving_time_s,
    first_used: r.first_used,
    last_used: r.last_used,
  }));
}
