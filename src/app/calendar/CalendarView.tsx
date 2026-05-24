'use client';

import { useEffect, useMemo, useState } from 'react';
import CalendarHeatmap from 'react-calendar-heatmap';
import 'react-calendar-heatmap/dist/styles.css';

type Day = {
  date: string;
  count: number;
  distance_m: number;
  moving_time_s: number;
  elevation_m: number;
};

type Totals = {
  count: number;
  distance_m: number;
  moving_time_s: number;
  elevation_m: number;
  active_days: number;
};

type CalendarPayload = {
  year: number;
  days: Day[];
  years_available: number[];
  totals: Totals;
};

type DayActivity = {
  id: number;
  name: string;
  sport_type: string;
  distance_m: number;
  moving_time_s: number;
  total_elevation_gain: number;
  start_date_local: string;
};

type DayPayload = {
  date: string;
  activities: DayActivity[];
};

function fmtKm(meters: number) {
  return `${(meters / 1000).toFixed(1)} km`;
}

function fmtDuration(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function fmtElevation(meters: number) {
  return `${Math.round(meters).toLocaleString()} m`;
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * sorted.length)));
  return sorted[idx];
}

function isLeap(year: number) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export default function CalendarView() {
  const [data, setData] = useState<CalendarPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [year, setYear] = useState<number | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [dayData, setDayData] = useState<DayPayload | null>(null);
  const [dayLoading, setDayLoading] = useState(false);
  const [hovered, setHovered] = useState<Day | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const url = year !== null ? `/api/calendar?year=${year}` : '/api/calendar';
    fetch(url)
      .then((r) => r.json())
      .then((d: CalendarPayload) => {
        if (cancelled) return;
        setData(d);
        if (year === null) setYear(d.year);
        setSelectedDate(null);
        setDayData(null);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [year]);

  useEffect(() => {
    if (!selectedDate) {
      setDayData(null);
      return;
    }
    let cancelled = false;
    setDayLoading(true);
    fetch(`/api/calendar/day?date=${selectedDate}`)
      .then((r) => r.json())
      .then((d: DayPayload) => {
        if (cancelled) return;
        setDayData(d);
      })
      .finally(() => !cancelled && setDayLoading(false));
    return () => {
      cancelled = true;
    };
  }, [selectedDate]);

  const thresholds = useMemo(() => {
    if (!data || data.days.length === 0) return null;
    const dists = data.days.map((d) => d.distance_m).sort((a, b) => a - b);
    return {
      p25: percentile(dists, 25),
      p50: percentile(dists, 50),
      p75: percentile(dists, 75),
      p95: percentile(dists, 95),
    };
  }, [data]);

  const dayMap = useMemo(() => {
    const m = new Map<string, Day>();
    if (data) for (const d of data.days) m.set(d.date, d);
    return m;
  }, [data]);

  const activeYear = data?.year ?? year;
  const daysInYear = activeYear ? (isLeap(activeYear) ? 366 : 365) : 365;

  const classForValue = (value: { date: string; count?: number; distance_m?: number } | undefined) => {
    if (!value || !value.distance_m || !thresholds) return 'color-empty';
    const d = value.distance_m;
    if (d >= thresholds.p95) return 'color-scale-4';
    if (d >= thresholds.p75) return 'color-scale-3';
    if (d >= thresholds.p50) return 'color-scale-2';
    return 'color-scale-1';
  };

  return (
    <main className="flex flex-1 flex-col px-6 py-8 max-w-7xl mx-auto w-full">
      <style>{`
        .react-calendar-heatmap text { font-size: 6px; fill: rgb(115 115 115); }
        .dark .react-calendar-heatmap text { fill: rgb(163 163 163); }
        .react-calendar-heatmap .color-empty { fill: rgb(229 229 229); }
        .dark .react-calendar-heatmap .color-empty { fill: rgb(38 38 38); }
        .react-calendar-heatmap .color-scale-1 { fill: rgb(254 215 170); }
        .react-calendar-heatmap .color-scale-2 { fill: rgb(253 186 116); }
        .react-calendar-heatmap .color-scale-3 { fill: rgb(249 115 22); }
        .react-calendar-heatmap .color-scale-4 { fill: rgb(194 65 12); }
        .react-calendar-heatmap rect { rx: 2; ry: 2; cursor: pointer; }
        .react-calendar-heatmap rect:hover { stroke: rgb(23 23 23); stroke-width: 1px; }
        .dark .react-calendar-heatmap rect:hover { stroke: rgb(245 245 245); }
        .react-calendar-heatmap rect.selected-day { stroke: rgb(234 88 12); stroke-width: 1.5px; }
      `}</style>

      <header className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Calendar</h1>
        <p className="text-sm text-neutral-500">
          A year-at-a-glance view of your activity. Click a day to see details.
        </p>
      </header>

      <div className="flex gap-2 mb-6 flex-wrap">
        {(data?.years_available ?? []).map((y) => {
          const active = y === activeYear;
          return (
            <button
              key={y}
              onClick={() => setYear(y)}
              className={`px-3 py-1.5 rounded-md text-sm font-medium border transition-colors ${
                active
                  ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-neutral-100 dark:text-neutral-900 dark:border-neutral-100'
                  : 'border-neutral-300 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900'
              }`}
            >
              {y}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <StatCard
          label="Active days"
          value={`${data?.totals.active_days ?? 0} / ${daysInYear}`}
          sub="days with activity"
        />
        <StatCard
          label="Activities"
          value={(data?.totals.count ?? 0).toLocaleString()}
          sub="total this year"
        />
        <StatCard
          label="Distance"
          value={fmtKm(data?.totals.distance_m ?? 0)}
          sub="across all sports"
        />
        <StatCard
          label="Elevation"
          value={fmtElevation(data?.totals.elevation_m ?? 0)}
          sub="climbed"
        />
      </div>

      <div className="rounded-md border border-neutral-200 dark:border-neutral-800 p-4 bg-white dark:bg-neutral-900 mb-6">
        {loading && !data ? (
          <div className="text-sm text-neutral-500 py-12 text-center">Loading calendar...</div>
        ) : activeYear ? (
          <>
            <div className="mb-3 h-6 text-sm text-neutral-600 dark:text-neutral-400">
              {hovered ? (
                <span>
                  <span className="font-medium text-neutral-900 dark:text-neutral-100">
                    {fmtDate(hovered.date)}
                  </span>
                  {' · '}
                  {hovered.count} {hovered.count === 1 ? 'activity' : 'activities'}
                  {' · '}
                  {fmtKm(hovered.distance_m)}
                  {' · '}
                  {fmtDuration(hovered.moving_time_s)}
                </span>
              ) : (
                <span className="text-neutral-400 dark:text-neutral-500">
                  Hover a day for a quick summary.
                </span>
              )}
            </div>
            <CalendarHeatmap
              startDate={new Date(activeYear, 0, 1)}
              endDate={new Date(activeYear, 11, 31)}
              values={data?.days ?? []}
              classForValue={(value) => {
                const cls = classForValue(value as Day | undefined);
                if (value && selectedDate && (value as Day).date === selectedDate) {
                  return `${cls} selected-day`;
                }
                return cls;
              }}
              showWeekdayLabels
              onMouseOver={(_e, value) => {
                if (!value) {
                  setHovered(null);
                  return;
                }
                const v = value as { date: string };
                const found = dayMap.get(v.date);
                setHovered(found ?? null);
              }}
              onMouseLeave={() => setHovered(null)}
              onClick={(value) => {
                if (!value) return;
                const v = value as { date: string };
                if (!dayMap.has(v.date)) return;
                setSelectedDate(v.date);
              }}
            />
            <div className="mt-3 flex items-center justify-end gap-2 text-xs text-neutral-500">
              <span>Less</span>
              <span className="inline-block w-3 h-3 rounded-sm" style={{ background: 'rgb(229 229 229)' }} />
              <span className="inline-block w-3 h-3 rounded-sm" style={{ background: 'rgb(254 215 170)' }} />
              <span className="inline-block w-3 h-3 rounded-sm" style={{ background: 'rgb(253 186 116)' }} />
              <span className="inline-block w-3 h-3 rounded-sm" style={{ background: 'rgb(249 115 22)' }} />
              <span className="inline-block w-3 h-3 rounded-sm" style={{ background: 'rgb(194 65 12)' }} />
              <span>More</span>
            </div>
          </>
        ) : (
          <div className="text-sm text-neutral-500 py-12 text-center">No data available.</div>
        )}
      </div>

      <div className="rounded-md border border-neutral-200 dark:border-neutral-800 p-4 bg-white dark:bg-neutral-900">
        {!selectedDate ? (
          <p className="text-sm text-neutral-500 text-center py-8">
            Click a day on the calendar to see its activities.
          </p>
        ) : dayLoading ? (
          <p className="text-sm text-neutral-500 text-center py-8">Loading...</p>
        ) : (
          <>
            <h2 className="text-lg font-semibold mb-3">
              Activities on {fmtDate(selectedDate)}
            </h2>
            {!dayData || dayData.activities.length === 0 ? (
              <p className="text-sm text-neutral-500">No activities on this day.</p>
            ) : (
              <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {dayData.activities.map((a) => (
                  <li key={a.id} className="py-3 flex flex-wrap gap-x-6 gap-y-1 items-baseline">
                    <a
                      href={`https://www.strava.com/activities/${a.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium hover:underline"
                    >
                      {a.name}
                    </a>
                    <span className="text-xs uppercase tracking-wide text-neutral-500">
                      {a.sport_type}
                    </span>
                    <span className="text-sm text-neutral-600 dark:text-neutral-400">
                      {fmtKm(a.distance_m)}
                    </span>
                    <span className="text-sm text-neutral-600 dark:text-neutral-400">
                      {fmtDuration(a.moving_time_s)}
                    </span>
                    <span className="text-sm text-neutral-600 dark:text-neutral-400">
                      {fmtElevation(a.total_elevation_gain)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </main>
  );
}

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-md border border-neutral-200 dark:border-neutral-800 p-4 bg-white dark:bg-neutral-900">
      <div className="text-xs uppercase tracking-wide text-neutral-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tracking-tight">{value}</div>
      {sub && <div className="text-xs text-neutral-500 mt-0.5">{sub}</div>}
    </div>
  );
}
