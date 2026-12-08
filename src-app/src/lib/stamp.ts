/** Words burned onto the stamped copy. Brisbane is AEST all year. */

export function formatStampWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const day = new Intl.DateTimeFormat('en-AU', {
    timeZone: 'Australia/Brisbane',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
  const time = new Intl.DateTimeFormat('en-AU', {
    timeZone: 'Australia/Brisbane',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
  return `${day.replace(',', '')} ${time} AEST`;
}

export function formatStampClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Time not recorded';
  const time = new Intl.DateTimeFormat('en-AU', {
    timeZone: 'Australia/Brisbane',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
  return `${time} AEST`;
}

export function formatCoords(latitude: number, longitude: number): string {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return 'No GPS';
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return 'No GPS';
  const ns = latitude >= 0 ? 'N' : 'S';
  const ew = longitude >= 0 ? 'E' : 'W';
  return `${Math.abs(latitude).toFixed(5)}°${ns} ${Math.abs(longitude).toFixed(5)}°${ew}`;
}

export function stampLines(input: {
  takenAt: string;
  latitude?: number;
  longitude?: number;
  projectName: string;
  area: string;
}): string[] {
  const where =
    input.latitude != null && input.longitude != null ? formatCoords(input.latitude, input.longitude) : 'No GPS';
  const job = [input.projectName.trim() || 'Project', input.area.trim()].filter(Boolean).join(' · ');
  return [formatStampWhen(input.takenAt), where, job];
}
