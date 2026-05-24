import { getTokens } from '@/lib/db';
import ConnectGate from '@/components/ConnectGate';
import CalendarView from './CalendarView';

export const dynamic = 'force-dynamic';

export default function CalendarPage() {
  const tokens = getTokens();
  if (!tokens) return <ConnectGate />;
  return <CalendarView />;
}
