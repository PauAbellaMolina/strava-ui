import { getTokens } from '@/lib/db';
import ConnectGate from '@/components/ConnectGate';
import PrivacyView from './PrivacyView';

export const dynamic = 'force-dynamic';

export default function PrivacyPage() {
  const tokens = getTokens();
  if (!tokens) return <ConnectGate />;
  return <PrivacyView />;
}
