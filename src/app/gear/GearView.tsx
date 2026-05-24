'use client';

import { useCallback, useEffect, useState } from 'react';
import { fmtDate, fmtDuration, fmtKm, fmtNumber } from '@/lib/format';

type GearItem = {
  id: string;
  kind: 'bike' | 'shoe';
  name: string;
  brand_name: string | null;
  model_name: string | null;
  primary: boolean;
  retired: boolean;
  strava_distance_m: number;
  computed_distance_m: number;
  computed_count: number;
  computed_moving_time_s: number;
  first_used: string | null;
  last_used: string | null;
};

type GearResponse = {
  gear: GearItem[];
  unassigned: { count: number; distance_m: number; moving_time_s: number };
};

const SHOE_REPLACEMENT_M = 800_000;
const BIKE_SERVICE_M = 5_000_000;

export default function GearView() {
  const [data, setData] = useState<GearResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetch('/api/gear');
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const json = (await r.json()) as GearResponse;
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const onSync = useCallback(async () => {
    setSyncing(true);
    setSyncMessage(null);
    try {
      const r = await fetch('/api/gear/sync', { method: 'POST' });
      const json = (await r.json()) as { synced?: number; error?: string };
      if (!r.ok) {
        setSyncMessage({
          tone: 'error',
          text: json.error ? `Sync failed: ${json.error}` : `Sync failed (HTTP ${r.status})`,
        });
      } else {
        setSyncMessage({
          tone: 'success',
          text: `Synced ${json.synced ?? 0} gear item${json.synced === 1 ? '' : 's'}.`,
        });
        await load();
      }
    } catch (e) {
      setSyncMessage({
        tone: 'error',
        text: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setSyncing(false);
    }
  }, [load]);

  const bikes = data?.gear.filter((g) => g.kind === 'bike') ?? [];
  const shoes = data?.gear.filter((g) => g.kind === 'shoe') ?? [];
  const isEmpty = !loading && data && data.gear.length === 0;

  return (
    <main className="flex flex-1 flex-col px-6 py-8 max-w-7xl mx-auto w-full">
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Gear</h1>
          <p className="text-sm text-neutral-500">
            Mileage tracker for your bikes and shoes.
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <button
            onClick={onSync}
            disabled={syncing}
            className="inline-flex items-center gap-2 rounded-md bg-orange-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {syncing ? 'Syncing…' : 'Sync gear'}
          </button>
          {syncMessage && (
            <p
              className={`text-xs ${
                syncMessage.tone === 'success'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {syncMessage.text}
            </p>
          )}
        </div>
      </header>

      {error && (
        <div className="mb-6 rounded-md border border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/30 p-4 text-sm">
          Failed to load gear: {error}
        </div>
      )}

      {loading && !data && <div className="text-sm text-neutral-500">Loading...</div>}

      {isEmpty && (
        <div className="flex flex-1 items-center justify-center py-24">
          <div className="text-center space-y-3 max-w-sm">
            <p className="text-base text-neutral-600 dark:text-neutral-400">
              No gear synced yet.
            </p>
            <p className="text-sm text-neutral-500">
              Click <span className="font-medium">&quot;Sync gear&quot;</span> to pull from Strava.
            </p>
          </div>
        </div>
      )}

      {data && data.gear.length > 0 && (
        <>
          {bikes.length > 0 && (
            <Section title="Bikes" count={bikes.length}>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {bikes.map((g) => (
                  <GearCard key={g.id} gear={g} />
                ))}
              </div>
            </Section>
          )}

          {shoes.length > 0 && (
            <Section title="Shoes" count={shoes.length}>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {shoes.map((g) => (
                  <GearCard key={g.id} gear={g} />
                ))}
              </div>
            </Section>
          )}

          {data.unassigned.count > 0 && (
            <div className="rounded-md border border-neutral-200 dark:border-neutral-800 p-4 bg-white dark:bg-neutral-900 mt-2">
              <h3 className="text-sm font-medium mb-1">Unassigned activities</h3>
              <p className="text-sm text-neutral-600 dark:text-neutral-400">
                <span className="font-medium text-neutral-900 dark:text-neutral-100">
                  {fmtNumber(data.unassigned.count)}
                </span>{' '}
                activities ({fmtKm(data.unassigned.distance_m)}) with no gear assigned.
              </p>
              <a
                href="/activities"
                className="inline-block mt-2 text-xs font-medium text-orange-600 hover:text-orange-700 dark:text-orange-500 dark:hover:text-orange-400"
              >
                Browse activities →
              </a>
            </div>
          )}
        </>
      )}
    </main>
  );
}

function Section({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <section className="mb-8">
      <div className="flex items-baseline gap-2 mb-3">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        <span className="text-xs text-neutral-500">{count}</span>
      </div>
      {children}
    </section>
  );
}

function GearCard({ gear }: { gear: GearItem }) {
  const stravaKm = gear.strava_distance_m / 1000;
  const localKm = gear.computed_distance_m / 1000;
  const denominator = Math.max(stravaKm, localKm, 1);
  const diffPct = Math.abs(stravaKm - localKm) / denominator;
  const mismatch = diffPct > 0.05 && (stravaKm > 1 || localKm > 1);

  const threshold = gear.kind === 'shoe' ? SHOE_REPLACEMENT_M : BIKE_SERVICE_M;
  const usage = Math.max(gear.strava_distance_m, gear.computed_distance_m);
  const progress = Math.min(1, usage / threshold);
  const overThreshold = gear.kind === 'shoe' && usage >= SHOE_REPLACEMENT_M;

  const subtitle = [gear.brand_name, gear.model_name].filter(Boolean).join(' ');

  return (
    <div className="rounded-md border border-neutral-200 dark:border-neutral-800 p-4 bg-white dark:bg-neutral-900 flex flex-col gap-3">
      <div>
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-base font-semibold tracking-tight leading-snug">
            {gear.name}
          </h3>
          <div className="flex flex-shrink-0 gap-1.5">
            {gear.primary && (
              <span className="inline-flex items-center rounded-full bg-orange-100 dark:bg-orange-950/40 text-orange-700 dark:text-orange-400 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide">
                Primary
              </span>
            )}
            {gear.retired && (
              <span className="inline-flex items-center rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide">
                Retired
              </span>
            )}
          </div>
        </div>
        {subtitle && (
          <p className="text-xs text-neutral-500 mt-0.5">{subtitle}</p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <p className="text-[10px] uppercase tracking-wide text-neutral-500">Strava</p>
          <p className="text-lg font-semibold tracking-tight">
            {stravaKm.toFixed(1)} <span className="text-xs font-normal text-neutral-500">km</span>
          </p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wide text-neutral-500 flex items-center gap-1">
            Local
            {mismatch && (
              <span
                title={`Differs from Strava by ${(diffPct * 100).toFixed(0)}%`}
                className="inline-block h-1.5 w-1.5 rounded-full bg-neutral-400 dark:bg-neutral-500"
              />
            )}
          </p>
          <p className="text-lg font-semibold tracking-tight">
            {localKm.toFixed(1)} <span className="text-xs font-normal text-neutral-500">km</span>
          </p>
        </div>
      </div>

      <div>
        <div className="flex justify-between text-[10px] text-neutral-500 mb-1">
          <span>
            {gear.kind === 'shoe' ? 'Replacement at 800 km' : 'Chain service at 5,000 km'}
          </span>
          <span>{(progress * 100).toFixed(0)}%</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
          <div
            className="h-full bg-orange-500"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
        {overThreshold && (
          <p className="mt-2 inline-block rounded-full bg-orange-50 dark:bg-orange-950/30 text-orange-700 dark:text-orange-400 px-2 py-0.5 text-[10px] font-medium">
            Recommended replacement
          </p>
        )}
      </div>

      <div className="border-t border-neutral-200 dark:border-neutral-800 pt-3 grid grid-cols-2 gap-y-1.5 gap-x-3 text-xs">
        <div className="text-neutral-500">Activities</div>
        <div className="text-right font-medium">{fmtNumber(gear.computed_count)}</div>
        <div className="text-neutral-500">Moving time</div>
        <div className="text-right font-medium">
          {gear.computed_moving_time_s > 0 ? fmtDuration(gear.computed_moving_time_s) : '—'}
        </div>
        <div className="text-neutral-500">First used</div>
        <div className="text-right">
          {gear.first_used ? fmtDate(gear.first_used) : '—'}
        </div>
        <div className="text-neutral-500">Last used</div>
        <div className="text-right">
          {gear.last_used ? fmtDate(gear.last_used) : '—'}
        </div>
      </div>
    </div>
  );
}
