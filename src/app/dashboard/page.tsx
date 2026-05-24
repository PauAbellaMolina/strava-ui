import { getTokens } from '@/lib/db';
import ConnectGate from '@/components/ConnectGate';
import DashboardView from './DashboardView';

export const dynamic = 'force-dynamic';

export default function DashboardPage() {
  const tokens = getTokens();
  if (!tokens) return <ConnectGate />;
  return <DashboardView />;
}
