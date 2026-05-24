import { NextResponse } from 'next/server';
import { fetchAthleteWithGear, fetchGearDetail, StravaApiError } from '@/lib/strava';
import { upsertGear, type GearKind } from '@/lib/gear-db';
import { getValidAccessToken } from '@/lib/auth';

export async function POST() {
  const token = await getValidAccessToken();
  if (!token) return NextResponse.json({ error: 'not_authenticated' }, { status: 401 });

  try {
    const athlete = await fetchAthleteWithGear({ accessToken: token.accessToken });
    const items: Array<{ summary: { id: string; primary: boolean; name: string; distance: number }; kind: GearKind }> = [
      ...athlete.bikes.map((b) => ({ summary: b, kind: 'bike' as GearKind })),
      ...athlete.shoes.map((s) => ({ summary: s, kind: 'shoe' as GearKind })),
    ];

    let synced = 0;
    for (const { summary, kind } of items) {
      const detail = await fetchGearDetail({
        accessToken: token.accessToken,
        gearId: summary.id,
      });
      upsertGear({
        id: summary.id,
        kind,
        name: detail.name ?? summary.name,
        primary: summary.primary,
        brand_name: detail.brand_name ?? null,
        model_name: detail.model_name ?? null,
        description: detail.description ?? null,
        strava_distance: detail.distance ?? summary.distance ?? 0,
        retired: detail.retired ?? false,
      });
      synced += 1;
    }

    return NextResponse.json({ synced });
  } catch (err) {
    if (err instanceof StravaApiError) {
      return NextResponse.json(
        { error: 'strava_api', status: err.status, body: err.body },
        { status: 502 },
      );
    }
    throw err;
  }
}
