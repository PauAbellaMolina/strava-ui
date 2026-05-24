import { getTokens } from '@/lib/db';
import ConnectGate from '@/components/ConnectGate';
import GearView from './GearView';

export const dynamic = 'force-dynamic';

export default function GearPage() {
  const tokens = getTokens();
  if (!tokens) return <ConnectGate />;
  return <GearView />;
}
