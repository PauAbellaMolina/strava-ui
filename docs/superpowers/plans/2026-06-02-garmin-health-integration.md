# Garmin Health Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pull personal Garmin health data (sleep, Body Battery, HRV, stress, training readiness, resting HR, daily activity basics, VO2max) into the local strava-ui app via the user's already-logged-in browser, store it in SQLite, and surface it on a new Health page.

**Architecture:** A Node CLI script (`scripts/garmin-sync.mjs`) connects to the user's running Arc browser over CDP (mirroring `scripts/visibility-tool.mjs`), captures the `Authorization: Bearer` header from one of Garmin Connect's own XHRs, then replays it against Garmin's internal JSON endpoints across a date range. Results are normalized by pure functions and upserted into new `garmin_*` tables in the existing `data/strava.db`. A new `/api/garmin` route reads the tables and a new `/health` page renders snapshot cards + recharts trend charts.

**Tech Stack:** Node + Playwright (CDP), better-sqlite3, Next.js 16 App Router, React 19, recharts, `node --test` for unit tests.

**Reference docs the engineer should skim:**
- `docs/superpowers/specs/2026-06-02-garmin-health-integration-design.md` (the spec)
- `scripts/visibility-tool.mjs` (the CDP pattern to mirror)
- `src/lib/db.ts` (DB conventions: `getDb()`, upsert-on-conflict, WAL)
- `src/app/dashboard/DashboardView.tsx` + `src/app/api/stats/route.ts` (client-fetch + API + recharts conventions)

**Note on Garmin endpoints:** exact paths/field names drift over time. Task 4 includes a live `--inspect` step to confirm the real endpoints before relying on them. The paths and field names below are the best-known current shapes; if `--inspect` shows different ones, update the fetch URLs and the normalizers' field access accordingly (the normalizers are written defensively to tolerate missing fields).

---

### Task 1: npm script + shared Garmin store (schema + upserts)

**Files:**
- Create: `scripts/garmin-store.mjs`
- Modify: `package.json` (scripts block)

- [ ] **Step 1: Add the npm script**

In `package.json`, add to `"scripts"` (after the existing `"visibility"` line):

```json
    "garmin:sync": "node scripts/garmin-sync.mjs"
```

- [ ] **Step 2: Create the shared store module**

Create `scripts/garmin-store.mjs`. This is the single source of truth for the Garmin schema and writes, used by the sync script. (`src/lib/garmin-db.ts` in Task 5 re-declares the same DDL for the read side, guarded by `IF NOT EXISTS` — keep the two DDL strings identical.)

```js
import Database from 'better-sqlite3';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const DB_PATH = join(process.cwd(), 'data', 'strava.db');

export const GARMIN_SCHEMA = `
CREATE TABLE IF NOT EXISTS garmin_daily (
  date TEXT PRIMARY KEY,
  steps INTEGER,
  floors INTEGER,
  intensity_minutes INTEGER,
  calories INTEGER,
  resting_hr INTEGER,
  stress_avg INTEGER,
  body_battery_high INTEGER,
  body_battery_low INTEGER,
  hrv_last_night_avg INTEGER,
  hrv_status TEXT,
  readiness_score INTEGER,
  readiness_level TEXT,
  raw_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS garmin_sleep (
  date TEXT PRIMARY KEY,
  total_seconds INTEGER,
  deep_seconds INTEGER,
  light_seconds INTEGER,
  rem_seconds INTEGER,
  awake_seconds INTEGER,
  sleep_score INTEGER,
  raw_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS garmin_vo2max (
  date TEXT PRIMARY KEY,
  running_vo2max REAL,
  cycling_vo2max REAL,
  raw_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
`;

export function openDb() {
  if (!existsSync(DB_PATH)) {
    throw new Error(`Database not found at ${DB_PATH}. Run the Strava UI at least once first.`);
  }
  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.exec(GARMIN_SCHEMA);
  return db;
}

// Daily upsert uses COALESCE so a missing source (e.g. HRV failed for one date)
// never wipes columns populated by another source.
export function upsertDaily(db, row) {
  db.prepare(
    `INSERT INTO garmin_daily (
       date, steps, floors, intensity_minutes, calories, resting_hr, stress_avg,
       body_battery_high, body_battery_low, hrv_last_night_avg, hrv_status,
       readiness_score, readiness_level, raw_json, updated_at
     ) VALUES (
       @date, @steps, @floors, @intensity_minutes, @calories, @resting_hr, @stress_avg,
       @body_battery_high, @body_battery_low, @hrv_last_night_avg, @hrv_status,
       @readiness_score, @readiness_level, @raw_json, @updated_at
     )
     ON CONFLICT(date) DO UPDATE SET
       steps = COALESCE(excluded.steps, steps),
       floors = COALESCE(excluded.floors, floors),
       intensity_minutes = COALESCE(excluded.intensity_minutes, intensity_minutes),
       calories = COALESCE(excluded.calories, calories),
       resting_hr = COALESCE(excluded.resting_hr, resting_hr),
       stress_avg = COALESCE(excluded.stress_avg, stress_avg),
       body_battery_high = COALESCE(excluded.body_battery_high, body_battery_high),
       body_battery_low = COALESCE(excluded.body_battery_low, body_battery_low),
       hrv_last_night_avg = COALESCE(excluded.hrv_last_night_avg, hrv_last_night_avg),
       hrv_status = COALESCE(excluded.hrv_status, hrv_status),
       readiness_score = COALESCE(excluded.readiness_score, readiness_score),
       readiness_level = COALESCE(excluded.readiness_level, readiness_level),
       raw_json = excluded.raw_json,
       updated_at = excluded.updated_at`,
  ).run(row);
}

export function upsertSleep(db, row) {
  db.prepare(
    `INSERT INTO garmin_sleep (
       date, total_seconds, deep_seconds, light_seconds, rem_seconds, awake_seconds,
       sleep_score, raw_json, updated_at
     ) VALUES (
       @date, @total_seconds, @deep_seconds, @light_seconds, @rem_seconds, @awake_seconds,
       @sleep_score, @raw_json, @updated_at
     )
     ON CONFLICT(date) DO UPDATE SET
       total_seconds = excluded.total_seconds,
       deep_seconds = excluded.deep_seconds,
       light_seconds = excluded.light_seconds,
       rem_seconds = excluded.rem_seconds,
       awake_seconds = excluded.awake_seconds,
       sleep_score = excluded.sleep_score,
       raw_json = excluded.raw_json,
       updated_at = excluded.updated_at`,
  ).run(row);
}

export function upsertVo2max(db, row) {
  db.prepare(
    `INSERT INTO garmin_vo2max (
       date, running_vo2max, cycling_vo2max, raw_json, updated_at
     ) VALUES (
       @date, @running_vo2max, @cycling_vo2max, @raw_json, @updated_at
     )
     ON CONFLICT(date) DO UPDATE SET
       running_vo2max = COALESCE(excluded.running_vo2max, running_vo2max),
       cycling_vo2max = COALESCE(excluded.cycling_vo2max, cycling_vo2max),
       raw_json = excluded.raw_json,
       updated_at = excluded.updated_at`,
  ).run(row);
}
```

- [ ] **Step 3: Verify it loads and creates tables**

Run: `node -e "import('./scripts/garmin-store.mjs').then(m => { const db = m.openDb(); console.log(db.prepare(\"SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'garmin_%'\").all()); })"`
Expected: prints `[ { name: 'garmin_daily' }, { name: 'garmin_sleep' }, { name: 'garmin_vo2max' } ]` (order may vary).

- [ ] **Step 4: Commit**

```bash
git add package.json scripts/garmin-store.mjs
git commit -m "feat(garmin): add SQLite store module and npm sync script"
```

---

### Task 2: Pure normalizer functions (TDD)

These are the only pieces with real logic, so they get full unit tests. Each takes a raw API payload and returns a flat object with our column names, tolerating missing fields by returning `null`.

**Files:**
- Create: `scripts/garmin-normalize.mjs`
- Test: `scripts/garmin-normalize.test.mjs`

- [ ] **Step 1: Write the failing test**

Create `scripts/garmin-normalize.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeDailySummary,
  normalizeHrv,
  normalizeReadiness,
  normalizeSleep,
  normalizeVo2max,
} from './garmin-normalize.mjs';

test('normalizeDailySummary extracts daily fields', () => {
  const raw = {
    totalSteps: 8421,
    floorsAscended: 12,
    moderateIntensityMinutes: 20,
    vigorousIntensityMinutes: 15,
    totalKilocalories: 2310,
    restingHeartRate: 52,
    averageStressLevel: 33,
    bodyBatteryHighestValue: 88,
    bodyBatteryLowestValue: 24,
  };
  assert.deepEqual(normalizeDailySummary(raw), {
    steps: 8421,
    floors: 12,
    intensity_minutes: 50,
    calories: 2310,
    resting_hr: 52,
    stress_avg: 33,
    body_battery_high: 88,
    body_battery_low: 24,
  });
});

test('normalizeDailySummary tolerates missing fields', () => {
  assert.deepEqual(normalizeDailySummary({}), {
    steps: null,
    floors: null,
    intensity_minutes: null,
    calories: null,
    resting_hr: null,
    stress_avg: null,
    body_battery_high: null,
    body_battery_low: null,
  });
});

test('normalizeHrv reads summary', () => {
  assert.deepEqual(
    normalizeHrv({ hrvSummary: { lastNightAvg: 41, status: 'BALANCED' } }),
    { hrv_last_night_avg: 41, hrv_status: 'BALANCED' },
  );
  assert.deepEqual(normalizeHrv(null), { hrv_last_night_avg: null, hrv_status: null });
});

test('normalizeReadiness reads first array element', () => {
  assert.deepEqual(
    normalizeReadiness([{ score: 72, level: 'MODERATE' }]),
    { readiness_score: 72, readiness_level: 'MODERATE' },
  );
  assert.deepEqual(normalizeReadiness([]), { readiness_score: null, readiness_level: null });
});

test('normalizeSleep reads dailySleepDTO + score', () => {
  const raw = {
    dailySleepDTO: {
      sleepTimeSeconds: 27000,
      deepSleepSeconds: 6000,
      lightSleepSeconds: 15000,
      remSleepSeconds: 5000,
      awakeSleepSeconds: 1000,
      sleepScores: { overall: { value: 81 } },
    },
  };
  assert.deepEqual(normalizeSleep(raw), {
    total_seconds: 27000,
    deep_seconds: 6000,
    light_seconds: 15000,
    rem_seconds: 5000,
    awake_seconds: 1000,
    sleep_score: 81,
  });
});

test('normalizeVo2max reads running and cycling', () => {
  const raw = [
    { generic: { vo2MaxPreciseValue: 51.2 }, cycling: { vo2MaxPreciseValue: 48.0 } },
  ];
  assert.deepEqual(normalizeVo2max(raw), { running_vo2max: 51.2, cycling_vo2max: 48.0 });
  assert.deepEqual(normalizeVo2max([]), { running_vo2max: null, cycling_vo2max: null });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test scripts/garmin-normalize.test.mjs`
Expected: FAIL — cannot find module `./garmin-normalize.mjs` (or "is not a function").

- [ ] **Step 3: Write the implementation**

Create `scripts/garmin-normalize.mjs`:

```js
// Pure helpers: raw Garmin JSON -> flat row objects with our column names.
// Every accessor tolerates missing/undefined input and yields null.

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const int = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null);
const str = (v) => (typeof v === 'string' && v.length > 0 ? v : null);

export function normalizeDailySummary(raw) {
  const r = raw ?? {};
  const moderate = num(r.moderateIntensityMinutes) ?? 0;
  const vigorous = num(r.vigorousIntensityMinutes) ?? 0;
  const intensity =
    r.moderateIntensityMinutes == null && r.vigorousIntensityMinutes == null
      ? null
      : moderate + vigorous;
  return {
    steps: int(r.totalSteps),
    floors: int(r.floorsAscended),
    intensity_minutes: intensity,
    calories: int(r.totalKilocalories),
    resting_hr: int(r.restingHeartRate),
    stress_avg: int(r.averageStressLevel),
    body_battery_high: int(r.bodyBatteryHighestValue),
    body_battery_low: int(r.bodyBatteryLowestValue),
  };
}

export function normalizeHrv(raw) {
  const s = raw?.hrvSummary ?? {};
  return {
    hrv_last_night_avg: int(s.lastNightAvg),
    hrv_status: str(s.status),
  };
}

export function normalizeReadiness(raw) {
  const first = Array.isArray(raw) ? raw[0] : raw;
  return {
    readiness_score: int(first?.score),
    readiness_level: str(first?.level),
  };
}

export function normalizeSleep(raw) {
  const d = raw?.dailySleepDTO ?? {};
  return {
    total_seconds: int(d.sleepTimeSeconds),
    deep_seconds: int(d.deepSleepSeconds),
    light_seconds: int(d.lightSleepSeconds),
    rem_seconds: int(d.remSleepSeconds),
    awake_seconds: int(d.awakeSleepSeconds),
    sleep_score: int(d.sleepScores?.overall?.value),
  };
}

export function normalizeVo2max(raw) {
  const first = Array.isArray(raw) ? raw[0] : raw;
  return {
    running_vo2max: num(first?.generic?.vo2MaxPreciseValue),
    cycling_vo2max: num(first?.cycling?.vo2MaxPreciseValue),
  };
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test scripts/garmin-normalize.test.mjs`
Expected: PASS — all 6 tests pass.

- [ ] **Step 5: Commit**

```bash
git add scripts/garmin-normalize.mjs scripts/garmin-normalize.test.mjs
git commit -m "feat(garmin): add normalizer functions with tests"
```

---

### Task 3: Sync script scaffolding — CDP connect + arg parsing + date range

**Files:**
- Create: `scripts/garmin-sync.mjs`

- [ ] **Step 1: Create the script skeleton**

Create `scripts/garmin-sync.mjs`:

```js
#!/usr/bin/env node
import { chromium } from 'playwright';
import { openDb, upsertDaily, upsertSleep, upsertVo2max } from './garmin-store.mjs';
import {
  normalizeDailySummary,
  normalizeHrv,
  normalizeReadiness,
  normalizeSleep,
  normalizeVo2max,
} from './garmin-normalize.mjs';

const CDP_PORT = process.env.CDP_PORT ?? '9222';
const CDP_URL = `http://localhost:${CDP_PORT}`;
const GARMIN_BASE = 'https://connect.garmin.com';

function parseArgs(argv) {
  const args = { since: null, inspect: false };
  for (const a of argv) {
    if (a === '--inspect') args.inspect = true;
    else if (a.startsWith('--since=')) args.since = a.slice('--since='.length);
  }
  return args;
}

// Returns an array of YYYY-MM-DD strings from `since` (or 30 days ago) up to today, inclusive.
function dateRange(since) {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  let start;
  if (since) {
    start = new Date(`${since}T00:00:00Z`);
    if (Number.isNaN(start.getTime())) throw new Error(`Invalid --since date: ${since}`);
  } else {
    start = new Date(today);
    start.setUTCDate(start.getUTCDate() - 29); // last 30 days inclusive
  }
  const out = [];
  for (let d = new Date(start); d <= today; d.setUTCDate(d.getUTCDate() + 1)) {
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

function printLaunchHint() {
  console.error(`Could not connect to ${CDP_URL}.`);
  console.error('Quit Arc completely (Cmd+Q), then relaunch with remote debugging enabled:');
  console.error('');
  console.error('  open -a Arc --args --remote-debugging-port=9222');
  console.error('');
  console.error('Then log into Garmin Connect (connect.garmin.com) and re-run this command.');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  let browser;
  try {
    browser = await chromium.connectOverCDP(CDP_URL);
  } catch {
    printLaunchHint();
    process.exit(1);
  }
  const context = browser.contexts()[0];
  if (!context) {
    console.error('No browser context found over CDP.');
    process.exit(1);
  }

  // Task 4 fills in: inspect mode, auth capture, fetch loop.
  console.log('Connected to Arc via CDP.');
  console.log(args.inspect ? 'Inspect mode.' : `Sync mode. Dates: ${dateRange(args.since).length}`);

  await browser.close().catch(() => {});
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

- [ ] **Step 2: Smoke-test arg parsing and date range without a browser**

Run: `node -e "import('node:url'); const m = require('node:module');" 2>/dev/null; node --input-type=module -e "
const { execSync } = await import('node:child_process');
// inline check of dateRange via re-import is awkward; instead just confirm the file parses:
await import('./scripts/garmin-sync.mjs').catch(e => { if (!/connect/i.test(String(e))) throw e; });
console.log('module parses');
"`
Expected: prints `module parses` (it will try to connect to CDP and exit; if Arc CDP is up it prints "Connected..."). The goal is only to confirm the file has no syntax/import errors.

> If the above one-liner is awkward in your shell, instead run `node --check scripts/garmin-sync.mjs` which only checks syntax. Expected: no output, exit 0.

- [ ] **Step 3: Commit**

```bash
git add scripts/garmin-sync.mjs
git commit -m "feat(garmin): add sync script scaffolding (CDP connect, args, date range)"
```

---

### Task 4: Sync script — auth capture, fetch helpers, inspect mode, sync loop

This is the browser-dependent core. It requires Arc running with `--remote-debugging-port=9222` and an active Garmin Connect login. The `--inspect` mode is used first to confirm endpoints.

**Files:**
- Modify: `scripts/garmin-sync.mjs`

- [ ] **Step 1: Add auth-header capture and a JSON fetch helper**

In `scripts/garmin-sync.mjs`, add these helpers above `async function main()`:

```js
// Open a Garmin page and capture the Authorization (and related) headers that the
// SPA attaches to its own API calls. Returns { headers, displayName }.
async function captureAuth(context) {
  const page = await context.newPage();
  const captured = { headers: null };

  page.on('request', (req) => {
    const url = req.url();
    if (captured.headers) return;
    if (url.includes('connect.garmin.com') && /-service\//.test(url)) {
      const h = req.headers();
      if (h.authorization) {
        // Keep only the headers the backend needs; drop hop-by-hop/host ones.
        captured.headers = {};
        for (const k of ['authorization', 'di-backend', 'nk', 'x-app-ver', 'x-lang']) {
          if (h[k]) captured.headers[k] = h[k];
        }
      }
    }
  });

  await page.goto(`${GARMIN_BASE}/modern/`, { waitUntil: 'domcontentloaded' });
  // Give the SPA time to fire its authenticated XHRs.
  for (let i = 0; i < 40 && !captured.headers; i++) {
    await page.waitForTimeout(250);
  }

  if (!captured.headers) {
    await page.close().catch(() => {});
    throw new Error(
      'Could not capture a Garmin auth token. Make sure you are logged into ' +
        'Garmin Connect (connect.garmin.com) in Arc, then re-run.',
    );
  }

  // Fetch the social profile to learn the displayName used in per-user endpoints.
  const profile = await fetchJson(context, captured.headers, '/userprofile-service/socialProfile');
  const displayName = profile?.displayName ?? null;
  if (!displayName) {
    await page.close().catch(() => {});
    throw new Error('Captured auth but could not read displayName from socialProfile.');
  }

  await page.close().catch(() => {});
  return { headers: captured.headers, displayName };
}

// GET JSON from a connect.garmin.com path using the captured headers + the browser's
// cookies (context.request shares the CDP context's cookie jar). Returns null on 204/404.
async function fetchJson(context, headers, path) {
  const res = await context.request.get(`${GARMIN_BASE}${path}`, { headers });
  if (res.status() === 204 || res.status() === 404) return null;
  if (!res.ok()) {
    throw new Error(`GET ${path} -> HTTP ${res.status()}`);
  }
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
```

- [ ] **Step 2: Add inspect mode (endpoint discovery)**

Add this function, which logs every Garmin service XHR the SPA makes while you click around — used to confirm the real endpoint paths/field names:

```js
async function runInspect(context) {
  const page = await context.newPage();
  const seen = new Set();
  page.on('request', (req) => {
    const url = req.url();
    if (url.includes('connect.garmin.com') && /-service\//.test(url)) {
      const clean = url.split('?')[0];
      if (!seen.has(clean)) {
        seen.add(clean);
        console.log(url);
      }
    }
  });
  await page.goto(`${GARMIN_BASE}/modern/`, { waitUntil: 'domcontentloaded' });
  console.log('Inspect mode: navigate Garmin Connect (sleep, HRV, training readiness pages).');
  console.log('Observed service endpoints will print here. Press Ctrl+C when done.');
  await page.waitForTimeout(120000);
  await page.close().catch(() => {});
}
```

- [ ] **Step 3: Add the per-date fetch + sync loop**

Add this function:

```js
async function runSync(context, since) {
  const { headers, displayName } = await captureAuth(context);
  const dates = dateRange(since);
  console.log(`Syncing ${dates.length} day(s) for ${displayName}...`);

  const db = openDb();
  const now = Date.now();
  const failures = [];

  for (const date of dates) {
    try {
      // --- daily-domain sources (merged into one garmin_daily row) ---
      const summary = await fetchJson(
        context, headers,
        `/usersummary-service/usersummary/daily/${displayName}?calendarDate=${date}`,
      );
      const hrv = await fetchJson(context, headers, `/hrv-service/hrv/${date}`);
      const readiness = await fetchJson(
        context, headers, `/metrics-service/metrics/trainingreadiness/${date}`,
      );
      const dailyRow = {
        date,
        ...normalizeDailySummary(summary),
        ...normalizeHrv(hrv),
        ...normalizeReadiness(readiness),
        raw_json: JSON.stringify({ summary, hrv, readiness }),
        updated_at: now,
      };
      upsertDaily(db, dailyRow);

      // --- sleep ---
      const sleep = await fetchJson(
        context, headers,
        `/wellness-service/wellness/dailySleepData/${displayName}?date=${date}&nonSleepBufferMinutes=60`,
      );
      if (sleep) {
        upsertSleep(db, {
          date,
          ...normalizeSleep(sleep),
          raw_json: JSON.stringify(sleep),
          updated_at: now,
        });
      }

      // --- vo2max ---
      const vo2 = await fetchJson(
        context, headers, `/metrics-service/metrics/maxmet/daily/${date}/${date}`,
      );
      const vo2row = normalizeVo2max(vo2);
      if (vo2row.running_vo2max != null || vo2row.cycling_vo2max != null) {
        upsertVo2max(db, {
          date,
          ...vo2row,
          raw_json: JSON.stringify(vo2),
          updated_at: now,
        });
      }

      console.log(`  ${date} ok`);
    } catch (err) {
      failures.push({ date, message: err.message });
      console.error(`  ${date} FAILED: ${err.message}`);
    }
    await new Promise((r) => setTimeout(r, 400)); // polite delay
  }

  db.close();
  if (failures.length === 0) {
    console.log(`Done. ${dates.length} day(s) synced.`);
  } else {
    console.log(`Done with ${failures.length} failure(s). Re-run to retry (upserts are idempotent).`);
  }
}
```

- [ ] **Step 4: Wire the modes into `main()`**

Replace the placeholder block in `main()` (the two `console.log` lines after "Connected to Arc via CDP." plus the `await browser.close()` at the end of `main`) with:

```js
  console.log('Connected to Arc via CDP.');
  try {
    if (args.inspect) {
      await runInspect(context);
    } else {
      await runSync(context, args.since);
    }
  } finally {
    await browser.close().catch(() => {});
  }
```

- [ ] **Step 5: Verify syntax**

Run: `node --check scripts/garmin-sync.mjs`
Expected: no output, exit 0.

- [ ] **Step 6: Live endpoint verification (manual, requires Arc + Garmin login)**

1. Quit Arc (Cmd+Q), relaunch: `open -a Arc --args --remote-debugging-port=9222`
2. Log into `connect.garmin.com` in Arc.
3. Run: `node scripts/garmin-sync.mjs --inspect`
4. In Arc, click through the Sleep, HRV, and Training Readiness pages.
5. Compare the printed endpoint URLs to the paths used in Step 3. If any differ (path or query params), update the URLs in `runSync`. If field names differ, adjust the accessors in `scripts/garmin-normalize.mjs` and its test fixtures.

- [ ] **Step 7: Live sync verification**

Run: `node scripts/garmin-sync.mjs`
Expected: prints `Connected to Arc via CDP.`, then `Syncing 30 day(s) for <name>...`, then `  YYYY-MM-DD ok` lines, then `Done.`
Then verify rows landed:
Run: `node -e "import('./scripts/garmin-store.mjs').then(m => { const db = m.openDb(); console.log('daily', db.prepare('SELECT COUNT(*) c FROM garmin_daily').get()); console.log('sleep', db.prepare('SELECT COUNT(*) c FROM garmin_sleep').get()); console.log(db.prepare('SELECT * FROM garmin_daily ORDER BY date DESC LIMIT 1').get()); })"`
Expected: non-zero counts and a recent daily row with populated fields.

- [ ] **Step 8: Commit**

```bash
git add scripts/garmin-sync.mjs scripts/garmin-normalize.mjs scripts/garmin-normalize.test.mjs
git commit -m "feat(garmin): implement CDP auth capture, inspect mode, and sync loop"
```

---

### Task 5: Read layer — `src/lib/garmin-db.ts`

**Files:**
- Create: `src/lib/garmin-db.ts`

- [ ] **Step 1: Create the read module**

Create `src/lib/garmin-db.ts`. It reuses `getDb()` and re-declares the identical DDL from `scripts/garmin-store.mjs`, guarded by `IF NOT EXISTS`, so the page works even before a sync has run.

```ts
import { getDb } from './db';

const GARMIN_SCHEMA = `
CREATE TABLE IF NOT EXISTS garmin_daily (
  date TEXT PRIMARY KEY,
  steps INTEGER,
  floors INTEGER,
  intensity_minutes INTEGER,
  calories INTEGER,
  resting_hr INTEGER,
  stress_avg INTEGER,
  body_battery_high INTEGER,
  body_battery_low INTEGER,
  hrv_last_night_avg INTEGER,
  hrv_status TEXT,
  readiness_score INTEGER,
  readiness_level TEXT,
  raw_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS garmin_sleep (
  date TEXT PRIMARY KEY,
  total_seconds INTEGER,
  deep_seconds INTEGER,
  light_seconds INTEGER,
  rem_seconds INTEGER,
  awake_seconds INTEGER,
  sleep_score INTEGER,
  raw_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS garmin_vo2max (
  date TEXT PRIMARY KEY,
  running_vo2max REAL,
  cycling_vo2max REAL,
  raw_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
`;

let ensured = false;
function ensureGarminSchema() {
  if (ensured) return;
  getDb().exec(GARMIN_SCHEMA);
  ensured = true;
}

export type GarminDaily = {
  date: string;
  steps: number | null;
  floors: number | null;
  intensity_minutes: number | null;
  calories: number | null;
  resting_hr: number | null;
  stress_avg: number | null;
  body_battery_high: number | null;
  body_battery_low: number | null;
  hrv_last_night_avg: number | null;
  hrv_status: string | null;
  readiness_score: number | null;
  readiness_level: string | null;
};

export type GarminSleep = {
  date: string;
  total_seconds: number | null;
  deep_seconds: number | null;
  light_seconds: number | null;
  rem_seconds: number | null;
  awake_seconds: number | null;
  sleep_score: number | null;
};

export type GarminVo2max = {
  date: string;
  running_vo2max: number | null;
  cycling_vo2max: number | null;
};

const DAILY_COLS =
  'date, steps, floors, intensity_minutes, calories, resting_hr, stress_avg, body_battery_high, body_battery_low, hrv_last_night_avg, hrv_status, readiness_score, readiness_level';
const SLEEP_COLS =
  'date, total_seconds, deep_seconds, light_seconds, rem_seconds, awake_seconds, sleep_score';
const VO2_COLS = 'date, running_vo2max, cycling_vo2max';

export function getDailyRange(from: string, to: string): GarminDaily[] {
  ensureGarminSchema();
  return getDb()
    .prepare(
      `SELECT ${DAILY_COLS} FROM garmin_daily WHERE date >= @from AND date <= @to ORDER BY date ASC`,
    )
    .all({ from, to }) as GarminDaily[];
}

export function getSleepRange(from: string, to: string): GarminSleep[] {
  ensureGarminSchema();
  return getDb()
    .prepare(
      `SELECT ${SLEEP_COLS} FROM garmin_sleep WHERE date >= @from AND date <= @to ORDER BY date ASC`,
    )
    .all({ from, to }) as GarminSleep[];
}

export function getVo2maxHistory(): GarminVo2max[] {
  ensureGarminSchema();
  return getDb()
    .prepare(`SELECT ${VO2_COLS} FROM garmin_vo2max ORDER BY date ASC`)
    .all() as GarminVo2max[];
}

export function getLatestDaily(): GarminDaily | null {
  ensureGarminSchema();
  const row = getDb()
    .prepare(`SELECT ${DAILY_COLS} FROM garmin_daily ORDER BY date DESC LIMIT 1`)
    .get() as GarminDaily | undefined;
  return row ?? null;
}

export function getLatestSleep(): GarminSleep | null {
  ensureGarminSchema();
  const row = getDb()
    .prepare(`SELECT ${SLEEP_COLS} FROM garmin_sleep ORDER BY date DESC LIMIT 1`)
    .get() as GarminSleep | undefined;
  return row ?? null;
}

export function getLatestVo2max(): GarminVo2max | null {
  ensureGarminSchema();
  const row = getDb()
    .prepare(`SELECT ${VO2_COLS} FROM garmin_vo2max ORDER BY date DESC LIMIT 1`)
    .get() as GarminVo2max | undefined;
  return row ?? null;
}

export function getLastSyncedAt(): number | null {
  ensureGarminSchema();
  const row = getDb()
    .prepare(
      `SELECT MAX(m) AS m FROM (
         SELECT MAX(updated_at) AS m FROM garmin_daily
         UNION ALL SELECT MAX(updated_at) FROM garmin_sleep
         UNION ALL SELECT MAX(updated_at) FROM garmin_vo2max
       )`,
    )
    .get() as { m: number | null };
  return row?.m ?? null;
}
```

- [ ] **Step 2: Verify it compiles**

Run: `npx tsc --noEmit -p tsconfig.json`
Expected: no errors related to `garmin-db.ts`.

- [ ] **Step 3: Commit**

```bash
git add src/lib/garmin-db.ts
git commit -m "feat(garmin): add SQLite read layer for health data"
```

---

### Task 6: API route — `src/app/api/garmin/route.ts`

**Files:**
- Create: `src/app/api/garmin/route.ts`

- [ ] **Step 1: Create the route**

Create `src/app/api/garmin/route.ts`. Mirrors `src/app/api/stats/route.ts` conventions (`force-dynamic`, `NextRequest`, `NextResponse.json`).

```ts
import { NextResponse, type NextRequest } from 'next/server';
import {
  getDailyRange,
  getSleepRange,
  getVo2maxHistory,
  getLatestDaily,
  getLatestSleep,
  getLatestVo2max,
  getLastSyncedAt,
} from '@/lib/garmin-db';

export const dynamic = 'force-dynamic';

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

export async function GET(request: NextRequest) {
  const daysParam = request.nextUrl.searchParams.get('days');
  const parsed = daysParam ? parseInt(daysParam, 10) : 90;
  const days = !Number.isNaN(parsed) && parsed > 0 && parsed <= 1095 ? parsed : 90;

  const to = new Date();
  to.setUTCHours(0, 0, 0, 0);
  const toIso = to.toISOString().slice(0, 10);
  const fromIso = isoDaysAgo(days);

  return NextResponse.json({
    range: { from: fromIso, to: toIso, days },
    daily: getDailyRange(fromIso, toIso),
    sleep: getSleepRange(fromIso, toIso),
    vo2max: getVo2maxHistory(),
    latest: {
      daily: getLatestDaily(),
      sleep: getLatestSleep(),
      vo2max: getLatestVo2max(),
    },
    last_synced_at: getLastSyncedAt(),
  });
}
```

- [ ] **Step 2: Verify route responds**

Run (in one terminal): `npm run dev`
Then: `curl -s 'http://localhost:3000/api/garmin?days=30' | head -c 400`
Expected: JSON beginning with `{"range":{"from":...` containing `daily`, `sleep`, `vo2max`, `latest`, `last_synced_at` keys. (Arrays may be empty if no sync ran yet — that's fine.)

- [ ] **Step 3: Commit**

```bash
git add src/app/api/garmin/route.ts
git commit -m "feat(garmin): add /api/garmin route"
```

---

### Task 7: Health page + client view

**Files:**
- Create: `src/app/health/page.tsx`
- Create: `src/app/health/HealthView.tsx`

- [ ] **Step 1: Create the server page**

Create `src/app/health/page.tsx`. Unlike the Strava pages, this does NOT gate on Strava tokens (Garmin data is independent); it renders the client view directly.

```tsx
import HealthView from './HealthView';

export const dynamic = 'force-dynamic';

export default function HealthPage() {
  return <HealthView />;
}
```

- [ ] **Step 2: Create the client view**

Create `src/app/health/HealthView.tsx`. Follows the fetch + recharts pattern from `src/app/dashboard/DashboardView.tsx`.

```tsx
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
                <Area type="monotone" dataKey="hours" stroke="#6366f1" fill="#6366f155" />
              </AreaChart>
            </ChartCard>

            <ChartCard title="Body Battery (low–high)">
              <AreaChart data={dailyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} minTickGap={24} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area type="monotone" dataKey="bbHigh" stroke="#10b981" fill="#10b98133" />
                <Area type="monotone" dataKey="bbLow" stroke="#f59e0b" fill="#f59e0b33" />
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
```

- [ ] **Step 2: Verify it compiles**

Run: `npx tsc --noEmit -p tsconfig.json`
Expected: no errors related to `health/page.tsx` or `HealthView.tsx`.

- [ ] **Step 3: Commit**

```bash
git add src/app/health/page.tsx src/app/health/HealthView.tsx
git commit -m "feat(garmin): add Health page with snapshot cards and trend charts"
```

---

### Task 8: Add Health nav link

**Files:**
- Modify: `src/components/Nav.tsx:6-15`

- [ ] **Step 1: Add the tab**

In `src/components/Nav.tsx`, add a Health entry to the `TABS` array (place it after `Wrapped`, before `Gear`):

```ts
  { href: '/health', label: 'Health' },
```

So the array reads:

```ts
const TABS = [
  { href: '/', label: 'Activities' },
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/map', label: 'Map' },
  { href: '/calendar', label: 'Calendar' },
  { href: '/records', label: 'Records' },
  { href: '/wrapped', label: 'Wrapped' },
  { href: '/health', label: 'Health' },
  { href: '/gear', label: 'Gear' },
  { href: '/privacy', label: 'Privacy' },
] as const;
```

- [ ] **Step 2: Verify in the browser**

With `npm run dev` running, open `http://localhost:3000/health`.
Expected: the "Health" tab appears in the nav and is highlighted; the page renders snapshot cards + charts (populated if a sync has run, empty-state message otherwise).

- [ ] **Step 3: Commit**

```bash
git add src/components/Nav.tsx
git commit -m "feat(garmin): add Health tab to nav"
```

---

### Task 9: End-to-end verification

**Files:** none (verification only)

- [ ] **Step 1: Full normalizer test suite**

Run: `node --test scripts/garmin-normalize.test.mjs`
Expected: PASS.

- [ ] **Step 2: Type check**

Run: `npx tsc --noEmit -p tsconfig.json`
Expected: no errors.

- [ ] **Step 3: Production build**

Run: `npm run build`
Expected: build succeeds; `/health` and `/api/garmin` appear in the route output.

- [ ] **Step 4: Real end-to-end (manual)**

1. Arc running with `--remote-debugging-port=9222`, logged into Garmin Connect.
2. `node scripts/garmin-sync.mjs` → completes with `Done.`
3. `npm run dev`, open `/health` → cards and charts show real recent data; "last synced" shows a recent time.
4. Re-run `node scripts/garmin-sync.mjs` → still succeeds (idempotent), row counts unchanged for the same window.

- [ ] **Step 5: Final commit (if any cleanup was needed)**

```bash
git add -A
git commit -m "chore(garmin): end-to-end verification cleanup" || echo "nothing to commit"
```

---

## Self-Review Notes

- **Spec coverage:** metrics (Tasks 2/4), CDP auth capture + token replay (Task 4), per-day tables (Task 1), default-30/`--since` backfill + idempotent upserts (Tasks 3/4), read layer (Task 5), `/api/garmin` (Task 6), Health page with snapshot cards + last-synced + 30/90/365 windows (Task 7), nav link (Task 8), error handling — CDP hint + login hint + collected per-day failures (Tasks 3/4), `node:test` on normalizers + manual e2e (Tasks 2/9). Calendar/dashboard badges intentionally deferred per spec.
- **Endpoint risk** is contained by the Task 4 `--inspect` verification step before relying on paths.
- **Schema duplication** between `scripts/garmin-store.mjs` and `src/lib/garmin-db.ts` is intentional (writer owns it; reader guards with `IF NOT EXISTS`) and matches the existing `.mjs`/`.ts` split in the codebase. The two DDL strings must be kept identical.
