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

test('normalizeDailySummary: present-but-invalid intensity -> null', () => {
  assert.equal(normalizeDailySummary({ moderateIntensityMinutes: NaN, vigorousIntensityMinutes: 'x' }).intensity_minutes, null);
});

test('normalizeDailySummary: only one intensity field present', () => {
  assert.equal(normalizeDailySummary({ vigorousIntensityMinutes: 10 }).intensity_minutes, 20);
  assert.equal(normalizeDailySummary({ moderateIntensityMinutes: 30 }).intensity_minutes, 30);
});

test('normalizers tolerate null root', () => {
  assert.equal(normalizeDailySummary(null).steps, null);
  assert.equal(normalizeSleep(null).total_seconds, null);
  assert.equal(normalizeReadiness(null).readiness_score, null);
  assert.equal(normalizeVo2max(null).running_vo2max, null);
});
