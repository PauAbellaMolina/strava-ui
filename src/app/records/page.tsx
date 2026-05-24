import { getTokens } from '@/lib/db';
import ConnectGate from '@/components/ConnectGate';
import RecordsView from './RecordsView';

export const dynamic = 'force-dynamic';

export default function RecordsPage() {
  const tokens = getTokens();
  if (!tokens) return <ConnectGate />;
  return <RecordsView />;
}
