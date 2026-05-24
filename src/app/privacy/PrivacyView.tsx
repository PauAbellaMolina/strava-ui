'use client';

import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { fmtNumber } from '@/lib/format';
import type { PrivacyCluster } from './PrivacyMap';

const PrivacyMap = dynamic(() => import('./PrivacyMap'), { ssr: false });

type ApiResponse = {
  clusters: PrivacyCluster[];
  total_points: number;
  total_activities_with_routes: number;
  unique_locations: number;
};

function intensityColor(count: number, maxCount: number): string {
  const ratio = maxCount > 0 ? Math.min(1, count / maxCount) : 0;
  const hue = 60 - 60 * ratio;
  return `hsl(${hue}, 90%, 50%)`;
}

export default function PrivacyView() {
  const [data, setData] = useState<ApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [topN, setTopN] = useState(50);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch('/api/privacy')
      .then((r) => r.json())
      .then((d: ApiResponse) => {
        if (cancelled) return;
        setData(d);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const topClusters = useMemo(
    () => (data ? data.clusters.slice(0, topN) : []),
    [data, topN],
  );

  const maxCount = useMemo(
    () => topClusters.reduce((m, c) => Math.max(m, c.count), 0),
    [topClusters],
  );

  return (
    <main className="flex flex-1 flex-col px-6 py-8 max-w-7xl mx-auto w-full">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Privacy zones</h1>
        <p className="text-sm text-neutral-500">
          Audit where your activities start and end.
        </p>
      </header>

      <section className="mb-6 rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5">
        <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed">
          These are clusters of where your activities start and end. Big bright
          clusters that match your home, workplace, or gym are good candidates for
          a Strava{' '}
          <span className="font-medium text-neutral-900 dark:text-neutral-100">
            Privacy Zone
          </span>
          . Strava → Settings → Privacy Controls → Hide your home or other
          locations from your activities.
        </p>
        <a
          href="https://support.strava.com/hc/en-us/articles/216918877"
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-block text-sm font-medium text-orange-600 hover:text-orange-700"
        >
          Learn more ↗
        </a>
      </section>

      <section className="mb-6 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <StatCard
          label="Points considered"
          value={loading ? '…' : fmtNumber(data?.total_points ?? 0)}
        />
        <StatCard
          label="Activities with routes"
          value={loading ? '…' : fmtNumber(data?.total_activities_with_routes ?? 0)}
        />
        <StatCard
          label="Unique locations"
          value={loading ? '…' : fmtNumber(data?.unique_locations ?? 0)}
        />
      </section>

      <div className="mb-4 flex items-center gap-3 flex-wrap">
        <label className="text-sm text-neutral-600 dark:text-neutral-400">
          Showing top
        </label>
        <input
          type="range"
          min={10}
          max={200}
          step={5}
          value={topN}
          onChange={(e) => setTopN(Number(e.target.value))}
          className="accent-orange-600"
        />
        <span className="text-sm font-medium tabular-nums">{topN}</span>
        <span className="text-sm text-neutral-500">clusters</span>
        <div className="ml-auto text-sm text-neutral-500">
          {loading
            ? 'Loading…'
            : `${topClusters.length} of ${data?.unique_locations ?? 0}`}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div
          className="lg:col-span-2 rounded-md overflow-hidden border border-neutral-200 dark:border-neutral-800"
          style={{ height: 'calc(100vh - 460px)', minHeight: 420 }}
        >
          {topClusters.length === 0 && !loading ? (
            <div className="h-full w-full flex items-center justify-center text-sm text-neutral-500">
              No activity start/end points found.
            </div>
          ) : (
            <PrivacyMap
              clusters={topClusters}
              selectedIndex={selectedIndex}
            />
          )}
        </div>

        <div
          className="rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 overflow-hidden flex flex-col"
          style={{ height: 'calc(100vh - 460px)', minHeight: 420 }}
        >
          <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 text-sm font-medium">
            Top locations
          </div>
          <ul className="flex-1 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-900">
            {topClusters.map((c, idx) => {
              const color = intensityColor(c.count, maxCount);
              const active = selectedIndex === idx;
              return (
                <li
                  key={`${c.lat.toFixed(5)}:${c.lng.toFixed(5)}:${idx}`}
                  className={`flex items-center gap-3 px-4 py-2.5 ${
                    active ? 'bg-orange-50 dark:bg-orange-950/30' : ''
                  }`}
                >
                  <span
                    aria-hidden
                    className="inline-block h-3 w-3 rounded-full shrink-0"
                    style={{ background: color }}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium">
                      {fmtNumber(c.count)}{' '}
                      {c.count === 1 ? 'activity' : 'activities'}
                    </div>
                    <div className="text-xs text-neutral-500 tabular-nums truncate">
                      {c.lat.toFixed(4)}, {c.lng.toFixed(4)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedIndex(idx)}
                    className="text-xs font-medium text-orange-600 hover:text-orange-700 shrink-0"
                  >
                    Show on map
                  </button>
                </li>
              );
            })}
            {!loading && topClusters.length === 0 && (
              <li className="px-4 py-6 text-sm text-neutral-500 text-center">
                Nothing to show.
              </li>
            )}
          </ul>
        </div>
      </div>
    </main>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4">
      <div className="text-xs uppercase tracking-wide text-neutral-500">
        {label}
      </div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
    </div>
  );
}
