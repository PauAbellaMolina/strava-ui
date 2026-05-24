import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

type RouteRow = {
  id: number;
  name: string;
  sport_type: string;
  distance_m: number;
  start_date_local: string;
  polyline: string;
};

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const sportType = sp.get('sport_type') ?? undefined;
  const year = sp.get('year') ?? undefined;
  const limit = Math.min(10000, Math.max(1, parseInt(sp.get('limit') ?? '2000', 10)));

  const db = getDb();
  const where: string[] = ["map_polyline IS NOT NULL", "map_polyline != ''"];
  const params: Record<string, unknown> = { limit };

  if (sportType) {
    where.push('sport_type = @sport_type');
    params.sport_type = sportType;
  }
  if (year && /^\d{4}$/.test(year)) {
    where.push("substr(start_date_local, 1, 4) = @year");
    params.year = year;
  }

  const whereSql = `WHERE ${where.join(' AND ')}`;

  const rows = db
    .prepare(
      `SELECT id, name, sport_type, distance AS distance_m, start_date_local, map_polyline AS polyline
       FROM activities
       ${whereSql}
       ORDER BY start_date_local DESC
       LIMIT @limit`,
    )
    .all(params) as RouteRow[];

  const totalRow = db
    .prepare(
      `SELECT COUNT(*) AS c FROM activities WHERE map_polyline IS NOT NULL AND map_polyline != ''`,
    )
    .get() as { c: number };

  const sportTypesRows = db
    .prepare(
      `SELECT DISTINCT sport_type FROM activities WHERE sport_type IS NOT NULL AND sport_type != '' ORDER BY sport_type ASC`,
    )
    .all() as { sport_type: string }[];

  return NextResponse.json({
    routes: rows,
    total_with_polylines: totalRow.c,
    sport_types: sportTypesRows.map((r) => r.sport_type),
  });
}
