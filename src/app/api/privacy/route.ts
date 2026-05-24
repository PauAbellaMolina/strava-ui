import { getDb } from '@/lib/db';
import polyline from '@mapbox/polyline';

export const dynamic = 'force-dynamic';

const PRECISION = 0.005;

type Cluster = {
  lat: number;
  lng: number;
  count: number;
  activity_ids: number[];
  _latSum: number;
  _lngSum: number;
};

export async function GET() {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, map_polyline FROM activities WHERE map_polyline IS NOT NULL AND map_polyline != ''`,
    )
    .all() as { id: number; map_polyline: string }[];

  const buckets = new Map<string, Cluster>();
  let totalPoints = 0;
  let activitiesWithRoutes = 0;

  for (const row of rows) {
    let coords: [number, number][];
    try {
      coords = polyline.decode(row.map_polyline);
    } catch {
      continue;
    }
    if (!coords || coords.length === 0) continue;
    activitiesWithRoutes++;

    const endpoints: [number, number][] = [coords[0]];
    if (coords.length > 1) endpoints.push(coords[coords.length - 1]);

    for (const [lat, lng] of endpoints) {
      totalPoints++;
      const key = `${Math.round(lat / PRECISION)}:${Math.round(lng / PRECISION)}`;
      let c = buckets.get(key);
      if (!c) {
        c = { lat: 0, lng: 0, count: 0, activity_ids: [], _latSum: 0, _lngSum: 0 };
        buckets.set(key, c);
      }
      c._latSum += lat;
      c._lngSum += lng;
      c.count++;
      if (c.activity_ids.length < 10 && !c.activity_ids.includes(row.id)) {
        c.activity_ids.push(row.id);
      }
    }
  }

  const clusters = Array.from(buckets.values())
    .map((c) => ({
      lat: c._latSum / c.count,
      lng: c._lngSum / c.count,
      count: c.count,
      activity_ids: c.activity_ids,
    }))
    .sort((a, b) => b.count - a.count);

  return Response.json({
    clusters,
    total_points: totalPoints,
    total_activities_with_routes: activitiesWithRoutes,
    unique_locations: clusters.length,
  });
}
