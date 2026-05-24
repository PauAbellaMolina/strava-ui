import { NextResponse, type NextRequest } from 'next/server';
import { listCachedActivities, countCachedActivities } from '@/lib/db';

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const limit = Math.min(500, Math.max(1, parseInt(sp.get('limit') ?? '200', 10)));
  const offset = Math.max(0, parseInt(sp.get('offset') ?? '0', 10));
  const type = sp.get('type') ?? undefined;
  const visibility = sp.get('visibility') ?? undefined;
  const search = sp.get('search') ?? undefined;
  const orderByParam = sp.get('orderBy');
  const orderBy =
    orderByParam === 'distance' || orderByParam === 'kudos_count' ? orderByParam : 'start_date';

  const activities = listCachedActivities({ limit, offset, type, visibility, search, orderBy });
  const total = countCachedActivities({ type, visibility, search });
  return NextResponse.json({ activities, total });
}
