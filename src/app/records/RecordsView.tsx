'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  fmtDate,
  fmtDuration,
  fmtElevation,
  fmtKm,
  fmtNumber,
  fmtPace,
} from '@/lib/format';

type PaceRecord = {
  sport_type: string;
  distance_km: number;
  activity_id: number;
  name: string;
  moving_time_s: number;
  distance_m: number;
  start_date_local: string;
  pace_s_per_km: number;
};

type Streak = { days: number; start: string; end: string };

type SportStreak = {
  sport_type: string;
  longest_days: number;
  start: string;
  end: string;
};

type WindowRecord = {
  start?: string;
  end?: string;
  month?: string;
  year?: number;
  distance_m: number;
  count: number;
  moving_time_s: number;
};

type SingleRecord = {
  id: number;
  name: string;
  sport_type: string;
  start_date_local: string;
  distance_m?: number;
  moving_time_s?: number;
  total_elevation_gain?: number;
  kudos_count?: number;
} | null;

type Milestone = {
  label: string;
  distance_m: number;
  crossed_on: string;
};

type RecordsResponse = {
  year: 'all' | number;
  years_available: number[];
  pace_records: PaceRecord[];
  streak_current: Streak;
  streak_longest: Streak;
  streak_by_sport: SportStreak[];
  biggest_week: WindowRecord;
  biggest_month: WindowRecord;
  biggest_year: WindowRecord;
  longest_distance: SingleRecord;
  longest_time: SingleRecord;
  biggest_elevation: SingleRecord;
  highest_kudos: SingleRecord;
  milestones: Milestone[];
};

const BRACKET_LABELS: Record<string, string> = {
  '1': '1 km',
  '5': '5 km',
  '10': '10 km',
  '21.1': 'Half marathon',
  '42.2': 'Marathon',
};

export default function RecordsView() {
  const [data, setData] = useState<RecordsResponse | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const url = year ? `/api/records?year=${year}` : '/api/records';
    fetch(url)
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return (await r.json()) as RecordsResponse;
      })
      .then((d) => {
        if (cancelled) return;
        setData(d);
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
    if (!data) return [];
    return [...data.years_available].sort((a, b) => b - a);
  }, [data]);

  const paceBySport = useMemo(() => {
    if (!data) return new Map<string, PaceRecord[]>();
    const m = new Map<string, PaceRecord[]>();
    for (const r of data.pace_records) {
      const list = m.get(r.sport_type) ?? [];
      list.push(r);
      m.set(r.sport_type, list);
    }
    for (const list of m.values()) list.sort((a, b) => a.distance_km - b.distance_km);
    return m;
  }, [data]);

  return (
    <main className="flex flex-1 flex-col px-6 py-8 max-w-7xl mx-auto w-full">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Records</h1>
        <p className="text-sm text-neutral-500">
          {year ? `Personal records for ${year}` : 'All-time personal records'}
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
          Failed to load records: {error}
        </div>
      )}

      {loading && !data && <div className="text-sm text-neutral-500">Loading...</div>}

      {data && (
        <div className="flex flex-col gap-6">
          <Section title="Streaks">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <StreakCard label="Current streak" streak={data.streak_current} />
              <StreakCard label="Longest streak" streak={data.streak_longest} />
            </div>
            {data.streak_by_sport.length > 0 && (
              <div className="mt-4">
                <h3 className="text-xs uppercase tracking-wide text-neutral-500 mb-2">
                  Longest streak by sport
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-xs uppercase tracking-wide text-neutral-500">
                      <tr className="border-b border-neutral-200 dark:border-neutral-800">
                        <th className="text-left py-2 font-medium">Sport</th>
                        <th className="text-right py-2 font-medium">Days</th>
                        <th className="text-left py-2 pl-4 font-medium">Range</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.streak_by_sport.map((s) => (
                        <tr
                          key={s.sport_type}
                          className="border-b border-neutral-100 dark:border-neutral-900 last:border-0"
                        >
                          <td className="py-2">{s.sport_type}</td>
                          <td className="py-2 text-right font-medium">{s.longest_days}</td>
                          <td className="py-2 pl-4 text-neutral-500">
                            {fmtDate(s.start)} – {fmtDate(s.end)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </Section>

          <Section title="Pace records">
            {data.pace_records.length === 0 ? (
              <p className="text-sm text-neutral-500">No qualifying activities.</p>
            ) : (
              <div className="flex flex-col gap-6">
                {Array.from(paceBySport.entries()).map(([sport, list]) => (
                  <div key={sport}>
                    <h3 className="text-xs uppercase tracking-wide text-neutral-500 mb-2">
                      {sport}
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead className="text-xs uppercase tracking-wide text-neutral-500">
                          <tr className="border-b border-neutral-200 dark:border-neutral-800">
                            <th className="text-left py-2 font-medium">Distance</th>
                            <th className="text-left py-2 font-medium">Pace</th>
                            <th className="text-left py-2 font-medium">Activity</th>
                            <th className="text-left py-2 font-medium">Date</th>
                          </tr>
                        </thead>
                        <tbody>
                          {list.map((r) => (
                            <tr
                              key={`${r.sport_type}-${r.distance_km}`}
                              className="border-b border-neutral-100 dark:border-neutral-900 last:border-0"
                            >
                              <td className="py-2">
                                {BRACKET_LABELS[String(r.distance_km)] ?? `${r.distance_km} km`}
                              </td>
                              <td className="py-2 font-medium text-orange-600 dark:text-orange-500">
                                {fmtPace(r.pace_s_per_km)}
                              </td>
                              <td className="py-2">
                                <a
                                  href={`https://www.strava.com/activities/${r.activity_id}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="hover:underline"
                                >
                                  {r.name}
                                </a>
                                <span className="text-xs text-neutral-500 ml-2">
                                  ({fmtKm(r.distance_m)}, {fmtDuration(r.moving_time_s)})
                                </span>
                              </td>
                              <td className="py-2 text-neutral-500">
                                {fmtDate(r.start_date_local)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Section>

          <Section title="Biggest windows">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <WindowCard
                label="Biggest week"
                primary={fmtKm(data.biggest_week.distance_m)}
                meta={
                  data.biggest_week.distance_m > 0
                    ? `${fmtDate(data.biggest_week.start ?? '')} – ${fmtDate(
                        data.biggest_week.end ?? '',
                      )}`
                    : null
                }
                count={data.biggest_week.count}
                time={data.biggest_week.moving_time_s}
              />
              <WindowCard
                label="Biggest month"
                primary={fmtKm(data.biggest_month.distance_m)}
                meta={
                  data.biggest_month.month
                    ? formatMonthLabel(data.biggest_month.month)
                    : null
                }
                count={data.biggest_month.count}
                time={data.biggest_month.moving_time_s}
              />
              <WindowCard
                label="Biggest year"
                primary={fmtKm(data.biggest_year.distance_m)}
                meta={data.biggest_year.year ? String(data.biggest_year.year) : null}
                count={data.biggest_year.count}
                time={data.biggest_year.moving_time_s}
              />
            </div>
          </Section>

          <Section title="Single-activity records">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <SingleCard
                label="Longest distance"
                record={data.longest_distance}
                primary={
                  data.longest_distance
                    ? fmtKm(data.longest_distance.distance_m ?? 0)
                    : null
                }
              />
              <SingleCard
                label="Longest time"
                record={data.longest_time}
                primary={
                  data.longest_time
                    ? fmtDuration(data.longest_time.moving_time_s ?? 0)
                    : null
                }
              />
              <SingleCard
                label="Biggest elevation"
                record={data.biggest_elevation}
                primary={
                  data.biggest_elevation
                    ? fmtElevation(data.biggest_elevation.total_elevation_gain ?? 0)
                    : null
                }
              />
              <SingleCard
                label="Most kudos"
                record={data.highest_kudos}
                primary={
                  data.highest_kudos
                    ? fmtNumber(data.highest_kudos.kudos_count ?? 0)
                    : null
                }
              />
            </div>
          </Section>

          <Section title="Distance milestones">
            {data.milestones.length === 0 ? (
              <p className="text-sm text-neutral-500">No milestones crossed yet.</p>
            ) : (
              <ol className="flex flex-col">
                {data.milestones.map((m, idx) => (
                  <li
                    key={m.distance_m}
                    className="flex items-baseline gap-4 py-3 border-b border-neutral-100 dark:border-neutral-900 last:border-0"
                  >
                    <span className="text-xs text-neutral-400 tabular-nums w-6">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="text-lg font-semibold tracking-tight">{m.label}</span>
                    <span className="text-sm text-neutral-500 ml-auto">
                      crossed on {fmtDate(m.crossed_on)}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </Section>
        </div>
      )}
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-md border border-neutral-200 dark:border-neutral-800 p-4 bg-white dark:bg-neutral-900">
      <h2 className="text-sm font-medium mb-3">{title}</h2>
      {children}
    </section>
  );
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

function StreakCard({ label, streak }: { label: string; streak: Streak }) {
  return (
    <div className="rounded-md border border-neutral-200 dark:border-neutral-800 p-4 bg-neutral-50 dark:bg-neutral-950/40">
      <p className="text-xs uppercase tracking-wide text-neutral-500">{label}</p>
      <p className="text-4xl font-semibold tracking-tight mt-2">
        {streak.days}
        <span className="text-base font-normal text-neutral-500 ml-2">
          {streak.days === 1 ? 'day' : 'days'}
        </span>
      </p>
      <p className="text-xs text-neutral-500 mt-2">
        {streak.days > 0
          ? `${fmtDate(streak.start)} – ${fmtDate(streak.end)}`
          : 'No active streak'}
      </p>
    </div>
  );
}

function WindowCard({
  label,
  primary,
  meta,
  count,
  time,
}: {
  label: string;
  primary: string;
  meta: string | null;
  count: number;
  time: number;
}) {
  return (
    <div className="rounded-md border border-neutral-200 dark:border-neutral-800 p-4 bg-neutral-50 dark:bg-neutral-950/40">
      <p className="text-xs uppercase tracking-wide text-neutral-500">{label}</p>
      <p className="text-2xl font-semibold tracking-tight mt-1">{primary}</p>
      {meta && <p className="text-sm font-medium mt-1">{meta}</p>}
      <p className="text-xs text-neutral-500 mt-1">
        {fmtNumber(count)} activities · {fmtDuration(time)}
      </p>
    </div>
  );
}

function SingleCard({
  label,
  record,
  primary,
}: {
  label: string;
  record: SingleRecord;
  primary: string | null;
}) {
  return (
    <div className="rounded-md border border-neutral-200 dark:border-neutral-800 p-4 bg-neutral-50 dark:bg-neutral-950/40">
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
            {record.sport_type} · {fmtDate(record.start_date_local)}
          </p>
        </>
      ) : (
        <p className="text-sm text-neutral-500 mt-2">No data</p>
      )}
    </div>
  );
}

function formatMonthLabel(month: string): string {
  const [y, m] = month.split('-');
  const date = new Date(Number(y), Number(m) - 1, 1);
  return date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}
