'use client';

import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';

const LeafletMap = dynamic(() => import('./LeafletMap'), { ssr: false });

type Route = {
  id: number;
  name: string;
  sport_type: string;
  distance_m: number;
  start_date_local: string;
  polyline: string;
};

type ApiResponse = {
  routes: Route[];
  total_with_polylines: number;
  sport_types: string[];
};

export default function MapView() {
  const [routes, setRoutes] = useState<Route[]>([]);
  const [sportTypes, setSportTypes] = useState<string[]>([]);
  const [sportType, setSportType] = useState<string>('');
  const [year, setYear] = useState<string>('');
  const [mode, setMode] = useState<'routes' | 'heatmap'>('routes');
  const [loading, setLoading] = useState(false);

  const years = useMemo(() => {
    const now = new Date().getFullYear();
    const list: string[] = [];
    for (let y = now; y >= now - 15; y--) list.push(String(y));
    return list;
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams({ limit: '2000' });
    if (sportType) params.set('sport_type', sportType);
    if (year) params.set('year', year);
    fetch(`/api/routes?${params.toString()}`)
      .then((r) => r.json())
      .then((d: ApiResponse) => {
        if (cancelled) return;
        setRoutes(d.routes);
        setSportTypes(d.sport_types);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sportType, year]);

  return (
    <main className="flex flex-1 flex-col px-6 py-8 max-w-7xl mx-auto w-full">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Map</h1>
        <p className="text-sm text-neutral-500">All your routes on one map.</p>
      </header>

      <div className="flex gap-3 mb-4 flex-wrap items-center">
        <select
          value={sportType}
          onChange={(e) => setSportType(e.target.value)}
          className="rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2 text-sm"
        >
          <option value="">All sports</option>
          {sportTypes.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={year}
          onChange={(e) => setYear(e.target.value)}
          className="rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2 text-sm"
        >
          <option value="">All years</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
        <div className="inline-flex rounded-md border border-neutral-300 dark:border-neutral-700 overflow-hidden text-sm">
          <button
            type="button"
            onClick={() => setMode('routes')}
            className={`px-3 py-2 ${
              mode === 'routes'
                ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                : 'bg-white text-neutral-700 dark:bg-neutral-900 dark:text-neutral-300'
            }`}
          >
            Routes
          </button>
          <button
            type="button"
            onClick={() => setMode('heatmap')}
            className={`px-3 py-2 ${
              mode === 'heatmap'
                ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                : 'bg-white text-neutral-700 dark:bg-neutral-900 dark:text-neutral-300'
            }`}
          >
            Heatmap
          </button>
        </div>
        <div className="ml-auto text-sm text-neutral-600 dark:text-neutral-400">
          {loading ? 'Loading...' : `Showing ${routes.length} routes`}
        </div>
      </div>

      <div
        className="rounded-md overflow-hidden border border-neutral-200 dark:border-neutral-800"
        style={{ height: 'calc(100vh - 260px)', minHeight: 400 }}
      >
        {routes.length === 0 && !loading ? (
          <div className="h-full w-full flex items-center justify-center text-sm text-neutral-500">
            No routes match these filters.
          </div>
        ) : (
          <LeafletMap routes={routes} mode={mode} />
        )}
      </div>
    </main>
  );
}
