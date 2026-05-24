import Link from 'next/link';
import { getDb, getTokens } from '@/lib/db';
import ConnectGate from '@/components/ConnectGate';
import ActivityDetailView from './ActivityDetailView';

export const dynamic = 'force-dynamic';

export default async function ActivityPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const tokens = getTokens();
  if (!tokens) return <ConnectGate />;

  const { id } = await params;
  const numId = Number(id);
  if (!Number.isFinite(numId)) {
    return <NotFound id={id} />;
  }

  const db = getDb();
  const row = db
    .prepare('SELECT raw_json FROM activities WHERE id = ?')
    .get(numId) as { raw_json: string } | undefined;

  if (!row) return <NotFound id={id} />;

  let activity: Record<string, unknown>;
  try {
    activity = JSON.parse(row.raw_json) as Record<string, unknown>;
  } catch {
    return <NotFound id={id} />;
  }

  return <ActivityDetailView activity={activity} />;
}

function NotFound({ id }: { id: string }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 py-24">
      <div className="max-w-md text-center space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight">Activity not found</h1>
        <p className="text-neutral-600 dark:text-neutral-400">
          Activity <span className="font-mono">{id}</span> is not in the local cache. Sync your
          activities first.
        </p>
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-md bg-orange-600 px-5 py-3 font-medium text-white shadow-sm transition-colors hover:bg-orange-700"
        >
          Back to activities
        </Link>
      </div>
    </main>
  );
}
