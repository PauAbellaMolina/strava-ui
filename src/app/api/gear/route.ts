import { NextResponse } from 'next/server';
import { listGear, getGearActivityStats } from '@/lib/gear-db';

export async function GET() {
  const gear = listGear();
  const stats = getGearActivityStats();
  const byGearId = new Map(stats.filter((s) => s.gear_id).map((s) => [s.gear_id, s]));
  const unassigned = stats.find((s) => !s.gear_id);

  const items = gear.map((g) => {
    const s = byGearId.get(g.id);
    return {
      id: g.id,
      kind: g.kind,
      name: g.name,
      brand_name: g.brand_name,
      model_name: g.model_name,
      primary: g.primary,
      retired: g.retired,
      strava_distance_m: g.strava_distance,
      computed_distance_m: s?.distance_m ?? 0,
      computed_count: s?.count ?? 0,
      computed_moving_time_s: s?.moving_time_s ?? 0,
      first_used: s?.first_used ?? null,
      last_used: s?.last_used ?? null,
    };
  });

  return NextResponse.json({
    gear: items,
    unassigned: {
      count: unassigned?.count ?? 0,
      distance_m: unassigned?.distance_m ?? 0,
      moving_time_s: unassigned?.moving_time_s ?? 0,
    },
  });
}
