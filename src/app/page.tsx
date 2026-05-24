import { getTokens, countCachedActivities } from '@/lib/db';
import ActivityManager from './ActivityManager';
import ConnectGate from '@/components/ConnectGate';

export const dynamic = 'force-dynamic';

export default function Home() {
  const tokens = getTokens();
  if (!tokens) return <ConnectGate />;
  const cachedCount = countCachedActivities();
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
