'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import type { CachedActivity } from '@/lib/db';

type Athlete = { firstname: string; lastname: string; username: string | null };

type Visibility = 'everyone' | 'followers_only' | 'only_me';

type BulkUpdates = Partial<{
  visibility: Visibility;
  type: string;
  sport_type: string;
  commute: boolean;
  trainer: boolean;
  hide_from_home: boolean;
  name: string;
  description: string;
}>;

const VISIBILITY_OPTIONS: { value: Visibility | ''; label: string }[] = [
  { value: '', label: 'Any visibility' },
  { value: 'everyone', label: 'Everyone' },
  { value: 'followers_only', label: 'Followers only' },
  { value: 'only_me', label: 'Only me' },
];

function fmtDistance(meters: number) {
  return `${(meters / 1000).toFixed(2)} km`;
}

function fmtDuration(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

const VISIBILITY_BADGE: Record<string, string> = {
  everyone: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
  followers_only: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
  only_me: 'bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
};

export default function ActivityManager({
  athlete,
  initialCachedCount,
}: {
  athlete: Athlete;
  initialCachedCount: number;
}) {
  const [activities, setActivities] = useState<CachedActivity[]>([]);
  const [total, setTotal] = useState(initialCachedCount);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [visibilityFilter, setVisibilityFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkMessage, setBulkMessage] = useState<string | null>(null);
  const [queueInfo, setQueueInfo] = useState<{ visibility: string | null; count: number }>({
    visibility: null,
    count: 0,
  });
  const [, startTransition] = useTransition();

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  const refreshQueue = async () => {
    const r = await fetch('/api/visibility-queue');
    const d = (await r.json()) as { visibility: string | null; ids: number[] };
    setQueueInfo({ visibility: d.visibility, count: d.ids?.length ?? 0 });
  };

  useEffect(() => {
    refreshQueue();
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams({ limit: '500' });
    if (debouncedSearch) params.set('search', debouncedSearch);
    if (typeFilter) params.set('type', typeFilter);
    if (visibilityFilter) params.set('visibility', visibilityFilter);
    fetch(`/api/activities?${params.toString()}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        setActivities(data.activities);
        setTotal(data.total);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [debouncedSearch, typeFilter, visibilityFilter]);

  const types = useMemo(() => {
    const s = new Set<string>();
    for (const a of activities) s.add(a.type);
    return Array.from(s).sort();
  }, [activities]);

  const allSelected = activities.length > 0 && activities.every((a) => selected.has(a.id));

  const toggleAll = () => {
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(activities.map((a) => a.id)));
  };

  const toggleOne = (id: number) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  const runSync = async () => {
    setSyncing(true);
    setSyncMessage(null);
    try {
      const res = await fetch('/api/sync', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setSyncMessage(`Sync failed: ${data.error ?? res.status}`);
      } else {
        setSyncMessage(`Synced ${data.synced} activities.`);
        startTransition(() => {
          fetch(`/api/activities?limit=500`).then((r) => r.json()).then((d) => {
            setActivities(d.activities);
            setTotal(d.total);
          });
        });
      }
    } catch (e) {
      setSyncMessage(`Sync error: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSyncing(false);
    }
  };

  const refreshActivities = async () => {
    const params = new URLSearchParams({ limit: '500' });
    if (debouncedSearch) params.set('search', debouncedSearch);
    if (typeFilter) params.set('type', typeFilter);
    if (visibilityFilter) params.set('visibility', visibilityFilter);
    const r = await fetch(`/api/activities?${params.toString()}`);
    const d = await r.json();
    setActivities(d.activities);
    setTotal(d.total);
  };

  const applyBulk = async (updates: BulkUpdates) => {
    if (selected.size === 0 || Object.keys(updates).length === 0) return;
    setBulkBusy(true);
    const ids = Array.from(selected);
    const { visibility, ...apiUpdates } = updates;
    const messages: string[] = [];

    try {
      if (Object.keys(apiUpdates).length > 0) {
        setBulkMessage(`Updating ${ids.length} activities via Strava API...`);
        const res = await fetch('/api/activities/bulk', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ ids, updates: apiUpdates }),
        });
        const data = await res.json();
        if (!res.ok) messages.push(`API update failed: ${data.error ?? res.status}`);
        else messages.push(`API: ${data.succeeded}/${data.succeeded + data.failed} succeeded.`);
      }

      if (visibility) {
        const res = await fetch('/api/visibility-queue', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ visibility, ids }),
        });
        const data = await res.json();
        if (!res.ok) {
          messages.push(`Queue failed: ${data.error ?? res.status}`);
        } else {
          messages.push(
            `Queued ${data.queued} for visibility=${visibility}. Run \`npm run visibility\` in a terminal to apply.`,
          );
          await refreshQueue();
        }
      }

      setBulkMessage(messages.join(' '));
      if (Object.keys(apiUpdates).length > 0) {
        setSelected(new Set());
        await refreshActivities();
      }
    } catch (e) {
      setBulkMessage(`Error: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBulkBusy(false);
    }
  };

  const clearQueue = async () => {
    await fetch('/api/visibility-queue', { method: 'DELETE' });
    await refreshQueue();
  };

  return (
    <main className="flex flex-1 flex-col px-6 py-8 max-w-7xl mx-auto w-full">
      <header className="flex items-center justify-between mb-6 gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Strava UI</h1>
          <p className="text-sm text-neutral-500">
            Connected as {athlete.firstname} {athlete.lastname}
            {athlete.username ? ` (@${athlete.username})` : ''} · {total} activities cached
          </p>
        </div>
        <button
          onClick={runSync}
          disabled={syncing}
          className="rounded-md bg-orange-600 px-4 py-2 text-sm font-medium text-white hover:bg-orange-700 disabled:opacity-50"
        >
          {syncing ? 'Syncing...' : 'Sync activities'}
        </button>
      </header>

      {syncMessage && (
        <div className="mb-4 text-sm text-neutral-600 dark:text-neutral-400">{syncMessage}</div>
      )}

      {queueInfo.count > 0 && (
        <div className="mb-4 rounded-md border border-blue-300 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/30 p-4 flex items-start justify-between gap-4">
          <div className="text-sm">
            <p className="font-medium">
              {queueInfo.count} activities queued for visibility → {queueInfo.visibility}
            </p>
            <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
              Strava&apos;s API does not allow changing visibility, so this is applied by driving
              your real Arc browser. Quit Arc, then relaunch with{' '}
              <code className="bg-neutral-200 dark:bg-neutral-800 px-1.5 py-0.5 rounded">
                open -a Arc --args --remote-debugging-port=9222
              </code>
              , then run{' '}
              <code className="bg-neutral-200 dark:bg-neutral-800 px-1.5 py-0.5 rounded">
                npm run visibility
              </code>
              .
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={async () => {
                await refreshActivities();
                await refreshQueue();
              }}
              className="text-xs rounded-md border border-neutral-300 dark:border-neutral-700 px-2 py-1 hover:bg-white dark:hover:bg-neutral-900"
            >
              Refresh
            </button>
            <button
              onClick={clearQueue}
              className="text-xs rounded-md border border-neutral-300 dark:border-neutral-700 px-2 py-1 hover:bg-white dark:hover:bg-neutral-900"
            >
              Clear queue
            </button>
          </div>
        </div>
      )}

      <div className="flex gap-3 mb-4 flex-wrap">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name..."
          className="flex-1 min-w-[200px] rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2 text-sm"
        />
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2 text-sm"
        >
          <option value="">All types</option>
          {types.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <select
          value={visibilityFilter}
          onChange={(e) => setVisibilityFilter(e.target.value)}
          className="rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2 text-sm"
        >
          {VISIBILITY_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      {selected.size > 0 && (
        <BulkPanel
          count={selected.size}
          busy={bulkBusy}
          message={bulkMessage}
          onApply={applyBulk}
          onClear={() => setSelected(new Set())}
        />
      )}

      <div className="rounded-md border border-neutral-200 dark:border-neutral-800 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-neutral-100 dark:bg-neutral-900 text-left">
            <tr>
              <th className="w-10 px-3 py-2">
                <input type="checkbox" checked={allSelected} onChange={toggleAll} />
              </th>
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Type</th>
              <th className="px-3 py-2">Distance</th>
              <th className="px-3 py-2">Time</th>
              <th className="px-3 py-2">Visibility</th>
            </tr>
          </thead>
          <tbody>
            {loading && activities.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-8 text-center text-neutral-500">
                  Loading...
                </td>
              </tr>
            )}
            {!loading && activities.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-8 text-center text-neutral-500">
                  {total === 0
                    ? 'No activities cached yet. Click "Sync activities" to pull from Strava.'
                    : 'No activities match these filters.'}
                </td>
              </tr>
            )}
            {activities.map((a) => (
              <tr
                key={a.id}
                className="border-t border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900/50"
              >
                <td className="px-3 py-2">
                  <input
                    type="checkbox"
                    checked={selected.has(a.id)}
                    onChange={() => toggleOne(a.id)}
                  />
                </td>
                <td className="px-3 py-2 whitespace-nowrap text-neutral-600 dark:text-neutral-400">
                  {fmtDate(a.start_date_local)}
                </td>
                <td className="px-3 py-2">
                  <a
                    href={`https://www.strava.com/activities/${a.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium hover:underline"
                  >
                    {a.name}
                  </a>
                  {a.commute && (
                    <span className="ml-2 text-xs text-neutral-500 uppercase tracking-wide">
                      commute
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 text-neutral-600 dark:text-neutral-400">{a.type}</td>
                <td className="px-3 py-2 whitespace-nowrap">{fmtDistance(a.distance)}</td>
                <td className="px-3 py-2 whitespace-nowrap text-neutral-600 dark:text-neutral-400">
                  {fmtDuration(a.moving_time)}
                </td>
                <td className="px-3 py-2">
                  <span
                    className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                      VISIBILITY_BADGE[a.visibility] ?? ''
                    }`}
                  >
                    {a.visibility.replace('_', ' ')}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-neutral-500 mt-4">
        Showing {activities.length} of {total} matching activities.
      </p>
    </main>
  );
}

function BulkPanel({
  count,
  busy,
  message,
  onApply,
  onClear,
}: {
  count: number;
  busy: boolean;
  message: string | null;
  onApply: (updates: BulkUpdates) => void;
  onClear: () => void;
}) {
  const [visibility, setVisibility] = useState<Visibility | ''>('');
  const [type, setType] = useState('');
  const [commute, setCommute] = useState<'' | 'true' | 'false'>('');
  const [trainer, setTrainer] = useState<'' | 'true' | 'false'>('');

  const buildUpdates = (): BulkUpdates => {
    const u: BulkUpdates = {};
    if (visibility) u.visibility = visibility;
    if (type) {
      u.sport_type = type;
      u.type = type;
    }
    if (commute) u.commute = commute === 'true';
    if (trainer) u.trainer = trainer === 'true';
    return u;
  };

  const apply = () => {
    const updates = buildUpdates();
    if (Object.keys(updates).length === 0) return;
    onApply(updates);
  };

  return (
    <div className="mb-4 rounded-md border border-orange-300 bg-orange-50 dark:border-orange-900 dark:bg-orange-950/30 p-4">
      <div className="flex items-center justify-between mb-3">
        <p className="text-sm font-medium">
          {count} selected · bulk edit
        </p>
        <button
          onClick={onClear}
          className="text-xs text-neutral-600 hover:text-neutral-900 dark:text-neutral-400"
        >
          Clear selection
        </button>
      </div>
      <div className="flex flex-wrap gap-3 items-end">
        <label className="text-xs flex flex-col gap-1">
          <span className="text-neutral-600 dark:text-neutral-400">Visibility</span>
          <select
            value={visibility}
            onChange={(e) => setVisibility(e.target.value as Visibility | '')}
            className="rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-2 py-1.5 text-sm"
          >
            <option value="">— no change —</option>
            <option value="everyone">Everyone</option>
            <option value="followers_only">Followers only</option>
            <option value="only_me">Only me</option>
          </select>
        </label>
        <label className="text-xs flex flex-col gap-1">
          <span className="text-neutral-600 dark:text-neutral-400">Sport type</span>
          <input
            value={type}
            onChange={(e) => setType(e.target.value)}
            placeholder="e.g. Run, Ride, Walk"
            className="rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-2 py-1.5 text-sm w-40"
          />
        </label>
        <label className="text-xs flex flex-col gap-1">
          <span className="text-neutral-600 dark:text-neutral-400">Commute</span>
          <select
            value={commute}
            onChange={(e) => setCommute(e.target.value as '' | 'true' | 'false')}
            className="rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-2 py-1.5 text-sm"
          >
            <option value="">— no change —</option>
            <option value="true">Yes</option>
            <option value="false">No</option>
          </select>
        </label>
        <label className="text-xs flex flex-col gap-1">
          <span className="text-neutral-600 dark:text-neutral-400">Trainer</span>
          <select
            value={trainer}
            onChange={(e) => setTrainer(e.target.value as '' | 'true' | 'false')}
            className="rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-2 py-1.5 text-sm"
          >
            <option value="">— no change —</option>
            <option value="true">Yes</option>
            <option value="false">No</option>
          </select>
        </label>
        <button
          onClick={apply}
          disabled={busy}
          className="rounded-md bg-neutral-900 dark:bg-neutral-100 px-4 py-2 text-sm font-medium text-white dark:text-neutral-900 hover:opacity-90 disabled:opacity-50"
        >
          {busy ? 'Applying...' : `Apply to ${count}`}
        </button>
      </div>
      {message && (
        <p className="mt-3 text-xs text-neutral-600 dark:text-neutral-400">{message}</p>
      )}
    </div>
  );
}
