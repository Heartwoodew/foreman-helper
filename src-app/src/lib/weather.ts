/**
 * Five-day site forecast for earthworks.
 * Numbers come from Open-Meteo (no key). The last forecast is kept in localStorage
 * under ffh-weather-v1, separate from site logs, so it still shows with no signal.
 * Wet-day and high-wind flags are indicative only.
 */

export const EARTHWORKS = {
  rainMm: 5,
  rainChance: 60,
  gustKmh: 40,
} as const;

export const WEATHER_STORAGE_KEY = 'ffh-weather-v1';
export const WEATHER_PLACE_KEY = 'ffh-weather-place-v1';
/** Snapshot of this phone’s place and forecast, restored when an account signs out. */
export const DEVICE_WEATHER_KEY = 'ffh-weather-device-stash';
export const WEATHER_PLACE_EVENT = 'ffh-weather-place';

let placeSync: ((place: SavedPlace) => void) | null = null;

/** Called when this phone saves a place, so a signed-in account can copy it. */
export function setWeatherPlaceSync(listener: ((place: SavedPlace) => void) | null): void {
  placeSync = listener;
}

function broadcastPlace(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(WEATHER_PLACE_EVENT));
}

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

const ICONS = ['sun', 'partly', 'cloud', 'fog', 'rain', 'storm', 'snow'] as const;

export type WeatherIcon = (typeof ICONS)[number];

export type PlaceSource = 'gps' | 'search';

export type SavedPlace = {
  name: string;
  latitude: number;
  longitude: number;
  source: PlaceSource;
};

export type StoredDay = {
  date: string;
  code: number;
  maxC: number;
  minC: number;
  rainMm: number;
  rainChance: number;
  windKmh: number;
  gustKmh: number;
  windDeg: number;
};

export type ForecastDay = StoredDay & {
  summary: string;
  icon: WeatherIcon;
  windDir: string;
  wet: boolean;
  windy: boolean;
};

export type CachedForecast = {
  place: SavedPlace;
  updatedAt: string;
  days: ForecastDay[];
};

export type PlaceHit = {
  id: number;
  name: string;
  label: string;
  latitude: number;
  longitude: number;
};

const SUMMARIES: Record<number, string> = {
  0: 'Clear',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Freezing fog',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Heavy drizzle',
  56: 'Light freezing drizzle',
  57: 'Freezing drizzle',
  61: 'Light rain',
  63: 'Rain',
  65: 'Heavy rain',
  66: 'Light freezing rain',
  67: 'Freezing rain',
  71: 'Light snow',
  73: 'Snow',
  75: 'Heavy snow',
  77: 'Snow grains',
  80: 'Light showers',
  81: 'Showers',
  82: 'Heavy showers',
  85: 'Light snow showers',
  86: 'Snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with hail',
  99: 'Thunderstorm with heavy hail',
};

export function weatherSummary(code: number): string {
  return SUMMARIES[code] ?? 'Weather not coded';
}

export function weatherIcon(code: number): WeatherIcon {
  if (code === 0 || code === 1) return 'sun';
  if (code === 2) return 'partly';
  if (code === 3) return 'cloud';
  if (code === 45 || code === 48) return 'fog';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95 && code <= 99) return 'storm';
  return 'cloud';
}

/** Eight-point compass. 0° and 360° are north. */
export function windCompass(degrees: number): string {
  const normalised = ((degrees % 360) + 360) % 360;
  const index = Math.round(normalised / 45) % 8;
  return COMPASS[index] ?? 'N';
}

export function earthworksFlags(day: Pick<StoredDay, 'rainMm' | 'rainChance' | 'gustKmh'>): {
  wet: boolean;
  windy: boolean;
} {
  return {
    wet: day.rainMm >= EARTHWORKS.rainMm || day.rainChance >= EARTHWORKS.rainChance,
    windy: day.gustKmh >= EARTHWORKS.gustKmh,
  };
}

function weekdayName(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return new Intl.DateTimeFormat('en-AU', { weekday: 'short', timeZone: 'UTC' }).format(date);
}

function dayStamp(iso: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return Number.NaN;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/** "Wed–Thu" for a run of days, "Wed, Sat" when a day is missing. */
function daySpan(days: ForecastDay[]): string {
  const groups: ForecastDay[][] = [];
  for (const day of days) {
    const previous = groups[groups.length - 1];
    const last = previous?.[previous.length - 1];
    if (last && dayStamp(day.date) - dayStamp(last.date) === 86_400_000) previous.push(day);
    else groups.push([day]);
  }
  return groups
    .map((group) => {
      const start = weekdayName(group[0].date);
      const end = weekdayName(group[group.length - 1].date);
      return group.length === 1 ? start : `${start}–${end}`;
    })
    .join(', ');
}

/** One line for the home bar. Wet days win over wind. No dates, so it stays on one line. */
export function compactForecastLine(days: ForecastDay[]): string {
  const today = days[0];
  if (!today) return 'Weather';
  const temp = `${Math.round(today.maxC)}°`;
  const wet = days.filter((day) => day.wet);
  const wind = days.filter((day) => day.windy);
  if (wet.length > 0) return `${temp} · Wet ${daySpan(wet)}`;
  if (wind.length > 0) return `${temp} · Wind ${daySpan(wind)}`;
  return temp;
}

export function presentDay(day: StoredDay): ForecastDay {
  const code = Math.round(day.code);
  return {
    ...day,
    code,
    summary: weatherSummary(code),
    icon: weatherIcon(code),
    windDir: windCompass(day.windDeg),
    ...earthworksFlags(day),
  };
}

export function formatDegrees(value: number): string {
  return `${Math.round(value)}°`;
}

export function formatMm(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  const text = Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1);
  return `${text} mm`;
}

export function formatPercent(value: number): string {
  return `${Math.round(value)}%`;
}

export function formatKmh(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  const text = Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1);
  return `${text} km/h`;
}

export function rainSentence(day: Pick<StoredDay, 'rainMm' | 'rainChance'>): string {
  return `Rain ${formatMm(day.rainMm)}, ${formatPercent(day.rainChance)} chance`;
}

export function windSentence(day: Pick<ForecastDay, 'windKmh' | 'windDir' | 'gustKmh'>): string {
  return `Wind ${formatKmh(day.windKmh)} from the ${day.windDir}, gusts ${formatKmh(day.gustKmh)}`;
}

/** Calendar date from an Open-Meteo daily date (already in the requested timezone). */
export function formatDayLabel(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return new Intl.DateTimeFormat('en-AU', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(date);
}

export function formatUpdated(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'an unknown time';
  return new Intl.DateTimeFormat('en-AU', {
    timeZone: 'Australia/Brisbane',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function forecastUrl(latitude: number, longitude: number): string {
  const params = new URLSearchParams({
    latitude: latitude.toFixed(4),
    longitude: longitude.toFixed(4),
    daily: [
      'weather_code',
      'temperature_2m_max',
      'temperature_2m_min',
      'precipitation_sum',
      'precipitation_probability_max',
      'wind_speed_10m_max',
      'wind_gusts_10m_max',
      'wind_direction_10m_dominant',
    ].join(','),
    timezone: 'Australia/Brisbane',
    forecast_days: '5',
    wind_speed_unit: 'kmh',
  });
  return `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
}

export function reverseGeocodeUrl(latitude: number, longitude: number): string {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    localityLanguage: 'en',
  });
  return `https://api.bigdatacloud.net/data/reverse-geocode-client?${params.toString()}`;
}

export function searchUrl(name: string): string {
  const params = new URLSearchParams({
    name,
    count: '6',
    language: 'en',
    format: 'json',
    countryCode: 'AU',
  });
  return `https://geocoding-api.open-meteo.com/v1/search?${params.toString()}`;
}

function clean(value: string | undefined): string {
  return value?.replace(/\s+/g, ' ').trim() ?? '';
}

export function formatPlaceName(input: { locality?: string; city?: string; region?: string }): string | null {
  const locality = clean(input.locality);
  const city = clean(input.city);
  const region = clean(input.region);
  const distinctCity = city && city.toLowerCase() !== locality.toLowerCase() ? city : '';
  const place = [locality, distinctCity].filter(Boolean).join(', ');
  const label = [place, region].filter(Boolean).join(', ');
  return label || null;
}

export function formatSearchLabel(input: { name: string; admin1?: string; admin2?: string }): string {
  const name = clean(input.name);
  const admin2 = clean(input.admin2);
  const admin1 = clean(input.admin1);
  const parts = [name];
  if (admin2 && admin2.toLowerCase() !== name.toLowerCase()) parts.push(admin2);
  if (admin1 && admin1.toLowerCase() !== name.toLowerCase()) parts.push(admin1);
  return parts.join(', ');
}

export function parseReversePlace(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const row = payload as Record<string, unknown>;
  return formatPlaceName({
    locality: typeof row.locality === 'string' ? row.locality : undefined,
    city: typeof row.city === 'string' ? row.city : undefined,
    region: typeof row.principalSubdivision === 'string' ? row.principalSubdivision : undefined,
  });
}

export function parsePlaceSearch(payload: unknown): PlaceHit[] {
  if (!payload || typeof payload !== 'object') return [];
  const results = (payload as { results?: unknown }).results;
  if (!Array.isArray(results)) return [];
  const hits: PlaceHit[] = [];
  for (const row of results) {
    if (!row || typeof row !== 'object') continue;
    const record = row as Record<string, unknown>;
    if (typeof record.name !== 'string') continue;
    if (typeof record.latitude !== 'number' || typeof record.longitude !== 'number') continue;
    if (!Number.isFinite(record.latitude) || !Number.isFinite(record.longitude)) continue;
    if (record.latitude < -90 || record.latitude > 90 || record.longitude < -180 || record.longitude > 180) continue;
    hits.push({
      id: typeof record.id === 'number' ? record.id : hits.length,
      name: record.name,
      label: formatSearchLabel({
        name: record.name,
        admin1: typeof record.admin1 === 'string' ? record.admin1 : undefined,
        admin2: typeof record.admin2 === 'string' ? record.admin2 : undefined,
      }),
      latitude: record.latitude,
      longitude: record.longitude,
    });
  }
  return hits;
}

type ParseResult = { ok: true; days: ForecastDay[] } | { ok: false; error: string };

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function unitsAccepted(payload: object): string | null {
  const units = (payload as { daily_units?: unknown }).daily_units;
  if (!units || typeof units !== 'object') return null;
  const row = units as Record<string, unknown>;
  const expected: Record<string, string> = {
    temperature_2m_max: '°C',
    temperature_2m_min: '°C',
    precipitation_sum: 'mm',
    precipitation_probability_max: '%',
    wind_speed_10m_max: 'km/h',
    wind_gusts_10m_max: 'km/h',
  };
  for (const [key, unit] of Object.entries(expected)) {
    if (row[key] !== undefined && row[key] !== unit) return `Forecast units for ${key} were ${String(row[key])}, not ${unit}.`;
  }
  return null;
}

const DAILY_KEYS = [
  'weather_code',
  'temperature_2m_max',
  'temperature_2m_min',
  'precipitation_sum',
  'precipitation_probability_max',
  'wind_speed_10m_max',
  'wind_gusts_10m_max',
  'wind_direction_10m_dominant',
] as const;

export function parseOpenMeteoDaily(payload: unknown): ParseResult {
  if (!payload || typeof payload !== 'object') return { ok: false, error: 'Forecast was not a JSON object.' };
  const unitError = unitsAccepted(payload);
  if (unitError) return { ok: false, error: unitError };
  const daily = (payload as { daily?: unknown }).daily;
  if (!daily || typeof daily !== 'object') return { ok: false, error: 'Forecast had no daily block.' };
  const block = daily as Record<string, unknown>;
  const time = block.time;
  if (!Array.isArray(time) || time.length === 0) return { ok: false, error: 'Forecast had no days.' };
  for (const key of DAILY_KEYS) {
    if (!Array.isArray(block[key])) return { ok: false, error: `Forecast was missing ${key}.` };
  }
  const count = Math.min(5, time.length);
  const days: ForecastDay[] = [];
  for (let index = 0; index < count; index += 1) {
    const date = time[index];
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return { ok: false, error: 'A forecast date was not usable.' };
    }
    const code = finiteNumber((block.weather_code as unknown[])[index]);
    const maxC = finiteNumber((block.temperature_2m_max as unknown[])[index]);
    const minC = finiteNumber((block.temperature_2m_min as unknown[])[index]);
    const rainMm = finiteNumber((block.precipitation_sum as unknown[])[index]);
    const rainChance = finiteNumber((block.precipitation_probability_max as unknown[])[index]);
    const windKmh = finiteNumber((block.wind_speed_10m_max as unknown[])[index]);
    const gustKmh = finiteNumber((block.wind_gusts_10m_max as unknown[])[index]);
    const windDeg = finiteNumber((block.wind_direction_10m_dominant as unknown[])[index]);
    if (
      code === null ||
      maxC === null ||
      minC === null ||
      rainMm === null ||
      rainChance === null ||
      windKmh === null ||
      gustKmh === null ||
      windDeg === null
    ) {
      return { ok: false, error: 'A forecast day had a missing number.' };
    }
    days.push(presentDay({ date, code, maxC, minC, rainMm, rainChance, windKmh, gustKmh, windDeg }));
  }
  return { ok: true, days };
}

function isPlace(value: unknown): value is SavedPlace {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.name === 'string' &&
    row.name.trim().length > 0 &&
    row.name.length <= 180 &&
    typeof row.latitude === 'number' &&
    row.latitude >= -90 &&
    row.latitude <= 90 &&
    typeof row.longitude === 'number' &&
    row.longitude >= -180 &&
    row.longitude <= 180 &&
    (row.source === 'gps' || row.source === 'search')
  );
}

function asStoredDay(value: unknown): StoredDay | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (typeof row.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) return null;
  const code = finiteNumber(row.code);
  const maxC = finiteNumber(row.maxC);
  const minC = finiteNumber(row.minC);
  const rainMm = finiteNumber(row.rainMm);
  const rainChance = finiteNumber(row.rainChance);
  const windKmh = finiteNumber(row.windKmh);
  const gustKmh = finiteNumber(row.gustKmh);
  const windDeg = finiteNumber(row.windDeg);
  if (
    code === null ||
    maxC === null ||
    minC === null ||
    rainMm === null ||
    rainChance === null ||
    windKmh === null ||
    gustKmh === null ||
    windDeg === null
  ) {
    return null;
  }
  return { date: row.date, code, maxC, minC, rainMm, rainChance, windKmh, gustKmh, windDeg };
}

export function readCachedForecast(getItem: (key: string) => string | null): CachedForecast | null {
  let raw: string | null;
  try {
    raw = getItem(WEATHER_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    const row = parsed as Record<string, unknown>;
    if (!isPlace(row.place)) return null;
    if (typeof row.updatedAt !== 'string' || Number.isNaN(Date.parse(row.updatedAt))) return null;
    if (!Array.isArray(row.days) || row.days.length === 0 || row.days.length > 5) return null;
    const days: ForecastDay[] = [];
    for (const day of row.days) {
      const stored = asStoredDay(day);
      if (!stored) return null;
      days.push(presentDay(stored));
    }
    return { place: row.place, updatedAt: row.updatedAt, days };
  } catch {
    return null;
  }
}

export function writeCachedForecast(setItem: (key: string, value: string) => void, cache: CachedForecast): void {
  setItem(WEATHER_STORAGE_KEY, JSON.stringify(cache));
}

export function readSavedPlace(getItem: (key: string) => string | null): SavedPlace | null {
  let raw: string | null;
  try {
    raw = getItem(WEATHER_PLACE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return isPlace(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function writeSavedPlace(setItem: (key: string, value: string) => void, place: SavedPlace): void {
  setItem(WEATHER_PLACE_KEY, JSON.stringify(place));
  placeSync?.(place);
  broadcastPlace();
}

/** Drop the saved place and tell the forecast and radar to look again. */
export function dropSavedPlace(removeItem: (key: string) => void): void {
  removeItem(WEATHER_PLACE_KEY);
  broadcastPlace();
}

/** Apply a place from the account without sending it straight back to the account. */
export function applySavedPlace(setItem: (key: string, value: string) => void, place: SavedPlace): void {
  setItem(WEATHER_PLACE_KEY, JSON.stringify(place));
  broadcastPlace();
}

type WeatherStore = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};

/** Keep the phone’s forecast aside before an account replaces it. Does nothing if a stash already exists. */
export function stashDeviceWeather(store: WeatherStore): void {
  if (store.getItem(DEVICE_WEATHER_KEY) !== null) return;
  store.setItem(
    DEVICE_WEATHER_KEY,
    JSON.stringify({
      place: store.getItem(WEATHER_PLACE_KEY),
      forecast: store.getItem(WEATHER_STORAGE_KEY),
    }),
  );
}

/** Put the phone’s forecast back and drop the stash. */
export function restoreDeviceWeather(store: WeatherStore): void {
  const raw = store.getItem(DEVICE_WEATHER_KEY);
  if (raw === null) return;
  store.removeItem(DEVICE_WEATHER_KEY);
  try {
    const parsed = JSON.parse(raw) as { place?: string | null; forecast?: string | null };
    if (parsed.place) store.setItem(WEATHER_PLACE_KEY, parsed.place);
    else store.removeItem(WEATHER_PLACE_KEY);
    if (parsed.forecast) store.setItem(WEATHER_STORAGE_KEY, parsed.forecast);
    else store.removeItem(WEATHER_STORAGE_KEY);
  } catch {
    store.removeItem(WEATHER_PLACE_KEY);
    store.removeItem(WEATHER_STORAGE_KEY);
  }
  broadcastPlace();
}
