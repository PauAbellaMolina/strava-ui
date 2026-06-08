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
