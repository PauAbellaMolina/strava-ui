export function fmtNumber(n: number): string {
  return n.toLocaleString('en-US');
}

export function fmtKm(meters: number): string {
  return `${(meters / 1000).toFixed(1)} km`;
}

export function fmtElevation(meters: number): string {
  if (meters > 10000) return `${(meters / 1000).toFixed(1)} km`;
  return `${fmtNumber(Math.round(meters))} m`;
}

export function fmtSpeed(metersPerSec: number): string {
  return `${(metersPerSec * 3.6).toFixed(1)} km/h`;
}

export function fmtDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function fmtPace(secondsPerKm: number): string {
  if (!Number.isFinite(secondsPerKm) || secondsPerKm <= 0) return '—';
  const total = Math.round(secondsPerKm);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')} /km`;
}

export function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}
