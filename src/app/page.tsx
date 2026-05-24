import { getTokens } from '@/lib/db';
import { countCachedActivities } from '@/lib/db';
import ActivityManager from './ActivityManager';

export const dynamic = 'force-dynamic';

export default function Home() {
  const tokens = getTokens();
  const cachedCount = tokens ? countCachedActivities() : 0;

  if (!tokens) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center px-6 py-24">
        <div className="max-w-md text-center space-y-6">
          <h1 className="text-3xl font-semibold tracking-tight">Strava UI</h1>
          <p className="text-neutral-600 dark:text-neutral-400">
            A local UI for managing your Strava activities. Search, filter, and bulk-edit visibility
            and details — without fighting the Strava website.
          </p>
          <a
            href="/api/auth/strava"
            className="inline-flex items-center gap-2 rounded-md bg-orange-600 px-5 py-3 font-medium text-white shadow-sm transition-colors hover:bg-orange-700"
          >
            Connect Strava
          </a>
          <p className="text-xs text-neutral-500">
            Make sure <code>STRAVA_CLIENT_ID</code> and <code>STRAVA_CLIENT_SECRET</code> are set in
            <code> .env.local</code>.
          </p>
        </div>
      </main>
    );
  }

  return (
    <ActivityManager
      athlete={{
        firstname: tokens.firstname ?? '',
        lastname: tokens.lastname ?? '',
        username: tokens.username ?? null,
      }}
      initialCachedCount={cachedCount}
    />
  );
}
