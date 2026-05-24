import { getDb } from './db';
import type { ActivityStreams } from './strava';

getDb().exec(
  `CREATE TABLE IF NOT EXISTS activity_streams (
    activity_id INTEGER PRIMARY KEY,
    data TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
);

export function getCachedStreams(id: number): ActivityStreams | null {
  const db = getDb();
  const row = db
    .prepare('SELECT data FROM activity_streams WHERE activity_id = ?')
    .get(id) as { data: string } | undefined;
  if (!row) return null;
  try {
    return JSON.parse(row.data) as ActivityStreams;
  } catch {
    return null;
  }
}

export function saveCachedStreams(id: number, streams: ActivityStreams): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO activity_streams (activity_id, data, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(activity_id) DO UPDATE SET
       data = excluded.data,
       updated_at = excluded.updated_at`,
  ).run(id, JSON.stringify(streams), Date.now());
}
