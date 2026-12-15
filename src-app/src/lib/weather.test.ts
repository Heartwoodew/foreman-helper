import { describe, expect, it } from 'vitest';
import {
  compactForecastLine,
  DEVICE_WEATHER_KEY,
  EARTHWORKS,
  earthworksFlags,
  forecastUrl,
  formatDayLabel,
  formatMm,
  formatUpdated,
  parseOpenMeteoDaily,
  parsePlaceSearch,
  parseReversePlace,
  presentDay,
  rainSentence,
  readCachedForecast,
  readSavedPlace,
  restoreDeviceWeather,
  stashDeviceWeather,
  weatherIcon,
  weatherSummary,
  windCompass,
  WEATHER_STORAGE_KEY,
  windSentence,
  writeCachedForecast,
  writeSavedPlace,
  type CachedForecast,
  type ForecastDay,
  type StoredDay,
} from './weather.ts';

const yatalaDay = {
  date: '2026-12-02',
  code: 61,
  maxC: 26.9,
  minC: 17.4,
  rainMm: 8.2,
  rainChance: 70,
  windKmh: 22.2,
  gustKmh: 45.4,
  windDeg: 135,
};

function day(date: string, extra: Partial<StoredDay> = {}): ForecastDay {
  return presentDay({
    date,
    code: 0,
    maxC: 33,
    minC: 20,
    rainMm: 0,
    rainChance: 0,
    windKmh: 10,
    gustKmh: 15,
    windDeg: 0,
    ...extra,
  });
}

describe('compact home line', () => {
  it('names a run of wet days without dates', () => {
    const line = compactForecastLine([
      day('2026-12-15'),
      day('2026-12-16', { rainMm: 8 }),
      day('2026-12-17', { rainMm: 6 }),
      day('2026-12-18'),
      day('2026-12-19'),
    ]);
    expect(line).toBe('33° · Wet Wed–Thu');
  });

  it('separates wet days that are not next to each other', () => {
    const line = compactForecastLine([
      day('2026-12-15'),
      day('2026-12-16', { rainChance: 70 }),
      day('2026-12-17'),
      day('2026-12-18'),
      day('2026-12-19', { rainMm: 12 }),
    ]);
    expect(line).toBe('33° · Wet Wed, Sat');
  });

  it('uses wind only when no day is wet', () => {
    expect(compactForecastLine([day('2026-12-15'), day('2026-12-16', { gustKmh: 45 })])).toBe('33° · Wind Wed');
  });

  it('stays a temperature when nothing is flagged', () => {
    expect(compactForecastLine([day('2026-12-15', { maxC: 32.4 })])).toBe('32°');
  });

  it('collapses a whole wet week into one span', () => {
    const line = compactForecastLine([
      day('2026-12-15', { rainMm: 6 }),
      day('2026-12-16', { rainMm: 6 }),
      day('2026-12-17', { rainMm: 6 }),
      day('2026-12-18', { rainMm: 6 }),
      day('2026-12-19', { rainMm: 6 }),
    ]);
    expect(line).toBe('33° · Wet Tue–Sat');
    expect(line.length).toBeLessThan(24);
  });
});

describe('earthworks thresholds', () => {
  it('uses the indicative rain and gust cut-offs', () => {
    expect(EARTHWORKS).toEqual({ rainMm: 5, rainChance: 60, gustKmh: 40 });
  });

  it('flags a wet day at 5 mm or a 60% chance, and high wind at 40 km/h', () => {
    expect(earthworksFlags({ rainMm: 4.9, rainChance: 59, gustKmh: 39.9 })).toEqual({ wet: false, windy: false });
    expect(earthworksFlags({ rainMm: 5, rainChance: 0, gustKmh: 0 })).toEqual({ wet: true, windy: false });
    expect(earthworksFlags({ rainMm: 0, rainChance: 60, gustKmh: 10 })).toEqual({ wet: true, windy: false });
    expect(earthworksFlags({ rainMm: 0, rainChance: 0, gustKmh: 40 })).toEqual({ wet: false, windy: true });
    expect(earthworksFlags({ rainMm: 12, rainChance: 80, gustKmh: 55 })).toEqual({ wet: true, windy: true });
  });

  it('rebuilds the summary, compass and flags from the stored numbers', () => {
    const day = presentDay(yatalaDay);
    expect(day.summary).toBe('Light rain');
    expect(day.icon).toBe('rain');
    expect(day.windDir).toBe('SE');
    expect(day.wet).toBe(true);
    expect(day.windy).toBe(true);
    expect(rainSentence(day)).toBe('Rain 8.2 mm, 70% chance');
    expect(windSentence(day)).toBe('Wind 22.2 km/h from the SE, gusts 45.4 km/h');
    expect(formatMm(0)).toBe('0 mm');
    expect(formatMm(5)).toBe('5 mm');
  });
});

describe('open-meteo daily parse', () => {
  const payload = {
    timezone: 'Australia/Brisbane',
    daily_units: {
      temperature_2m_max: '°C',
      temperature_2m_min: '°C',
      precipitation_sum: 'mm',
      precipitation_probability_max: '%',
      wind_speed_10m_max: 'km/h',
      wind_gusts_10m_max: 'km/h',
    },
    daily: {
      time: ['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'],
      weather_code: [1, 61, 3, 95, 0, 2],
      temperature_2m_max: [29.2, 24.4, 22.1, 26, 31.2, 28],
      temperature_2m_min: [18.4, 19.1, 17, 18.8, 20, 19],
      precipitation_sum: [0, 4.9, 0.2, 18.5, 0, 1],
      precipitation_probability_max: [10, 59, 60, 90, 0, 20],
      wind_speed_10m_max: [15, 20, 18, 28, 12, 14],
      wind_gusts_10m_max: [28, 39.9, 40, 62, 22, 30],
      wind_direction_10m_dominant: [0, 90, 180, 270, 359, 45],
    },
  };

  it('keeps five days and flags only the days that affect earthworks', () => {
    const parsed = parseOpenMeteoDaily(payload);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.days).toHaveLength(5);
    expect(parsed.days.map((day) => day.date)).toEqual([
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ]);
    expect(parsed.days.map((day) => [day.wet, day.windy])).toEqual([
      [false, false],
      [false, false],
      [true, true],
      [true, true],
      [false, false],
    ]);
    expect(parsed.days[0]?.summary).toBe('Mainly clear');
    expect(parsed.days[3]?.summary).toBe('Thunderstorm');
    expect(parsed.days[3]?.icon).toBe('storm');
    expect(parsed.days.map((day) => day.windDir)).toEqual(['N', 'E', 'S', 'W', 'N']);
  });

  it('rejects a payload in the wrong units, a missing number, and a non-object', () => {
    const wrongUnits = parseOpenMeteoDaily({
      daily_units: { wind_gusts_10m_max: 'm/s' },
      daily: payload.daily,
    });
    expect(wrongUnits.ok).toBe(false);
    const missing = parseOpenMeteoDaily({
      daily: { ...payload.daily, precipitation_sum: [0, null, 0, 0, 0, 0] },
    });
    expect(missing.ok).toBe(false);
    expect(parseOpenMeteoDaily(null).ok).toBe(false);
    expect(parseOpenMeteoDaily({ daily: { time: [] } }).ok).toBe(false);
  });

  it('asks Open-Meteo for Brisbane time, five days and km/h', () => {
    const url = new URL(forecastUrl(-27.7554, 153.2222));
    expect(url.origin + url.pathname).toBe('https://api.open-meteo.com/v1/forecast');
    expect(url.searchParams.get('timezone')).toBe('Australia/Brisbane');
    expect(url.searchParams.get('forecast_days')).toBe('5');
    expect(url.searchParams.get('wind_speed_unit')).toBe('kmh');
    expect(url.searchParams.get('latitude')).toBe('-27.7554');
    expect(url.searchParams.get('longitude')).toBe('153.2222');
  });
});

describe('place names', () => {
  it('names the suburb, city and state, and reads a search hit', () => {
    expect(
      parseReversePlace({ locality: 'Yatala', city: 'Gold Coast', principalSubdivision: 'Queensland' }),
    ).toBe('Yatala, Gold Coast, Queensland');
    expect(parseReversePlace({ locality: 'Brisbane', city: 'Brisbane', principalSubdivision: 'Queensland' })).toBe(
      'Brisbane, Queensland',
    );
    expect(parseReversePlace({})).toBeNull();
    const hits = parsePlaceSearch({
      results: [
        { id: 7, name: 'Yatala', latitude: -27.72, longitude: 153.22, admin1: 'Queensland', admin2: 'Gold Coast' },
        { name: 'Nope' },
        { name: 'Broken', latitude: Number.NaN, longitude: 1 },
      ],
    });
    expect(hits).toEqual([
      { id: 7, name: 'Yatala', label: 'Yatala, Gold Coast, Queensland', latitude: -27.72, longitude: 153.22 },
    ]);
    expect(parsePlaceSearch({ results: null })).toEqual([]);
  });
});

describe('forecast cache', () => {
  it('round-trips the last forecast and recomputes a stale flag', () => {
    const memory = new Map<string, string>();
    const cache: CachedForecast = {
      place: { name: 'Yatala, Queensland', latitude: -27.72, longitude: 153.22, source: 'search' },
      updatedAt: '2026-12-02T05:15:00.000Z',
      days: [presentDay({ ...yatalaDay, rainMm: 9, gustKmh: 41 })],
    };
    cache.days[0] = { ...cache.days[0], wet: false, windy: false, summary: 'WRONG' };
    writeCachedForecast((key, value) => memory.set(key, value), cache);
    const read = readCachedForecast((key) => memory.get(key) ?? null);
    expect(read?.place).toEqual(cache.place);
    expect(read?.days[0]?.wet).toBe(true);
    expect(read?.days[0]?.windy).toBe(true);
    expect(read?.days[0]?.summary).toBe('Light rain');
    expect(formatUpdated('2026-12-02T05:15:00.000Z')).toMatch(/2 Dec/i);
    expect(formatUpdated('2026-12-02T05:15:00.000Z')).toMatch(/3:15/);
    expect(formatDayLabel('2026-12-02')).toMatch(/Wed/);
    expect(formatDayLabel('2026-12-02')).toMatch(/2/);
    expect(formatDayLabel('2026-12-02')).toMatch(/Dec/);
  });

  it('ignores a corrupt or empty cache', () => {
    expect(readCachedForecast(() => null)).toBeNull();
    expect(readCachedForecast(() => '{')).toBeNull();
    expect(readCachedForecast(() => JSON.stringify({ place: { name: 'X' }, days: [] }))).toBeNull();
    expect(readCachedForecast(() => { throw new Error('blocked'); })).toBeNull();
  });

  it('remembers a chosen place on its own', () => {
    const memory = new Map<string, string>();
    const place = { name: 'Beenleigh, Queensland', latitude: -27.71, longitude: 153.2, source: 'search' as const };
    writeSavedPlace((key, value) => memory.set(key, value), place);
    expect(readSavedPlace((key) => memory.get(key) ?? null)).toEqual(place);
    expect(readSavedPlace(() => '{"name":"X"}')).toBeNull();
  });

  it('restores the phone forecast after an account overwrites it', () => {
    const memory = new Map<string, string>();
    const store = {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => {
        memory.set(key, value);
      },
      removeItem: (key: string) => {
        memory.delete(key);
      },
    };
    writeSavedPlace(store.setItem, { name: 'Yatala, Queensland', latitude: -27.7, longitude: 153.2, source: 'search' });
    store.setItem(WEATHER_STORAGE_KEY, '{"place":"phone"}');
    stashDeviceWeather(store);
    writeSavedPlace(store.setItem, { name: 'Beenleigh, Queensland', latitude: -27.71, longitude: 153.2, source: 'gps' });
    store.setItem(WEATHER_STORAGE_KEY, '{"place":"account"}');
    stashDeviceWeather(store);
    restoreDeviceWeather(store);
    expect(readSavedPlace(store.getItem)?.name).toBe('Yatala, Queensland');
    expect(store.getItem(WEATHER_STORAGE_KEY)).toBe('{"place":"phone"}');
    expect(store.getItem(DEVICE_WEATHER_KEY)).toBeNull();
  });
});

describe('weather codes and compass', () => {
  it('maps familiar codes and wraps the compass at north', () => {
    expect(weatherSummary(95)).toBe('Thunderstorm');
    expect(weatherSummary(1234)).toBe('Weather not coded');
    expect(weatherIcon(0)).toBe('sun');
    expect(weatherIcon(2)).toBe('partly');
    expect(weatherIcon(45)).toBe('fog');
    expect(weatherIcon(73)).toBe('snow');
    expect(weatherIcon(80)).toBe('rain');
    expect(windCompass(0)).toBe('N');
    expect(windCompass(360)).toBe('N');
    expect(windCompass(-90)).toBe('W');
    expect(windCompass(22)).toBe('N');
    expect(windCompass(22.5)).toBe('NE');
  });
});
