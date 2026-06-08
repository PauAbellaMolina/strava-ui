# Garmin Health Integration — Design

**Date:** 2026-06-02
**Status:** Approved (design)
**Scope:** Local-only. No production/deployment concerns.

## Goal

Pull personal Garmin health data into the strava-ui app and surface it on a new
Health page. Garmin's official Health/Activity APIs are gated behind B2B partner
approval and unrealistic for personal use, so we read Garmin's internal
`connect.garmin.com` JSON endpoints by reusing the user's already-logged-in
browser session over CDP — the same pattern `scripts/visibility-tool.mjs`
already uses for Strava.

This sidesteps the usual unofficial-Garmin headaches (Cloudflare blocking
datacenter IPs, MFA, storing credentials): the requests originate from the
user's real, authenticated browser.

## Metrics in scope (v1)

- Sleep: duration, stages (deep/light/REM/awake), sleep score
- Body Battery (daily high/low)
- HRV (last-night average + status)
- Stress (daily average)
- Training readiness (score + level)
- Resting heart rate
- Daily activity basics: steps, floors, intensity minutes, calories
- VO2max (running + cycling)

**Out of scope (YAGNI):** body composition, production/deployment, scheduling
/automation, in-app sync button (CLI-only for v1 — easy to add later),
calendar/dashboard badges (deferred to a later pass).

## Architecture

```
Arc (logged into Garmin Connect)
        │  CDP (port 9222, same as visibility tool)
        ▼
scripts/garmin-sync.mjs ──┐ capture Bearer token from a live SPA request,
        │                 │ then replay it against Garmin JSON endpoints
        ▼                 ┘ per metric across a date range
data/strava.db  ── new garmin_* tables (same SQLite file, getDb())
        ▲
        │ read
src/lib/garmin-db.ts ──▶ /api/garmin route ──▶ src/app/health (recharts)
```

The sync runs as a **Node CLI script** because CDP must talk to the real running
browser, which a Next.js route cannot do. The **Health page only reads SQLite.**

## Components

### 1. Sync script — `scripts/garmin-sync.mjs`

Mirrors the structure of `scripts/visibility-tool.mjs`:

- `chromium.connectOverCDP('http://localhost:9222')` (respect `CDP_PORT` env,
  default 9222). Same launch-hint error message as the visibility tool when Arc
  is not running with `--remote-debugging-port`.
- Navigate to `connect.garmin.com`. **Capture the `Authorization: Bearer`
  header** (plus any required headers such as `di-backend` / `nk`, and the
  user's `displayName`) off one of the SPA's own XHRs via `page.on('request')`.
- For each metric, loop the date range and fetch JSON via Playwright's
  `context.request` (carries cookies + the captured headers).
- **Pure normalizer functions** (raw JSON → DB row) kept separate from fetching,
  so they are unit-testable.
- Range: default **last 30 days**; `--since=YYYY-MM-DD` backfills further
  history. All writes are idempotent upserts, so any run is safe to repeat — no
  fragile cursor/sync-state to maintain.
- Per-day / per-metric failures are logged and collected, never abort the whole
  run. Small delay between requests; sequential.

**Endpoint caveat:** exact endpoint paths (sleep, HRV, readiness, VO2max, daily
summary, Body Battery) drift over time. The token-capture approach makes this
self-correcting — observe what the web app actually calls and match it. Each
endpoint is verified live during implementation rather than trusting hardcoded
guesses.

### 2. Storage — new tables in `data/strava.db`

One row **per day**, keyed by `date` (YYYY-MM-DD), so charting is trivial.

- **`garmin_daily`** (`date` TEXT PK): steps, floors, intensity_minutes,
  calories, resting_hr, stress_avg, body_battery_high, body_battery_low,
  hrv_last_night_avg, hrv_status, readiness_score, readiness_level, `raw_json`,
  `updated_at`
- **`garmin_sleep`** (`date` TEXT PK): total_seconds, deep_seconds,
  light_seconds, rem_seconds, awake_seconds, sleep_score, `raw_json`,
  `updated_at`
- **`garmin_vo2max`** (`date` TEXT PK): running_vo2max, cycling_vo2max,
  `raw_json`, `updated_at` (sparse — only changes occasionally)

`raw_json` preserves the full payload for each row so we can derive more later
without re-syncing. Schema is owned by the writer script
(`CREATE TABLE IF NOT EXISTS`); `garmin-db.ts` guards with the same
`IF NOT EXISTS` on read. This matches the existing write/read split between
`.mjs` scripts (raw `better-sqlite3`) and `.ts` lib code.

### 3. Read layer — `src/lib/garmin-db.ts`

Reuses `getDb()` from `src/lib/db.ts` (same SQLite file). Functions:

- `getDailyRange(from, to)`
- `getSleepRange(from, to)`
- `getVo2maxHistory()`
- `getLatestSnapshot()` — most recent value for each metric
- `getLastSyncedAt()` — max `updated_at` across garmin tables

### 4. API — `src/app/api/garmin/route.ts`

`GET /api/garmin?days=90` → combined series (daily + sleep + vo2max) + latest
snapshot + last-synced timestamp. Follows the conventions of the existing API
routes under `src/app/api/`.

### 5. Health page — `src/app/health/page.tsx`

- **Snapshot cards** at top: last night's sleep, latest Body Battery range, HRV
  status, resting HR, readiness, current VO2max, plus a "last synced" line.
- **Trend charts** (recharts — already a dependency) over a selectable
  30/90/365-day window: sleep duration with stacked stages, Body Battery, HRV,
  resting HR, VO2max, readiness.
- Add a nav link wherever the existing pages register navigation (match the
  current pattern; confirm location during implementation).

## Data flow

Arc → CDP → script captures token → fetch JSON per day/range → normalize →
upsert SQLite → `/api/garmin` reads → Health page renders.

## Error handling

- CDP connection fails → same launch-hint message as the visibility tool.
- Not logged into Garmin / token capture fails → clear message: "log into
  Garmin Connect in Arc first".
- Per-day failures collected and reported at the end of the run; rerun is safe
  (idempotent upserts).
- Polite sequential requests with a small inter-request delay.

## Testing

No test runner exists in the project today. Add a lightweight `node:test` suite
covering the **pure normalizer functions** against captured JSON fixtures (the
part with real logic). The CDP/network path is verified manually by running a
real sync and inspecting the resulting rows — appropriate for a local,
browser-dependent tool.

---

## Revision 2026-06-08: Python `garminconnect` sidecar replaces CDP fetch

**Why:** As of ~March 2026, Garmin tightened Cloudflare protection — fresh
username/password logins return `429 Too Many Requests`, and `garth` (the
mobile-auth library most tools relied on) was deprecated. Tools that still work
either impersonate a browser's TLS fingerprint (`curl_cffi`) or reuse a real
browser session. The original CDP approach (below) is robust but operationally
clunky (quit Arc, relaunch with `--remote-debugging-port`, capture token). The
maintained Python library `garminconnect` bakes in the 2026 Cloudflare
workaround (`curl_cffi`) plus MFA and token persistence, making it the simplest
reliable option.

**What changes:** Only the **auth + fetch** layer. Everything downstream is
reused unchanged: `scripts/garmin-normalize.mjs` (+tests), `scripts/garmin-store.mjs`,
`src/lib/garmin-db.ts`, `src/app/api/garmin/route.ts`, the Health page, the nav
link. The library returns the same Garmin JSON shapes the normalizers already
parse.

**Removed:** all CDP/Playwright machinery in `scripts/garmin-sync.mjs`
(`captureAuth`, `fetchJson`, `runInspect`, `runSync`, `connectOverCDP`).

**New components:**

1. **`scripts/garmin_fetch.py`** — the fetcher. Resumes from saved OAuth tokens
   if available (`Garmin(); g.login(TOKENSTORE)`); otherwise does a one-time
   interactive login (`input()` email + `getpass` password + `prompt_mfa`
   callback) and saves tokens. Token store is project-local
   `data/garmin-tokens/` (override via `GARMINTOKENS`); `data/` is already
   git-ignored. Loops the date range and, per day, calls:

   | Data | Library method |
   |---|---|
   | daily summary (steps, floors, intensity, calories, resting HR, stress, body battery) | `get_user_summary(date)` |
   | sleep | `get_sleep_data(date)` |
   | HRV | `get_hrv_data(date)` |
   | training readiness | `get_training_readiness(date)` |
   | VO2max | `get_max_metrics(date)` |

   Per-metric errors are tolerated (→ `null`). Emits **one JSON object per day**
   (`{date, summary, hrv, readiness, sleep, vo2}`) to stdout (NDJSON); all
   progress and prompts go to stderr so stdout stays pure JSON. Args:
   `--since=YYYY-MM-DD` (backfill) or `--days=N` (default 30).

2. **`scripts/garmin-sync.mjs`** — rewritten as a thin orchestrator. Spawns the
   Python fetcher (`stdio: ['inherit', 'pipe', 'inherit']` so the first-run
   login prompts work on the terminal), reads NDJSON line-by-line, runs the
   existing normalizers, and upserts via `garmin-store.mjs`. Picks
   `.venv/bin/python3` if present, else `python3` (override via `GARMIN_PYTHON`).
   `npm run garmin:sync` and `-- --since=YYYY-MM-DD` behave as before.

3. **`requirements.txt`** — `garminconnect` + `curl_cffi` (unpinned: latest is
   wanted for the current Cloudflare workarounds).

**New operating flow:**
```
pip install -r requirements.txt    # one time
npm run garmin:sync                 # first run prompts email/password/MFA; later runs are silent
```

**Testing:** normalizer `node:test` suite is unchanged and still the logic gate.
`scripts/garmin_fetch.py` is syntax-checked with `python3 -m py_compile`; the
orchestrator with `node --check`. The end-to-end fetch (which needs a real
Garmin login) is verified manually by the user running one sync.

> The CDP design described above this revision is **superseded** and kept only
> for historical context.
