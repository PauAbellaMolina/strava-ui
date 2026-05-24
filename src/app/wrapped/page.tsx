import { getTokens } from '@/lib/db';
import ConnectGate from '@/components/ConnectGate';
import WrappedView from './WrappedView';

export const dynamic = 'force-dynamic';

export default function WrappedPage() {
  const tokens = getTokens();
  if (!tokens) return <ConnectGate />;
  return <WrappedView />;
}
