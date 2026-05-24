'use client';

import { useEffect, useMemo, useState } from 'react';
import { fmtDate, fmtDuration, fmtElevation, fmtKm, fmtNumber } from '@/lib/format';

type Wrapped = {
  year: number;
  years_available: number[];
  totals: {
    count: number;
    distance_m: number;
    moving_time_s: number;
    elevation_m: number;
    kudos: number;
    active_days: number;
  };
  favorite_sport: { sport_type: string; count: number; distance_m: number } | null;
  sport_breakdown: Array<{ sport_type: string; count: number; distance_m: number }>;
  longest_activity: {
    id: number;
    name: string;
    distance_m: number;
    start_date_local: string;
    sport_type: string;
  } | null;
  biggest_climb: {
    id: number;
    name: string;
    total_elevation_gain: number;
    start_date_local: string;
    sport_type: string;
  } | null;
  fastest_activity: {
    id: number;
    name: string;
    average_speed: number;
    start_date_local: string;
    sport_type: string;
  } | null;
  longest_streak: { days: number; start: string; end: string };
  biggest_week: { start: string; end: string; distance_m: number; count: number };
  biggest_month: { month: string; distance_m: number; count: number };
  favorite_hour: { hour: number; count: number };
  favorite_weekday: { weekday: number; count: number };
  most_kudoed: { id: number; name: string; kudos_count: number; start_date_local: string } | null;
  top_locations: Array<{ location: string; count: number }>;
  comparison_prev_year: { distance_m_delta: number; count_delta: number } | null;
};

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const EARTH_KM = 40075;
const MARATHON_KM = 42.195;
const EVEREST_M = 8848;

export default function WrappedView() {
  const [data, setData] = useState<Wrapped | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const url = year ? `/api/wrapped?year=${year}` : '/api/wrapped';
    fetch(url)
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return (await r.json()) as Wrapped;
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

  if (loading && !data) {
    return (
      <main className="flex flex-1 items-center justify-center min-h-screen text-sm text-neutral-500">
        Loading your year...
      </main>
    );
  }

  if (error) {
    return (
      <main className="flex flex-1 items-center justify-center min-h-screen px-6">
        <div className="rounded-md border border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/30 p-4 text-sm">
          Failed to load wrapped: {error}
        </div>
      </main>
    );
  }

  if (!data) return null;

  if (data.years_available.length === 0) {
    return (
      <main className="flex flex-1 items-center justify-center min-h-screen px-6 text-center">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Nothing to wrap yet</h1>
          <p className="text-neutral-500 mt-2">Sync some activities and come back.</p>
        </div>
      </main>
    );
  }

  const distanceKm = data.totals.distance_m / 1000;
  const earthLaps = distanceKm / EARTH_KM;
  const marathons = distanceKm / MARATHON_KM;
  const everestRatio = data.totals.elevation_m / EVEREST_M;

  const distanceComparison =
    earthLaps >= 0.01
      ? `that's ${earthLaps >= 1 ? `${earthLaps.toFixed(2)} laps` : `${(earthLaps * 100).toFixed(1)}%`} around Earth`
      : `≈ ${marathons.toFixed(1)} marathons`;

  const elevationComparison =
    everestRatio >= 1
      ? `≈ ${everestRatio.toFixed(2)}× up Everest`
      : `${(everestRatio * 100).toFixed(1)}% of Everest`;

  const timeLabel = timeOfDayLabel(data.favorite_hour.hour);
  const hour12 = formatHour12(data.favorite_hour.hour);

  const deltaKm = data.comparison_prev_year
    ? data.comparison_prev_year.distance_m_delta / 1000
    : 0;
  const deltaPositive = deltaKm >= 0;

  return (
    <div className="relative">
      <div className="fixed top-0 left-0 right-0 z-30 flex justify-center pt-4 px-4 pointer-events-none">
        <div className="pointer-events-auto flex flex-wrap gap-2 rounded-full bg-black/30 backdrop-blur-md px-3 py-2 border border-white/10">
          {yearOptions.map((y) => (
            <button
              key={y}
              onClick={() => setYear(y)}
              className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                data.year === y
                  ? 'bg-white text-black'
                  : 'text-white/80 hover:bg-white/10'
              }`}
            >
              {y}
            </button>
          ))}
        </div>
      </div>

      <main className="h-screen overflow-y-scroll snap-y snap-mandatory">
        <Slide gradient="bg-gradient-to-br from-orange-500 via-rose-500 to-fuchsia-700">
          <p className="text-white/80 text-lg uppercase tracking-[0.3em] font-semibold drop-shadow">
            your year on strava
          </p>
          <h1 className="text-[clamp(6rem,22vw,18rem)] font-black tracking-tighter leading-none text-white drop-shadow-2xl">
            {data.year}
          </h1>
          <p className="mt-8 text-white/70 text-sm animate-pulse">scroll to begin ↓</p>
        </Slide>

        <Slide gradient="bg-gradient-to-br from-blue-600 via-indigo-700 to-purple-800">
          <Eyebrow>you moved</Eyebrow>
          <HeroNumber>{fmtNumber(data.totals.count)}</HeroNumber>
          <Subtitle>
            times across {data.sport_breakdown.length}{' '}
            {data.sport_breakdown.length === 1 ? 'sport' : 'different sports'}
          </Subtitle>
          <Detail>
            on {fmtNumber(data.totals.active_days)} different days
          </Detail>
        </Slide>

        <Slide gradient="bg-gradient-to-br from-emerald-500 via-teal-600 to-cyan-700">
          <Eyebrow>distance covered</Eyebrow>
          <HeroNumber>{fmtKm(data.totals.distance_m)}</HeroNumber>
          <Subtitle>{distanceComparison}</Subtitle>
          <Detail>≈ {marathons.toFixed(1)} marathons</Detail>
        </Slide>

        <Slide gradient="bg-gradient-to-br from-amber-400 via-orange-500 to-red-600">
          <Eyebrow>time in motion</Eyebrow>
          <HeroNumber>{fmtDuration(data.totals.moving_time_s)}</HeroNumber>
          <Subtitle>of moving time</Subtitle>
          <Detail>
            that's about{' '}
            {Math.round(data.totals.moving_time_s / 3600).toLocaleString()} hours of pure motion
          </Detail>
        </Slide>

        <Slide gradient="bg-gradient-to-br from-slate-700 via-slate-900 to-black">
          <Eyebrow>elevation climbed</Eyebrow>
          <HeroNumber>{fmtElevation(data.totals.elevation_m)}</HeroNumber>
          <Subtitle>vertical meters</Subtitle>
          <Detail>{elevationComparison}</Detail>
        </Slide>

        {data.favorite_sport && (
          <Slide gradient="bg-gradient-to-br from-rose-500 via-pink-600 to-fuchsia-700">
            <Eyebrow>your most-loved sport</Eyebrow>
            <HeroNumber className="text-[clamp(3rem,12vw,10rem)]">
              {data.favorite_sport.sport_type}
            </HeroNumber>
            <Subtitle>
              {fmtNumber(data.favorite_sport.count)} sessions ·{' '}
              {fmtKm(data.favorite_sport.distance_m)}
            </Subtitle>
          </Slide>
        )}

        {data.longest_activity && (
          <Slide gradient="bg-gradient-to-br from-sky-500 via-blue-700 to-indigo-900">
            <Eyebrow>your longest activity</Eyebrow>
            <HeroNumber className="text-[clamp(3rem,10vw,8rem)]">
              {data.longest_activity.name}
            </HeroNumber>
            <Subtitle>{fmtKm(data.longest_activity.distance_m)}</Subtitle>
            <Detail>
              {data.longest_activity.sport_type} ·{' '}
              {fmtDate(data.longest_activity.start_date_local)}
            </Detail>
          </Slide>
        )}

        {data.biggest_climb && (
          <Slide gradient="bg-gradient-to-br from-stone-700 via-zinc-800 to-neutral-950">
            <Eyebrow>your biggest climb</Eyebrow>
            <HeroNumber>{fmtElevation(data.biggest_climb.total_elevation_gain)}</HeroNumber>
            <Subtitle>{data.biggest_climb.name}</Subtitle>
            <Detail>
              {data.biggest_climb.sport_type} ·{' '}
              {fmtDate(data.biggest_climb.start_date_local)}
            </Detail>
          </Slide>
        )}

        {data.fastest_activity && (
          <Slide gradient="bg-gradient-to-br from-yellow-400 via-amber-500 to-orange-700">
            <Eyebrow>your fastest effort</Eyebrow>
            <HeroNumber>
              {(data.fastest_activity.average_speed * 3.6).toFixed(1)}
              <span className="text-[0.4em] font-bold ml-2">km/h</span>
            </HeroNumber>
            <Subtitle>{data.fastest_activity.name}</Subtitle>
            <Detail>
              {data.fastest_activity.sport_type} ·{' '}
              {fmtDate(data.fastest_activity.start_date_local)}
            </Detail>
          </Slide>
        )}

        {data.longest_streak.days > 1 && (
          <Slide gradient="bg-gradient-to-br from-emerald-600 via-green-700 to-lime-800">
            <Eyebrow>longest streak</Eyebrow>
            <HeroNumber>
              {data.longest_streak.days}
              <span className="text-[0.35em] font-bold ml-3">days</span>
            </HeroNumber>
            <Subtitle>in a row, no rest</Subtitle>
            <Detail>
              {fmtDate(data.longest_streak.start)} → {fmtDate(data.longest_streak.end)}
            </Detail>
          </Slide>
        )}

        {data.biggest_week.distance_m > 0 && (
          <Slide gradient="bg-gradient-to-br from-purple-600 via-violet-700 to-indigo-900">
            <Eyebrow>your biggest week</Eyebrow>
            <HeroNumber>{fmtKm(data.biggest_week.distance_m)}</HeroNumber>
            <Subtitle>in 7 days</Subtitle>
            <Detail>
              {fmtDate(data.biggest_week.start)} → {fmtDate(data.biggest_week.end)} ·{' '}
              {data.biggest_week.count} activities
            </Detail>
          </Slide>
        )}

        <Slide gradient="bg-gradient-to-br from-indigo-700 via-purple-800 to-pink-700">
          <Eyebrow>your rhythm</Eyebrow>
          <HeroNumber className="text-[clamp(3rem,12vw,10rem)]">
            {timeLabel}
          </HeroNumber>
          <Subtitle>athlete</Subtitle>
          <Detail>
            most starts at {hour12} · {fmtNumber(data.favorite_hour.count)} times
          </Detail>
        </Slide>

        <Slide gradient="bg-gradient-to-br from-cyan-500 via-sky-600 to-blue-800">
          <Eyebrow>your day</Eyebrow>
          <HeroNumber className="text-[clamp(3rem,14vw,12rem)]">
            {WEEKDAY_NAMES[data.favorite_weekday.weekday]}
          </HeroNumber>
          <Subtitle>
            {fmtNumber(data.favorite_weekday.count)} activities started here
          </Subtitle>
        </Slide>

        {data.top_locations.length > 0 && (
          <Slide gradient="bg-gradient-to-br from-teal-600 via-emerald-700 to-green-900">
            <Eyebrow>where you moved</Eyebrow>
            <div className="flex flex-col gap-3 mt-4 w-full max-w-2xl">
              {data.top_locations.map((loc, idx) => (
                <div
                  key={loc.location}
                  className="flex items-baseline justify-between border-b border-white/20 pb-2"
                >
                  <div className="flex items-baseline gap-4">
                    <span className="text-white/50 text-2xl font-bold tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="text-white text-3xl md:text-5xl font-bold tracking-tight">
                      {loc.location}
                    </span>
                  </div>
                  <span className="text-white/70 text-lg font-semibold">
                    {fmtNumber(loc.count)}
                  </span>
                </div>
              ))}
            </div>
          </Slide>
        )}

        {data.most_kudoed && (
          <Slide gradient="bg-gradient-to-br from-orange-500 via-amber-600 to-yellow-700">
            <Eyebrow>most kudoed</Eyebrow>
            <HeroNumber>
              {fmtNumber(data.most_kudoed.kudos_count)}
              <span className="text-[0.35em] font-bold ml-3">kudos</span>
            </HeroNumber>
            <Subtitle>{data.most_kudoed.name}</Subtitle>
            <Detail>{fmtDate(data.most_kudoed.start_date_local)}</Detail>
          </Slide>
        )}

        {data.comparison_prev_year && (
          <Slide
            gradient={
              deltaPositive
                ? 'bg-gradient-to-br from-green-500 via-emerald-600 to-teal-800'
                : 'bg-gradient-to-br from-rose-600 via-red-700 to-orange-800'
            }
          >
            <Eyebrow>versus {data.year - 1}</Eyebrow>
            <HeroNumber>
              {deltaPositive ? '+' : ''}
              {deltaKm.toFixed(0)}
              <span className="text-[0.35em] font-bold ml-2">km</span>
            </HeroNumber>
            <Subtitle>
              {deltaPositive ? 'further than last year' : 'less than last year'}
            </Subtitle>
            <Detail>
              {data.comparison_prev_year.count_delta >= 0 ? '+' : ''}
              {data.comparison_prev_year.count_delta} activities
            </Detail>
          </Slide>
        )}

        <Slide gradient="bg-gradient-to-br from-neutral-900 via-neutral-950 to-black">
          <Eyebrow>that's a wrap</Eyebrow>
          <HeroNumber className="text-[clamp(4rem,14vw,12rem)]">
            see you in {data.year + 1}
          </HeroNumber>
          <Subtitle>keep moving</Subtitle>
          <a
            href="/dashboard"
            className="mt-10 inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-black font-semibold shadow-lg hover:bg-white/90 transition-colors"
          >
            View dashboard →
          </a>
        </Slide>
      </main>
    </div>
  );
}

function Slide({
  gradient,
  children,
}: {
  gradient: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={`min-h-screen w-full flex flex-col items-center justify-center text-center px-6 snap-center ${gradient}`}
    >
      <div className="flex flex-col items-center justify-center max-w-5xl">{children}</div>
    </section>
  );
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-white/80 text-xs md:text-sm uppercase tracking-[0.3em] font-semibold mb-6 drop-shadow">
      {children}
    </p>
  );
}

function HeroNumber({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <h2
      className={`font-black tracking-tighter leading-none text-white drop-shadow-2xl ${
        className ?? 'text-[clamp(4rem,16vw,14rem)]'
      }`}
    >
      {children}
    </h2>
  );
}

function Subtitle({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-6 text-white text-2xl md:text-4xl font-semibold tracking-tight drop-shadow-lg">
      {children}
    </p>
  );
}

function Detail({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-3 text-white/80 text-base md:text-lg font-medium drop-shadow">{children}</p>
  );
}

function timeOfDayLabel(hour: number): string {
  if (hour >= 5 && hour <= 11) return 'morning';
  if (hour >= 12 && hour <= 16) return 'afternoon';
  if (hour >= 17 && hour <= 20) return 'evening';
  return 'night';
}

function formatHour12(hour: number): string {
  const period = hour >= 12 ? 'pm' : 'am';
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h}${period}`;
}
