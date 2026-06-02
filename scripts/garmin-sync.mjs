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
