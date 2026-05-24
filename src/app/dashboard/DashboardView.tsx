'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { fmtDuration, fmtElevation, fmtKm, fmtNumber, fmtSpeed } from '@/lib/format';

type Totals = {
  count: number;
  distance_m: number;
  moving_time_s: number;
  elevation_m: number;
  kudos: number;
};

type RecordActivity = {
  id: number;
  name: string;
  distance_m?: number;
  total_elevation_gain?: number;
  average_speed?: number;
  start_date_local: string;
  sport_type: string;
};

type Stats = {
  totals: Totals;
  longest: RecordActivity | null;
  fastest: RecordActivity | null;
  biggest_climb: RecordActivity | null;
  by_sport: Array<{ sport_type: string; count: number; distance_m: number; moving_time_s: number }>;
  by_month: Array<{
    month: string;
    count: number;
    distance_m: number;
    moving_time_s: number;
    elevation_m: number;
  }>;
  by_weekday: Array<{ weekday: number; count: number; distance_m: number }>;
  by_year: Array<{ year: number; count: number; distance_m: number }>;
  by_visibility: Array<{ visibility: string; count: number }>;
  years_available: number[];
};

const SPORT_COLORS = ['#f97316', '#ea580c', '#3b82f6', '#10b981', '#a855f7', '#eab308', '#737373'];
const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

const VIS_COLORS: Record<string, string> = {
  everyone: '#22c55e',
  followers_only: '#3b82f6',
  only_me: '#737373',
};

const VIS_LABELS: Record<string, string> = {
  everyone: 'Everyone',
  followers_only: 'Followers only',
  only_me: 'Only me',
};

export default function DashboardView() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const url = year ? `/api/stats?year=${year}` : '/api/stats';
    fetch(url)
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return (await r.json()) as Stats;
      })
      .then((data) => {
        if (cancelled) return;
        setStats(data);
      })
      .catch((e) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [year]);

  const yearOptions = useMemo(() => {
    if (!stats) return [];
    return [...stats.years_available].sort((a, b) => b - a);
  }, [stats]);

  const monthlyData = useMemo(() => {
    if (!stats) return [];
    return stats.by_month.map((m) => ({
      month: m.month,
      label: formatMonthLabel(m.month),
      km: +(m.distance_m / 1000).toFixed(1),
      elevation: Math.round(m.elevation_m),
    }));
  }, [stats]);

  const yearlyData = useMemo(() => {
    if (!stats) return [];
    return stats.by_year.map((y) => ({
      year: String(y.year),
      km: +(y.distance_m / 1000).toFixed(1),
    }));
  }, [stats]);

  const sportData = useMemo(() => {
    if (!stats) return [];
    const sorted = [...stats.by_sport].sort((a, b) => b.distance_m - a.distance_m);
    const top = sorted.slice(0, 6);
    const rest = sorted.slice(6);
    const data = top.map((s) => ({
      name: s.sport_type,
      value: +(s.distance_m / 1000).toFixed(1),
    }));
    if (rest.length > 0) {
      const otherKm = rest.reduce((sum, s) => sum + s.distance_m, 0) / 1000;
      data.push({ name: 'Other', value: +otherKm.toFixed(1) });
    }
    return data;
  }, [stats]);

  const weekdayData = useMemo(() => {
    if (!stats) return [];
    const map = new Map(stats.by_weekday.map((w) => [w.weekday, w.distance_m]));
    return WEEKDAY_ORDER.map((wd) => ({
      day: WEEKDAY_LABELS[wd],
      km: +((map.get(wd) ?? 0) / 1000).toFixed(1),
    }));
  }, [stats]);

  const visibilityData = useMemo(() => {
    if (!stats) return { items: [], total: 0 };
    const total = stats.by_visibility.reduce((s, v) => s + v.count, 0);
    return { items: stats.by_visibility, total };
  }, [stats]);

  const showYearChart = year === null && yearlyData.length > 0;

  return (
    <main className="flex flex-1 flex-col px-6 py-8 max-w-7xl mx-auto w-full">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <p className="text-sm text-neutral-500">
          {year ? `Stats for ${year}` : 'All-time stats'}
        </p>
      </header>

      <div className="flex flex-wrap gap-2 mb-6">
        <YearPill active={year === null} onClick={() => setYear(null)}>
          All time
        </YearPill>
        {yearOptions.map((y) => (
          <YearPill key={y} active={year === y} onClick={() => setYear(y)}>
            {y}
          </YearPill>
        ))}
      </div>

      {error && (
        <div className="mb-6 rounded-md border border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/30 p-4 text-sm">
          Failed to load stats: {error}
        </div>
      )}

      {loading && !stats && (
        <div className="text-sm text-neutral-500">Loading...</div>
      )}

      {stats && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <StatCard
              label="Total distance"
              value={fmtKm(stats.totals.distance_m)}
              subtitle={`${fmtNumber(stats.totals.count)} activities`}
            />
            <StatCard
              label="Total time"
              value={fmtDuration(stats.totals.moving_time_s)}
              subtitle={
                stats.totals.count > 0
                  ? `${fmtDuration(stats.totals.moving_time_s / stats.totals.count)} avg`
                  : '—'
              }
            />
            <StatCard
              label="Elevation gain"
              value={fmtElevation(stats.totals.elevation_m)}
              subtitle="vertical"
            />
            <StatCard
              label="Kudos"
              value={fmtNumber(stats.totals.kudos)}
              subtitle={
                stats.totals.count > 0
                  ? `${(stats.totals.kudos / stats.totals.count).toFixed(1)} avg`
                  : '—'
              }
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
            <RecordCard
              label="Longest activity"
              record={stats.longest}
              primary={stats.longest ? fmtKm(stats.longest.distance_m ?? 0) : null}
            />
            <RecordCard
              label="Fastest activity"
              record={stats.fastest}
              primary={stats.fastest ? fmtSpeed(stats.fastest.average_speed ?? 0) : null}
            />
            <RecordCard
              label="Biggest climb"
              record={stats.biggest_climb}
              primary={
                stats.biggest_climb
                  ? fmtElevation(stats.biggest_climb.total_elevation_gain ?? 0)
                  : null
              }
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
            <ChartCard title="Monthly distance">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={monthlyData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgb(229 229 229 / 0.5)" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: 'currentColor' }}
                    tickLine={false}
                    stroke="rgb(115 115 115)"
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: 'currentColor' }}
                    tickLine={false}
                    stroke="rgb(115 115 115)"
                    width={40}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value) => [`${value} km`, 'Distance']}
                  />
                  <Line
                    type="monotone"
                    dataKey="km"
                    stroke="#f97316"
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 4 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title={showYearChart ? 'Distance by year' : 'Volume by month'}>
              <ResponsiveContainer width="100%" height="100%">
                {showYearChart ? (
                  <BarChart
                    data={yearlyData}
                    margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgb(229 229 229 / 0.5)" />
                    <XAxis
                      dataKey="year"
                      tick={{ fontSize: 11, fill: 'currentColor' }}
                      tickLine={false}
                      stroke="rgb(115 115 115)"
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: 'currentColor' }}
                      tickLine={false}
                      stroke="rgb(115 115 115)"
                      width={40}
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(value) => [`${value} km`, 'Distance']}
                    />
                    <Bar dataKey="km" fill="#f97316" radius={[4, 4, 0, 0]} />
                  </BarChart>
                ) : (
                  <BarChart
                    data={monthlyData}
                    margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgb(229 229 229 / 0.5)" />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: 'currentColor' }}
                      tickLine={false}
                      stroke="rgb(115 115 115)"
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: 'currentColor' }}
                      tickLine={false}
                      stroke="rgb(115 115 115)"
                      width={40}
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(value) => [`${value} km`, 'Distance']}
                    />
                    <Bar dataKey="km" fill="#f97316" radius={[4, 4, 0, 0]} />
                  </BarChart>
                )}
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title="Distance by sport">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value, name) => [`${value} km`, name]}
                  />
                  <Pie
                    data={sportData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={90}
                    paddingAngle={2}
                  >
                    {sportData.map((_, idx) => (
                      <Cell
                        key={idx}
                        fill={SPORT_COLORS[idx % SPORT_COLORS.length]}
                        stroke="none"
                      />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-xs">
                {sportData.map((s, idx) => (
                  <div key={s.name} className="flex items-center gap-1.5">
                    <span
                      className="inline-block w-2.5 h-2.5 rounded-sm"
                      style={{ backgroundColor: SPORT_COLORS[idx % SPORT_COLORS.length] }}
                    />
                    <span className="text-neutral-600 dark:text-neutral-400">
                      {s.name} · {s.value} km
                    </span>
                  </div>
                ))}
              </div>
            </ChartCard>

            <ChartCard title="Distance by weekday">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={weekdayData}
                  layout="vertical"
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgb(229 229 229 / 0.5)" />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 11, fill: 'currentColor' }}
                    tickLine={false}
                    stroke="rgb(115 115 115)"
                  />
                  <YAxis
                    type="category"
                    dataKey="day"
                    tick={{ fontSize: 11, fill: 'currentColor' }}
                    tickLine={false}
                    stroke="rgb(115 115 115)"
                    width={40}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value) => [`${value} km`, 'Distance']}
                  />
                  <Bar dataKey="km" fill="#404040" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>

          <div className="rounded-md border border-neutral-200 dark:border-neutral-800 p-4 bg-white dark:bg-neutral-900">
            <h3 className="text-sm font-medium mb-3">Visibility breakdown</h3>
            {visibilityData.total === 0 ? (
              <p className="text-xs text-neutral-500">No activities</p>
            ) : (
              <>
                <div className="flex h-3 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
                  {visibilityData.items.map((v) => (
                    <div
                      key={v.visibility}
                      style={{
                        width: `${(v.count / visibilityData.total) * 100}%`,
                        backgroundColor: VIS_COLORS[v.visibility] ?? '#737373',
                      }}
                      title={`${VIS_LABELS[v.visibility] ?? v.visibility}: ${v.count}`}
                    />
                  ))}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-xs">
                  {visibilityData.items.map((v) => (
                    <div key={v.visibility} className="flex items-center gap-1.5">
                      <span
                        className="inline-block w-2.5 h-2.5 rounded-sm"
                        style={{ backgroundColor: VIS_COLORS[v.visibility] ?? '#737373' }}
                      />
                      <span className="text-neutral-600 dark:text-neutral-400">
                        {VIS_LABELS[v.visibility] ?? v.visibility} · {fmtNumber(v.count)} (
                        {((v.count / visibilityData.total) * 100).toFixed(0)}%)
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </>
      )}
    </main>
  );
}

const tooltipStyle: React.CSSProperties = {
  backgroundColor: 'rgb(23 23 23)',
  border: '1px solid rgb(64 64 64)',
  borderRadius: 6,
  color: 'rgb(245 245 245)',
  fontSize: 12,
};

function formatMonthLabel(month: string): string {
  const [y, m] = month.split('-');
  const date = new Date(Number(y), Number(m) - 1, 1);
  return date.toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
}

function YearPill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
        active
          ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
          : 'border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900'
      }`}
    >
      {children}
    </button>
  );
}

function StatCard({
  label,
  value,
  subtitle,
}: {
  label: string;
  value: string;
  subtitle: string;
}) {
  return (
    <div className="rounded-md border border-neutral-200 dark:border-neutral-800 p-4 bg-white dark:bg-neutral-900">
      <p className="text-xs uppercase tracking-wide text-neutral-500">{label}</p>
      <p className="text-2xl font-semibold tracking-tight mt-1">{value}</p>
      <p className="text-xs text-neutral-500 mt-1">{subtitle}</p>
    </div>
  );
}

function RecordCard({
  label,
  record,
  primary,
}: {
  label: string;
  record: RecordActivity | null;
  primary: string | null;
}) {
  return (
    <div className="rounded-md border border-neutral-200 dark:border-neutral-800 p-4 bg-white dark:bg-neutral-900">
      <p className="text-xs uppercase tracking-wide text-neutral-500">{label}</p>
      {record && primary ? (
        <>
          <p className="text-2xl font-semibold tracking-tight mt-1">{primary}</p>
          <a
            href={`https://www.strava.com/activities/${record.id}`}
            target="_blank"
            rel="noreferrer"
            className="text-sm font-medium hover:underline mt-1 inline-block"
          >
            {record.name}
          </a>
          <p className="text-xs text-neutral-500 mt-0.5">
            {record.sport_type} ·{' '}
            {new Date(record.start_date_local).toLocaleDateString(undefined, {
              year: 'numeric',
              month: 'short',
              day: 'numeric',
            })}
          </p>
        </>
      ) : (
        <p className="text-sm text-neutral-500 mt-2">No data</p>
      )}
    </div>
  );
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-md border border-neutral-200 dark:border-neutral-800 p-4 bg-white dark:bg-neutral-900 flex flex-col">
      <h3 className="text-sm font-medium mb-3">{title}</h3>
      <div className="flex-1" style={{ minHeight: 260 }}>
        {children}
      </div>
    </div>
  );
}
