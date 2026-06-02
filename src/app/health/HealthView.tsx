'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

type Daily = {
  date: string;
  steps: number | null;
  resting_hr: number | null;
  stress_avg: number | null;
  body_battery_high: number | null;
  body_battery_low: number | null;
  hrv_last_night_avg: number | null;
  hrv_status: string | null;
  readiness_score: number | null;
  readiness_level: string | null;
};
type Sleep = {
  date: string;
  total_seconds: number | null;
  deep_seconds: number | null;
  light_seconds: number | null;
  rem_seconds: number | null;
  awake_seconds: number | null;
  sleep_score: number | null;
};
type Vo2 = { date: string; running_vo2max: number | null; cycling_vo2max: number | null };

type GarminData = {
  range: { from: string; to: string; days: number };
  daily: Daily[];
  sleep: Sleep[];
  vo2max: Vo2[];
  latest: { daily: Daily | null; sleep: Sleep | null; vo2max: Vo2 | null };
  last_synced_at: number | null;
};

const WINDOWS = [30, 90, 365] as const;

function fmtHours(seconds: number | null): string {
  if (seconds == null) return '—';
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return `${h}h ${m}m`;
}

function Card({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-neutral-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {sub ? <div className="mt-0.5 text-sm text-neutral-500">{sub}</div> : null}
    </div>
  );
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4">
      <h2 className="mb-3 text-sm font-semibold">{title}</h2>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          {children}
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export default function HealthView() {
  const [data, setData] = useState<GarminData | null>(null);
  const [days, setDays] = useState<number>(90);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/api/garmin?days=${days}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return (await r.json()) as GarminData;
      })
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [days]);

  const sleepData = useMemo(
    () =>
      (data?.sleep ?? []).map((s) => ({
        date: s.date.slice(5),
        hours: s.total_seconds != null ? +(s.total_seconds / 3600).toFixed(2) : null,
        score: s.sleep_score,
      })),
    [data],
  );
  const dailyData = useMemo(
    () =>
      (data?.daily ?? []).map((d) => ({
        date: d.date.slice(5),
        rhr: d.resting_hr,
        hrv: d.hrv_last_night_avg,
        readiness: d.readiness_score,
        bbHigh: d.body_battery_high,
        bbLow: d.body_battery_low,
      })),
    [data],
  );
  const vo2Data = useMemo(
    () =>
      (data?.vo2max ?? []).map((v) => ({
        date: v.date.slice(5),
        running: v.running_vo2max,
        cycling: v.cycling_vo2max,
      })),
    [data],
  );

  const latest = data?.latest;
  const lastSynced =
    data?.last_synced_at != null ? new Date(data.last_synced_at).toLocaleString() : 'never';

  return (
    <main className="mx-auto max-w-7xl px-6 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Health</h1>
          <p className="text-sm text-neutral-500">
            Garmin data · last synced {lastSynced} · run{' '}
            <code className="rounded bg-neutral-100 dark:bg-neutral-800 px-1">npm run garmin:sync</code>{' '}
            to update
          </p>
        </div>
        <div className="flex gap-1">
          {WINDOWS.map((w) => (
            <button
              key={w}
              onClick={() => setDays(w)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                days === w
                  ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
                  : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-900'
              }`}
            >
              {w}d
            </button>
          ))}
        </div>
      </div>

      {error ? <p className="text-red-600">Error: {error}</p> : null}
      {loading && !data ? <p className="text-neutral-500">Loading…</p> : null}

      {data && !data.daily.length && !data.sleep.length ? (
        <p className="text-neutral-500">
          No Garmin data yet. Make sure Arc is running with remote debugging and you are logged
          into Garmin Connect, then run <code>npm run garmin:sync</code>.
        </p>
      ) : null}

      {data ? (
        <>
          <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Card label="Sleep" value={fmtHours(latest?.sleep?.total_seconds ?? null)} sub={latest?.sleep?.sleep_score != null ? `score ${latest.sleep.sleep_score}` : undefined} />
            <Card label="Body Battery" value={latest?.daily?.body_battery_high != null ? `${latest.daily.body_battery_low ?? '?'}–${latest.daily.body_battery_high}` : '—'} />
            <Card label="HRV" value={latest?.daily?.hrv_last_night_avg != null ? String(latest.daily.hrv_last_night_avg) : '—'} sub={latest?.daily?.hrv_status ?? undefined} />
            <Card label="Resting HR" value={latest?.daily?.resting_hr != null ? `${latest.daily.resting_hr} bpm` : '—'} />
            <Card label="Readiness" value={latest?.daily?.readiness_score != null ? String(latest.daily.readiness_score) : '—'} sub={latest?.daily?.readiness_level ?? undefined} />
            <Card label="VO2max" value={latest?.vo2max?.running_vo2max != null ? String(latest.vo2max.running_vo2max) : '—'} sub={latest?.vo2max?.cycling_vo2max != null ? `cycling ${latest.vo2max.cycling_vo2max}` : undefined} />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ChartCard title="Sleep (hours)">
              <AreaChart data={sleepData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} minTickGap={24} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area type="monotone" dataKey="hours" stroke="#6366f1" fill="#6366f155" connectNulls />
              </AreaChart>
            </ChartCard>

            <ChartCard title="Body Battery (low–high)">
              <AreaChart data={dailyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} minTickGap={24} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area type="monotone" dataKey="bbHigh" stroke="#10b981" fill="#10b98133" connectNulls />
                <Area type="monotone" dataKey="bbLow" stroke="#f59e0b" fill="#f59e0b33" connectNulls />
              </AreaChart>
            </ChartCard>

            <ChartCard title="HRV (last-night avg)">
              <LineChart data={dailyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} minTickGap={24} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Line type="monotone" dataKey="hrv" stroke="#3b82f6" dot={false} connectNulls />
              </LineChart>
            </ChartCard>

            <ChartCard title="Resting HR (bpm)">
              <LineChart data={dailyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} minTickGap={24} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Line type="monotone" dataKey="rhr" stroke="#ef4444" dot={false} connectNulls />
              </LineChart>
            </ChartCard>

            <ChartCard title="Training Readiness">
              <LineChart data={dailyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} minTickGap={24} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Line type="monotone" dataKey="readiness" stroke="#a855f7" dot={false} connectNulls />
              </LineChart>
            </ChartCard>

            <ChartCard title="VO2max">
              <LineChart data={vo2Data}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} minTickGap={24} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Line type="monotone" dataKey="running" stroke="#f97316" dot={false} connectNulls />
                <Line type="monotone" dataKey="cycling" stroke="#0ea5e9" dot={false} connectNulls />
              </LineChart>
            </ChartCard>
          </div>
        </>
      ) : null}
    </main>
  );
}
