# strava-ui

A local web UI for managing your Strava activities. Search, filter, and bulk-edit visibility/title/type for activities. Built because the Strava website and app make bulk operations painful.

## Setup

1. Create a Strava API app at https://www.strava.com/settings/api with Authorization Callback Domain `localhost`.
2. `cp .env.example .env.local` and fill in `STRAVA_CLIENT_ID` and `STRAVA_CLIENT_SECRET`.
3. `npm install`
4. `npm run dev`
5. Open http://localhost:3000 and click "Connect Strava".
6. After authorizing, click "Sync activities" to pull your activity history into the local SQLite cache (`data/strava.db`).

## What it does

- List, search, and filter your activities
- Bulk-edit visibility (everyone / followers / only me)
- Bulk-edit name and sport type
- Bulk-toggle commute and trainer flags
- All operations go through the official Strava API

## Garmin health data (experimental)

This started as an experiment to see how much health data you could pull out of Garmin Connect — the point was the data-extraction problem itself, not building anything serious on the health side. So it's deliberately light: a Health page (`/health`) with snapshot cards and trend charts for sleep, Body Battery, HRV, stress, training readiness, resting HR, daily activity, and VO2max.

Garmin has no usable personal API, so this leans on the maintained [`garminconnect`](https://github.com/cyberjunky/python-garminconnect) Python library, which handles the current Garmin auth (including the 2026 Cloudflare/MFA situation) and persists tokens so you only log in once.

```bash
pip install -r requirements.txt   # garminconnect + curl_cffi
npm run garmin:sync               # first run prompts email / password / MFA, then saves tokens
npm run garmin:sync -- --since=2024-01-01   # backfill history
```

A small Python sidecar (`scripts/garmin_fetch.py`) fetches the data and streams it as JSON; the Node side normalizes and upserts it into the same SQLite DB. Every run after the first is non-interactive. Tokens live in `data/garmin-tokens/` (git-ignored).

## Rate limits

Strava free tier allows 100 requests per 15 minutes and 1000 per day. The app batches updates with a small delay between requests, so bulk-editing thousands of activities runs overnight rather than failing instantly.

## Data

All data lives in `data/strava.db` (SQLite), including the Garmin health tables. Nothing is sent anywhere except to `api.strava.com` and Garmin Connect. Strava and Garmin tokens are stored locally (`data/garmin-tokens/` for Garmin). To reset, delete `data/`.

## Stack

Next.js 16 (App Router) + Tailwind + better-sqlite3. Garmin sync uses a small Python sidecar (`garminconnect`).
