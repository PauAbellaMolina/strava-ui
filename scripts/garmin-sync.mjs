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
