// Pure helpers: raw Garmin JSON -> flat row objects with our column names.
// Every accessor tolerates missing/undefined input and yields null.

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
// int() rounds — Garmin sometimes returns floats like 52.0
const int = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null);
const str = (v) => (typeof v === 'string' && v.length > 0 ? v : null);

export function normalizeDailySummary(raw) {
  const r = raw ?? {};
  const moderate = num(r.moderateIntensityMinutes);
  const vigorous = num(r.vigorousIntensityMinutes);
  // WHO/Garmin convention: vigorous intensity minutes count double
  const intensity =
    moderate === null && vigorous === null ? null : (moderate ?? 0) + (vigorous ?? 0) * 2;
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
