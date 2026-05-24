import { NextResponse, type NextRequest } from 'next/server';
import { existsSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

type Visibility = 'everyone' | 'followers_only' | 'only_me';
type Queue = { visibility: Visibility; ids: number[]; queued_at: number };

const QUEUE_FILE = join(process.cwd(), 'data', 'visibility-queue.json');

function readQueue(): Queue | null {
  if (!existsSync(QUEUE_FILE)) return null;
  try {
    return JSON.parse(readFileSync(QUEUE_FILE, 'utf-8')) as Queue;
  } catch {
    return null;
  }
}

export async function GET() {
  const queue = readQueue();
  return NextResponse.json(queue ?? { visibility: null, ids: [], queued_at: 0 });
}

export async function POST(request: NextRequest) {
  const body = (await request.json()) as { visibility: Visibility; ids: number[] };
  if (!body.visibility || !['everyone', 'followers_only', 'only_me'].includes(body.visibility)) {
    return NextResponse.json({ error: 'invalid_visibility' }, { status: 400 });
  }
  if (!Array.isArray(body.ids) || body.ids.length === 0) {
    return NextResponse.json({ error: 'no_ids' }, { status: 400 });
  }
  const existing = readQueue();
  const mergedIds =
    existing && existing.visibility === body.visibility
      ? Array.from(new Set([...existing.ids, ...body.ids]))
      : body.ids;
  const queue: Queue = {
    visibility: body.visibility,
    ids: mergedIds,
    queued_at: Date.now(),
  };
  writeFileSync(QUEUE_FILE, JSON.stringify(queue, null, 2));
  return NextResponse.json({ queued: queue.ids.length, visibility: queue.visibility });
}

export async function DELETE() {
  if (existsSync(QUEUE_FILE)) unlinkSync(QUEUE_FILE);
  return NextResponse.json({ ok: true });
}
