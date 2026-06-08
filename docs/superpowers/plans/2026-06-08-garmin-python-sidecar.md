# Garmin Python Sidecar — Implementation Plan (fetch-layer swap)

> Supersedes the CDP fetch layer from `2026-06-02-garmin-health-integration.md`. Everything downstream (normalizers, store, read layer, API, Health page, nav) is reused unchanged.

**Goal:** Replace the CDP/browser fetch in `scripts/garmin-sync.mjs` with a Python `garminconnect` sidecar that handles the 2026 Cloudflare auth + MFA + token persistence, and rewrite the Node script as a thin orchestrator that normalizes + upserts the sidecar's NDJSON output.

**Tech Stack:** Python 3 + `garminconnect` + `curl_cffi`; Node child_process; existing better-sqlite3 store + normalizers.

---

### Task A: requirements.txt + Python fetcher

**Files:**
- Create: `requirements.txt`
- Create: `scripts/garmin_fetch.py`

- [ ] **Step 1: requirements.txt**

```
garminconnect
curl_cffi
```

- [ ] **Step 2: `scripts/garmin_fetch.py`**

```python
#!/usr/bin/env python3
"""Fetch Garmin health data and emit one JSON object per day to stdout (NDJSON).

stdout = pure NDJSON (one record per day). All progress + interactive prompts
go to stderr so the orchestrator can parse stdout cleanly.
"""
import sys
import os
import json
import argparse
from datetime import date, timedelta, datetime
from getpass import getpass

try:
    from garminconnect import Garmin
except ImportError:
    print("Missing dependency. Run: pip install -r requirements.txt", file=sys.stderr)
    sys.exit(2)

TOKENSTORE = os.environ.get("GARMINTOKENS", os.path.join("data", "garmin-tokens"))


def log(msg):
    print(msg, file=sys.stderr, flush=True)


def parse_args():
    p = argparse.ArgumentParser()
    p.add_argument("--since", default=None, help="YYYY-MM-DD backfill start")
    p.add_argument("--days", type=int, default=30, help="days back if --since not given")
    return p.parse_args()


def date_range(since, days):
    today = date.today()
    if since:
        start = datetime.strptime(since, "%Y-%m-%d").date()
    else:
        start = today - timedelta(days=days - 1)
    out = []
    d = start
    while d <= today:
        out.append(d.isoformat())
        d += timedelta(days=1)
    return out


def login():
    """Resume from saved tokens if possible; otherwise one-time interactive login."""
    try:
        g = Garmin()
        g.login(TOKENSTORE)
        log("Resumed Garmin session from saved tokens.")
        return g
    except Exception:
        log("No valid saved session — logging in (one time).")
        email = input("Garmin email: ").strip()
        password = getpass("Garmin password: ")
        g = Garmin(
            email=email,
            password=password,
            prompt_mfa=lambda: input("MFA code: ").strip(),
        )
        g.login(TOKENSTORE)
        log(f"Logged in. Tokens saved to {TOKENSTORE}.")
        return g


def safe(fn, *a):
    try:
        return fn(*a)
    except Exception as e:
        log(f"  (metric error: {e})")
        return None


def main():
    args = parse_args()
    os.makedirs(TOKENSTORE, exist_ok=True)
    g = login()
    dates = date_range(args.since, args.days)
    log(f"Fetching {len(dates)} day(s)...")
    for ds in dates:
        rec = {
            "date": ds,
            "summary": safe(g.get_user_summary, ds),
            "hrv": safe(g.get_hrv_data, ds),
            "readiness": safe(g.get_training_readiness, ds),
            "sleep": safe(g.get_sleep_data, ds),
            "vo2": safe(g.get_max_metrics, ds),
        }
        sys.stdout.write(json.dumps(rec) + "\n")
        sys.stdout.flush()
        log(f"  {ds} ok")
    log("Fetch complete.")


if __name__ == "__main__":
    main()
```

- [ ] **Step 3: Verify syntax**

Run: `python3 -m py_compile scripts/garmin_fetch.py` → no output, exit 0.

- [ ] **Step 4: Commit**

```bash
git add requirements.txt scripts/garmin_fetch.py
git commit -m "feat(garmin): add Python garminconnect fetcher (NDJSON sidecar)"
```

---

### Task B: rewrite garmin-sync.mjs as orchestrator (remove CDP)

**Files:**
- Modify (full rewrite): `scripts/garmin-sync.mjs`

- [ ] **Step 1: Replace the entire file contents with:**

```js
#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { openDb, upsertDaily, upsertSleep, upsertVo2max } from './garmin-store.mjs';
import {
  normalizeDailySummary,
  normalizeHrv,
  normalizeReadiness,
  normalizeSleep,
  normalizeVo2max,
} from './garmin-normalize.mjs';

function pythonBin() {
  if (process.env.GARMIN_PYTHON) return process.env.GARMIN_PYTHON;
  const venv = join(process.cwd(), '.venv', 'bin', 'python3');
  return existsSync(venv) ? venv : 'python3';
}

function ingestRecord(db, rec) {
  const now = Date.now();
  const { date } = rec;
  upsertDaily(db, {
    date,
    ...normalizeDailySummary(rec.summary),
    ...normalizeHrv(rec.hrv),
    ...normalizeReadiness(rec.readiness),
    raw_json: JSON.stringify({ summary: rec.summary, hrv: rec.hrv, readiness: rec.readiness }),
    updated_at: now,
  });
  if (rec.sleep) {
    upsertSleep(db, {
      date,
      ...normalizeSleep(rec.sleep),
      raw_json: JSON.stringify(rec.sleep),
      updated_at: now,
    });
  }
  const vo2 = normalizeVo2max(rec.vo2);
  if (vo2.running_vo2max != null || vo2.cycling_vo2max != null) {
    upsertVo2max(db, {
      date,
      ...vo2,
      raw_json: JSON.stringify(rec.vo2),
      updated_at: now,
    });
  }
}

async function main() {
  const scriptPath = join(process.cwd(), 'scripts', 'garmin_fetch.py');
  const bin = pythonBin();
  // stdin inherited so first-run login prompts work; stdout piped for NDJSON; stderr inherited for progress.
  const py = spawn(bin, [scriptPath, ...process.argv.slice(2)], {
    stdio: ['inherit', 'pipe', 'inherit'],
  });

  const db = openDb();
  let buffer = '';
  let count = 0;
  let failed = 0;

  const ingestLine = (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      ingestRecord(db, JSON.parse(trimmed));
      count++;
    } catch (err) {
      failed++;
      console.error(`Failed to ingest line: ${err.message}`);
    }
  };

  py.stdout.setEncoding('utf8');
  py.stdout.on('data', (chunk) => {
    buffer += chunk;
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      ingestLine(buffer.slice(0, nl));
      buffer = buffer.slice(nl + 1);
    }
  });

  const code = await new Promise((resolve) => {
    py.on('close', resolve);
    py.on('error', (err) => {
      console.error(`Failed to start Python (${bin}): ${err.message}`);
      console.error('Install deps first:  pip install -r requirements.txt');
      resolve(1);
    });
  });

  ingestLine(buffer); // flush any trailing partial line
  db.close();

  if (code !== 0) {
    console.error(`Sync failed (python exit ${code}). ${count} day(s) ingested before failure.`);
    process.exit(code || 1);
  }
  console.log(`Done. Ingested ${count} day(s)${failed ? `, ${failed} line(s) failed` : ''}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

- [ ] **Step 2: Verify syntax**

Run: `node --check scripts/garmin-sync.mjs` → no output, exit 0.

- [ ] **Step 3: Confirm the ingest row keys still satisfy the upserts**

Read `scripts/garmin-store.mjs`: the merged daily row must provide all 15 `upsertDaily` params (date + 8 from normalizeDailySummary + 2 from normalizeHrv + 2 from normalizeReadiness + raw_json + updated_at). Sleep row = date + 6 from normalizeSleep + raw_json + updated_at. Vo2 row = date + running/cycling + raw_json + updated_at. Report the check.

- [ ] **Step 4: Commit**

```bash
git add scripts/garmin-sync.mjs
git commit -m "refactor(garmin): rewrite sync as Python-sidecar orchestrator (remove CDP)"
```

---

### Task C: verification (automated; live deferred to user)

- [ ] `python3 -m py_compile scripts/garmin_fetch.py` → exit 0
- [ ] `node --check scripts/garmin-sync.mjs` → exit 0
- [ ] `node --test scripts/garmin-normalize.test.mjs` → 9/9 pass (unchanged)
- [ ] `npx tsc --noEmit -p tsconfig.json` → clean
- [ ] `npm run build` → succeeds
- [ ] **Live (user):** `pip install -r requirements.txt`, then `npm run garmin:sync` (first run prompts email/password/MFA), open `/health`. If field shapes differ from the normalizers, adjust normalizers/fixtures.

## Self-Review Notes
- Endpoint-drift risk is gone — `garminconnect` owns the endpoints and tracks Garmin changes upstream.
- The normalizers assume `get_user_summary`/`get_sleep_data`/`get_hrv_data`/`get_training_readiness`/`get_max_metrics` return the same JSON shapes as the raw endpoints. Highly likely (thin wrapper) but confirmed only by the user's first live run.
- No secrets stored: only OAuth tokens under git-ignored `data/garmin-tokens/`.
