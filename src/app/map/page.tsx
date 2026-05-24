import { getTokens } from '@/lib/db';
import ConnectGate from '@/components/ConnectGate';
import MapView from './MapView';

export const dynamic = 'force-dynamic';

export default function MapPage() {
  const tokens = getTokens();
  if (!tokens) return <ConnectGate />;
  return <MapView />;
}
