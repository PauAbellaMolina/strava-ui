'use client';

import Link from 'next/link';
import dynamic from 'next/dynamic';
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
import {
  fmtDate,
  fmtDuration,
  fmtElevation,
  fmtKm,
  fmtNumber,
  fmtPace,
  fmtSpeed,
} from '@/lib/format';

const ActivityRouteMap = dynamic(() => import('./ActivityRouteMap'), { ssr: false });

type Streams = {
  distance?: number[];
  time?: number[];
  altitude?: number[];
  heartrate?: number[];
  velocity_smooth?: number[];
  latlng?: [number, number][];
};

type Split = { km: number; time_s: number; pace_s_per_km: number };

type ActivityShape = {
  id: number;
  name: string;
  sport_type?: string;
  type?: string;
  start_date_local?: string;
  start_date?: string;
  location_city?: string | null;
  location_state?: string | null;
  location_country?: string | null;
  distance?: number;
  moving_time?: number;
  elapsed_time?: number;
  total_elevation_gain?: number;
  average_speed?: number;
  max_speed?: number;
  average_heartrate?: number;
  max_heartrate?: number;
  kudos_count?: number;
  comment_count?: number;
  description?: string | null;
  map?: { summary_polyline?: string | null; polyline?: string | null } | null;
};

const PACE_SPORTS = new Set(['Run', 'TrailRun', 'Walk', 'Hike', 'VirtualRun']);

function locationLabel(a: ActivityShape): string | null {
  const parts = [a.location_city, a.location_state, a.location_country].filter(
    (x): x is string => !!x,
  );
  return parts.length ? parts.join(', ') : null;
}

export default function ActivityDetailView({
  activity,
}: {
  activity: Record<string, unknown>;
}) {
  const a = activity as ActivityShape;
  const [streams, setStreams] = useState<Streams | null>(null);
  const [splits, setSplits] = useState<Split[] | null>(null);
  const [streamsLoading, setStreamsLoading] = useState(true);
  const [streamsError, setStreamsError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setStreamsLoading(true);
    setStreamsError(null);

    Promise.all([
      fetch(`/api/activities/${a.id}/streams`).then(async (r) => {
        if (!r.ok) throw new Error(`streams ${r.status}`);
        return r.json() as Promise<{ streams: Streams }>;
      }),
      fetch(`/api/activities/${a.id}`).then(async (r) => {
        if (!r.ok) throw new Error(`activity ${r.status}`);
        return r.json() as Promise<{ splits_km: Split[] | null }>;
      }),
    ])
      .then(([s, m]) => {
        if (cancelled) return;
        setStreams(s.streams);
        setSplits(m.splits_km);
      })
      .catch((e) => {
        if (cancelled) return;
        setStreamsError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (!cancelled) setStreamsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [a.id]);

  const sport = a.sport_type ?? a.type ?? 'Activity';
  const dateIso = a.start_date_local ?? a.start_date ?? null;
  const loc = locationLabel(a);
  const polylineStr = a.map?.summary_polyline ?? a.map?.polyline ?? null;
  const isPaceSport = PACE_SPORTS.has(sport);

  const elevationData = useMemo(() => {
    if (!streams?.altitude || !streams.distance) return null;
    const len = Math.min(streams.altitude.length, streams.distance.length);
    if (len < 2) return null;
    const step = Math.max(1, Math.floor(len / 400));
    const out: { km: number; alt: number }[] = [];
    for (let i = 0; i < len; i += step) {
      out.push({ km: streams.distance[i] / 1000, alt: streams.altitude[i] });
    }
    return out;
  }, [streams]);

  const elevationStats = useMemo(() => {
    if (!streams?.altitude?.length) return null;
    let min = Infinity;
    let max = -Infinity;
    for (const v of streams.altitude) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
    return { min: Math.round(min), max: Math.round(max) };
  }, [streams]);

  const hrData = useMemo(() => {
    if (!streams?.heartrate || !streams.distance) return null;
    const len = Math.min(streams.heartrate.length, streams.distance.length);
    if (len < 2) return null;
    const step = Math.max(1, Math.floor(len / 400));
    const out: { km: number; hr: number }[] = [];
    for (let i = 0; i < len; i += step) {
      out.push({ km: streams.distance[i] / 1000, hr: streams.heartrate[i] });
    }
    return out;
  }, [streams]);

  const hrStats = useMemo(() => {
    if (!streams?.heartrate?.length) return null;
    let sum = 0;
    let max = -Infinity;
    for (const v of streams.heartrate) {
      sum += v;
      if (v > max) max = v;
    }
    return { avg: Math.round(sum / streams.heartrate.length), max: Math.round(max) };
  }, [streams]);

  const paceData = useMemo(() => {
    if (!streams?.velocity_smooth || !streams.distance) return null;
    const len = Math.min(streams.velocity_smooth.length, streams.distance.length);
    if (len < 2) return null;
    const step = Math.max(1, Math.floor(len / 400));
    const out: { km: number; value: number }[] = [];
    for (let i = 0; i < len; i += step) {
      const v = streams.velocity_smooth[i];
      if (isPaceSport) {
        const pace = v > 0.3 ? 1000 / v : null;
        if (pace === null) continue;
        out.push({ km: streams.distance[i] / 1000, value: pace });
      } else {
        out.push({ km: streams.distance[i] / 1000, value: v * 3.6 });
      }
    }
    return out;
  }, [streams, isPaceSport]);

  const fastestSplitKm = useMemo(() => {
    if (!splits || splits.length === 0) return null;
    let best = splits[0];
    for (const s of splits) if (s.pace_s_per_km < best.pace_s_per_km) best = s;
    return best.km;
  }, [splits]);

  const stravaUrl = `https://www.strava.com/activities/${a.id}`;

  return (
    <main className="flex flex-1 flex-col px-6 py-8 max-w-5xl mx-auto w-full gap-8">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{a.name}</h1>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-neutral-600 dark:text-neutral-400">
          <span className="font-medium text-neutral-800 dark:text-neutral-200">{sport}</span>
          {dateIso && <span>·</span>}
          {dateIso && <span>{fmtDate(dateIso)}</span>}
          {loc && <span>·</span>}
          {loc && <span>{loc}</span>}
          <span>·</span>
          <a
            href={stravaUrl}
            target="_blank"
            rel="noreferrer"
            className="text-orange-600 hover:text-orange-700 font-medium"
          >
            Open on Strava ↗
          </a>
        </div>
        {a.description && (
          <p className="text-sm text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap pt-2">
            {a.description}
          </p>
        )}
      </header>

      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <StatCard label="Distance" value={a.distance != null ? fmtKm(a.distance) : '—'} />
        <StatCard
          label="Moving time"
          value={a.moving_time != null ? fmtDuration(a.moving_time) : '—'}
        />
        <StatCard
          label="Elevation"
          value={a.total_elevation_gain != null ? fmtElevation(a.total_elevation_gain) : '—'}
        />
        {isPaceSport ? (
          <StatCard
            label="Avg pace"
            value={
              a.average_speed && a.average_speed > 0 ? fmtPace(1000 / a.average_speed) : '—'
            }
          />
        ) : (
          <StatCard
            label="Avg speed"
            value={a.average_speed != null ? fmtSpeed(a.average_speed) : '—'}
          />
        )}
        <StatCard label="Kudos" value={a.kudos_count != null ? fmtNumber(a.kudos_count) : '—'} />
        <StatCard
          label="Comments"
          value={a.comment_count != null ? fmtNumber(a.comment_count) : '—'}
        />
      </section>

      {polylineStr && (
        <section>
          <SectionTitle>Route</SectionTitle>
          <div
            className="rounded-md overflow-hidden border border-neutral-200 dark:border-neutral-800"
            style={{ height: 400 }}
          >
            <ActivityRouteMap polylineStr={polylineStr} />
          </div>
        </section>
      )}

      {streamsLoading && (
        <div className="text-sm text-neutral-500">Loading detail…</div>
      )}

      {!streamsLoading && streamsError && (
        <div className="text-sm text-neutral-500">
          Detail streams unavailable.
        </div>
      )}

      {elevationData && elevationStats && (
        <section>
          <SectionTitle>
            Elevation
            <span className="ml-3 text-xs font-normal text-neutral-500">
              min {fmtElevation(elevationStats.min)} · max {fmtElevation(elevationStats.max)}
            </span>
          </SectionTitle>
          <div className="h-56 rounded-md border border-neutral-200 dark:border-neutral-800 p-3 bg-white dark:bg-neutral-950">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={elevationData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" strokeOpacity={0.3} />
                <XAxis
                  dataKey="km"
                  type="number"
                  domain={['dataMin', 'dataMax']}
                  tickFormatter={(v: number) => `${v.toFixed(1)}`}
                  tick={{ fontSize: 11 }}
                  stroke="#737373"
                />
                <YAxis
                  tick={{ fontSize: 11 }}
                  stroke="#737373"
                  tickFormatter={(v: number) => `${Math.round(v)}`}
                />
                <Tooltip
                  formatter={(v) => [`${Math.round(Number(v))} m`, 'Elevation']}
                  labelFormatter={(l) => `${Number(l).toFixed(2)} km`}
                />
                <Area
                  type="monotone"
                  dataKey="alt"
                  stroke="#f97316"
                  fill="#f97316"
                  fillOpacity={0.3}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {hrData && hrStats && (
        <section>
          <SectionTitle>
            Heart rate
            <span className="ml-3 text-xs font-normal text-neutral-500">
              avg {hrStats.avg} bpm · max {hrStats.max} bpm
            </span>
          </SectionTitle>
          <div className="h-56 rounded-md border border-neutral-200 dark:border-neutral-800 p-3 bg-white dark:bg-neutral-950">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={hrData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" strokeOpacity={0.3} />
                <XAxis
                  dataKey="km"
                  type="number"
                  domain={['dataMin', 'dataMax']}
                  tickFormatter={(v: number) => `${v.toFixed(1)}`}
                  tick={{ fontSize: 11 }}
                  stroke="#737373"
                />
                <YAxis tick={{ fontSize: 11 }} stroke="#737373" />
                <Tooltip
                  formatter={(v) => [`${Math.round(Number(v))} bpm`, 'HR']}
                  labelFormatter={(l) => `${Number(l).toFixed(2)} km`}
                />
                <Line type="monotone" dataKey="hr" stroke="#ef4444" dot={false} strokeWidth={1.5} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {paceData && paceData.length > 0 && (
        <section>
          <SectionTitle>{isPaceSport ? 'Pace' : 'Speed'}</SectionTitle>
          <div className="h-56 rounded-md border border-neutral-200 dark:border-neutral-800 p-3 bg-white dark:bg-neutral-950">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={paceData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" strokeOpacity={0.3} />
                <XAxis
                  dataKey="km"
                  type="number"
                  domain={['dataMin', 'dataMax']}
                  tickFormatter={(v: number) => `${v.toFixed(1)}`}
                  tick={{ fontSize: 11 }}
                  stroke="#737373"
                />
                <YAxis
                  tick={{ fontSize: 11 }}
                  stroke="#737373"
                  reversed={isPaceSport}
                  tickFormatter={(v: number) =>
                    isPaceSport ? fmtPace(v).replace(' /km', '') : `${Math.round(v)}`
                  }
                />
                <Tooltip
                  formatter={(v) => [
                    isPaceSport ? fmtPace(Number(v)) : `${Number(v).toFixed(1)} km/h`,
                    isPaceSport ? 'Pace' : 'Speed',
                  ]}
                  labelFormatter={(l) => `${Number(l).toFixed(2)} km`}
                />
                <Line
                  type="monotone"
                  dataKey="value"
                  stroke="#3b82f6"
                  dot={false}
                  strokeWidth={1.5}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {splits && splits.length > 0 && (
        <section>
          <SectionTitle>Splits</SectionTitle>
          <div className="rounded-md border border-neutral-200 dark:border-neutral-800 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-neutral-50 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400">
                <tr>
                  <th className="text-left px-4 py-2 font-medium">Km</th>
                  <th className="text-left px-4 py-2 font-medium">Time</th>
                  <th className="text-left px-4 py-2 font-medium">Pace</th>
                </tr>
              </thead>
              <tbody>
                {splits.map((s) => {
                  const isFastest = s.km === fastestSplitKm;
                  return (
                    <tr
                      key={s.km}
                      className={
                        isFastest
                          ? 'bg-orange-50 dark:bg-orange-950/30 border-t border-neutral-200 dark:border-neutral-800'
                          : 'border-t border-neutral-200 dark:border-neutral-800'
                      }
                    >
                      <td className="px-4 py-2 font-medium tabular-nums">{s.km}</td>
                      <td className="px-4 py-2 tabular-nums">{fmtDuration(s.time_s)}</td>
                      <td className="px-4 py-2 tabular-nums">{fmtPace(s.pace_s_per_km)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <footer className="pt-4 border-t border-neutral-200 dark:border-neutral-800">
        <Link
          href="/"
          className="text-sm text-neutral-600 dark:text-neutral-400 hover:text-orange-600"
        >
          ← Back to activities
        </Link>
      </footer>
    </main>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-neutral-200 dark:border-neutral-800 px-4 py-3 bg-white dark:bg-neutral-950">
      <div className="text-xs uppercase tracking-wide text-neutral-500">{label}</div>
      <div className="text-lg font-semibold tabular-nums mt-1">{value}</div>
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-base font-semibold tracking-tight mb-3 flex items-baseline">{children}</h2>
  );
}
