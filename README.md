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

## Rate limits

Strava free tier allows 100 requests per 15 minutes and 1000 per day. The app batches updates with a small delay between requests, so bulk-editing thousands of activities runs overnight rather than failing instantly.

## Data

All data lives in `data/strava.db` (SQLite). Nothing is sent anywhere except to `api.strava.com`. Tokens are stored locally. To reset, delete `data/`.

## Stack

Next.js 16 (App Router) + Tailwind + better-sqlite3.
