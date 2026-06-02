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
  // poll up to 40 × 250 ms = 10 s for the SPA to fire an authenticated request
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
  await page.waitForTimeout(120000); // wait up to 2 minutes
  await page.close().catch(() => {});
}

async function runSync(context, since) {
  const { headers, displayName } = await captureAuth(context);
  const dates = dateRange(since);
  console.log(`Syncing ${dates.length} day(s) for ${displayName}...`);

  const db = openDb();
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
        updated_at: Date.now(),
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
          updated_at: Date.now(),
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
          updated_at: Date.now(),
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
    await browser.close().catch(() => {});
    process.exit(1);
  }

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
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
