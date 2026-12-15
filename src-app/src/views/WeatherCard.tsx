import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  forecastUrl,
  formatDayLabel,
  formatDegrees,
  formatMm,
  formatPercent,
  formatUpdated,
  parseOpenMeteoDaily,
  parsePlaceSearch,
  parseReversePlace,
  rainSentence,
  readCachedForecast,
  readSavedPlace,
  WEATHER_PLACE_EVENT,
  reverseGeocodeUrl,
  searchUrl,
  windSentence,
  writeCachedForecast,
  writeSavedPlace,
  type CachedForecast,
  type PlaceHit,
  type SavedPlace,
  type WeatherIcon,
} from '../lib/weather.ts';
import { savedPlaceIsProjectSite } from '../lib/projects.ts';

type Busy = 'gps' | 'forecast' | 'search' | null;

function shortDay(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return new Intl.DateTimeFormat('en-AU', { weekday: 'short', day: 'numeric', timeZone: 'UTC' }).format(date);
}

function storageGet(key: string): string | null {
  return localStorage.getItem(key);
}

function storageSet(key: string, value: string): void {
  localStorage.setItem(key, value);
}

function readInitialForecast(): CachedForecast | null {
  try {
    return readCachedForecast(storageGet);
  } catch {
    return null;
  }
}

function readInitialPlace(): SavedPlace | null {
  try {
    return readSavedPlace(storageGet);
  } catch {
    return null;
  }
}

function getPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: false,
      timeout: 12000,
      maximumAge: 10 * 60 * 1000,
    });
  });
}

function geoCode(error: unknown): number {
  if (typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'number') return error.code;
  return 0;
}

export function WeatherCard({ site, compact = false }: { site: SavedPlace | null; compact?: boolean }) {
  const [forecast, setForecast] = useState<CachedForecast | null>(readInitialForecast);
  const [busy, setBusy] = useState<Busy>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [showSearch, setShowSearch] = useState(false);
  const [daysOpen, setDaysOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const forecastRef = useRef(forecast);
  const requestId = useRef(0);
  const pendingPlace = useRef<SavedPlace | null>(null);
  const sawSite = useRef(false);
  const siteName = site?.name ?? '';
  const siteLat = site?.latitude;
  const siteLon = site?.longitude;

  const rememberPlace = useCallback((place: SavedPlace) => {
    try {
      writeSavedPlace(storageSet, place);
    } catch {
      // The forecast can still load for this visit.
    }
  }, []);

  const remember = useCallback((next: CachedForecast) => {
    forecastRef.current = next;
    try {
      writeCachedForecast(storageSet, next);
      writeSavedPlace(storageSet, next.place);
    } catch {
      // Still show this visit if the phone refuses storage.
    }
    setForecast(next);
  }, []);

  const loadForecast = useCallback(
    async (place: SavedPlace) => {
      if (!navigator.onLine) {
        setBusy(null);
        setMessage(
          forecastRef.current
            ? 'No signal. Showing the forecast saved on this phone.'
            : 'No signal, and there is no saved forecast on this phone yet.',
        );
        if (!forecastRef.current) setShowSearch(true);
        return;
      }
      const id = requestId.current + 1;
      requestId.current = id;
      pendingPlace.current = place;
      setBusy('forecast');
      setMessage(null);
      rememberPlace(place);
      try {
        const response = await fetch(forecastUrl(place.latitude, place.longitude), { cache: 'no-store' });
        if (!response.ok) throw new Error('forecast');
        const parsed = parseOpenMeteoDaily(await response.json());
        if (!parsed.ok) throw new Error(parsed.error);
        if (id !== requestId.current) return;
        remember({ place, updatedAt: new Date().toISOString(), days: parsed.days });
        pendingPlace.current = null;
        setBusy(null);
      } catch {
        if (id !== requestId.current) return;
        pendingPlace.current = null;
        setBusy(null);
        if (forecastRef.current) {
          setMessage(`Could not refresh ${place.name}. Showing the forecast saved on this phone.`);
        } else {
          setMessage('The forecast could not load. Check the signal, or search for a suburb.');
          setShowSearch(true);
        }
      }
    },
    [remember, rememberPlace],
  );

  const locate = useCallback(async () => {
    setMessage(null);
    setShowSearch(false);
    if (!('geolocation' in navigator)) {
      setMessage("This phone cannot share its location. Search for a suburb or town.");
      setShowSearch(true);
      return;
    }
    setBusy('gps');
    try {
      const position = await getPosition();
      const { latitude, longitude } = position.coords;
      let name = `Near ${latitude.toFixed(2)}, ${longitude.toFixed(2)}`;
      try {
        const response = await fetch(reverseGeocodeUrl(latitude, longitude), { cache: 'no-store' });
        if (response.ok) {
          const placeName = parseReversePlace(await response.json());
          if (placeName) name = placeName;
        }
      } catch {
        // Coordinates still identify the forecast if the place name does not load.
      }
      await loadForecast({ name, latitude, longitude, source: 'gps' });
    } catch (error) {
      setBusy(null);
      const denied = geoCode(error) === 1;
      setMessage(
        denied
          ? 'Location is blocked. Search for the suburb or town, and this phone will remember it.'
          : 'Location is unavailable. Search for the suburb or town.',
      );
      if (!forecastRef.current) setShowSearch(true);
    }
  }, [loadForecast]);

  useEffect(() => {
    const onPlace = () => {
      const place = readInitialPlace();
      if (!place || savedPlaceIsProjectSite(place)) {
        if (siteLat == null || siteLon == null) {
          forecastRef.current = null;
          setForecast(null);
          void locate();
        }
        return;
      }
      const pending = pendingPlace.current;
      if (
        place &&
        pending &&
        place.name === pending.name &&
        place.latitude === pending.latitude &&
        place.longitude === pending.longitude
      ) {
        return;
      }
      const cached = readInitialForecast();
      const current = forecastRef.current?.place;
      const same =
        place &&
        current &&
        current.name === place.name &&
        current.latitude === place.latitude &&
        current.longitude === place.longitude;
      if (cached && (!place || (cached.place.name === place.name && cached.place.latitude === place.latitude))) {
        forecastRef.current = cached;
        setForecast(cached);
        return;
      }
      if (place && !same) void loadForecast(place);
    };
    window.addEventListener(WEATHER_PLACE_EVENT, onPlace);
    return () => window.removeEventListener(WEATHER_PLACE_EVENT, onPlace);
  }, [loadForecast, locate, siteLat, siteLon]);

  useEffect(() => {
    if (siteLat != null && siteLon != null) {
      sawSite.current = true;
      void loadForecast({ name: siteName, latitude: siteLat, longitude: siteLon, source: 'search' });
      return;
    }
    if (sawSite.current) return;
    const saved = readInitialPlace();
    if (saved && !savedPlaceIsProjectSite(saved) && saved.source === 'search') {
      void loadForecast(saved);
      return;
    }
    void locate();
  }, [siteName, siteLat, siteLon, loadForecast, locate]);

  async function onSearch(event: FormEvent) {
    event.preventDefault();
    const term = query.trim();
    if (term.length < 2) {
      setHits([]);
      setMessage('Type at least two letters of the suburb or town.');
      return;
    }
    if (!navigator.onLine) {
      setMessage('No signal, so the place search cannot run.');
      return;
    }
    setBusy('search');
    setMessage(null);
    try {
      const response = await fetch(searchUrl(term), { cache: 'no-store' });
      if (!response.ok) throw new Error('search');
      const found = parsePlaceSearch(await response.json());
      setHits(found);
      setMessage(found.length === 0 ? 'No Australian suburb or town matches that.' : null);
    } catch {
      setHits([]);
      setMessage('Place search did not respond. Try again when you have signal.');
    } finally {
      setBusy((current) => (current === 'search' ? null : current));
    }
  }

  function choosePlace(hit: PlaceHit) {
    setHits([]);
    setQuery('');
    setShowSearch(false);
    void loadForecast({
      name: hit.label,
      latitude: hit.latitude,
      longitude: hit.longitude,
      source: 'search',
    });
  }

  function onRefresh() {
    const place = readInitialPlace() ?? forecastRef.current?.place ?? null;
    if (place?.source === 'search') {
      void loadForecast(place);
      return;
    }
    void locate();
  }

  const refreshing = busy === 'gps' || busy === 'forecast';
  if (compact) {
    const today = forecast?.days[0];
    const wet = forecast?.days.filter((day) => day.wet) ?? [];
    const line = today
      ? `${Math.round(today.maxC)}°${wet.length ? ` · Wet ${wet.map((day) => shortDay(day.date)).join(' ')}` : ''}`
      : refreshing
        ? 'Weather…'
        : 'Weather';
    return (
      <div>
        <button type="button" className="wx-line" onClick={() => setDaysOpen((open) => !open)} aria-expanded={daysOpen}>
          <span>{line}</span>
          <span>Days</span>
        </button>
        {daysOpen && forecast ? (
          <ol className="wx-days">
            {forecast.days.map((day) => (
              <li key={day.date} className={day.wet || day.windy ? 'flagged' : ''}>
                <span>{shortDay(day.date)}</span>
                <span>{Math.round(day.maxC)}°</span>
                <span>{day.wet ? 'Wet' : day.windy ? 'Wind' : 'Dry'}</span>
              </li>
            ))}
          </ol>
        ) : null}
      </div>
    );
  }

  return (
    <section className="card weather" aria-labelledby="weather-heading" aria-busy={busy !== null}>
      <div className="weather-head">
        <h2 id="weather-heading">Five-day forecast</h2>
        <button type="button" className="btn small" onClick={onRefresh} disabled={busy !== null}>
          {refreshing ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {forecast ? (
        <>
          <p className="forecast-meta">
            <span className="forecast-where">{forecast.place.name}</span>
            <span>{formatUpdated(forecast.updatedAt)}</span>
          </p>
          <ol className="forecast-strip">
            {forecast.days.map((day) => (
              <li
                key={day.date}
                className={day.wet || day.windy ? 'forecast-col flagged' : 'forecast-col'}
                aria-label={`${formatDayLabel(day.date)}, ${day.summary}. ${formatDegrees(day.maxC)} max, ${formatDegrees(day.minC)} min. ${rainSentence(day)}. ${windSentence(day)}.${day.wet ? ' Wet day.' : ''}${day.windy ? ' High wind.' : ''}`}
              >
                <span className="forecast-day">{shortDay(day.date)}</span>
                <WeatherGlyph name={day.icon} />
                <span className="forecast-max">{formatDegrees(day.maxC)}</span>
                <span className="forecast-min">{formatDegrees(day.minC)}</span>
                <span className="forecast-rain">{formatMm(day.rainMm)}</span>
                <span className="forecast-rain">{formatPercent(day.rainChance)}</span>
                <span className="forecast-gust">{Math.round(day.gustKmh)} km/h</span>
                <span className="forecast-flags">
                  {day.wet ? <span className="flag wet">Wet</span> : null}
                  {day.windy ? <span className="flag wind">Wind</span> : null}
                </span>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p>{refreshing ? "Finding the forecast for this phone's location…" : 'No forecast saved on this phone yet.'}</p>
      )}

      {message ? (
        <p className="hint" role="status">
          {message}
        </p>
      ) : null}

      <div className="weather-actions">
        <button type="button" className="btn small" onClick={() => setShowSearch((open) => !open)} aria-expanded={showSearch}>
          {showSearch ? 'Hide search' : 'Place'}
        </button>
        {forecast?.place.source === 'search' ? (
          <button type="button" className="btn small" onClick={() => void locate()} disabled={busy !== null}>
            Use GPS
          </button>
        ) : null}
      </div>

      {showSearch ? (
        <form className="stack" onSubmit={(event) => void onSearch(event)}>
          <div className="field">
            <label htmlFor="weather-place">Suburb or town</label>
            <input
              id="weather-place"
              value={query}
              placeholder="Yatala, Beenleigh, Brisbane"
              onChange={(event) => setQuery(event.target.value)}
              autoComplete="off"
              enterKeyHint="search"
            />
          </div>
          <button type="submit" className="btn primary" disabled={busy !== null}>
            {busy === 'search' ? 'Searching…' : 'Find place'}
          </button>
          {hits.length > 0 ? (
            <div className="stack">
              {hits.map((hit) => (
                <button key={`${hit.id}-${hit.latitude}`} type="button" className="list-link" onClick={() => choosePlace(hit)}>
                  <strong>{hit.label}</strong>
                </button>
              ))}
            </div>
          ) : null}
        </form>
      ) : null}
    </section>
  );
}

function WeatherGlyph({ name }: { name: WeatherIcon }) {
  const paths: Record<WeatherIcon, ReactNode> = {
    sun: (
      <>
        <circle cx="12" cy="12" r="4" fill="currentColor" />
        <path
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.1 5.1l1.6 1.6M17.3 17.3l1.6 1.6M18.9 5.1l-1.6 1.6M6.7 17.3l-1.6 1.6"
        />
      </>
    ),
    partly: (
      <>
        <circle cx="8" cy="8" r="3" fill="currentColor" />
        <path stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" d="M8 2.4v1.6M8 12v1.6M2.4 8h1.6M12 8h1.6" />
        <path fill="currentColor" d="M9.2 18.5h8.2a3.2 3.2 0 0 0 .3-6.4 4.4 4.4 0 0 0-8.4-1A3 3 0 0 0 9.2 18.5z" />
      </>
    ),
    cloud: <path fill="currentColor" d="M7.2 18.2h9.4a3.6 3.6 0 0 0 .4-7.2 5 5 0 0 0-9.6-1.2 3.3 3.3 0 0 0-.2 8.4z" />,
    fog: (
      <path
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        d="M4 8h16M3 12h18M5 16h14"
      />
    ),
    rain: (
      <>
        <path fill="currentColor" d="M7 14.2h9.2a3.4 3.4 0 0 0 .3-6.8 4.8 4.8 0 0 0-9.2-1.1A3.1 3.1 0 0 0 7 14.2z" />
        <path stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="M8 16.6l-1 2.4M12 16.6l-1 2.4M16 16.6l-1 2.4" />
      </>
    ),
    storm: (
      <>
        <path fill="currentColor" d="M6.8 13.4h9.4a3.4 3.4 0 0 0 .3-6.8 4.8 4.8 0 0 0-9.3-1A3.1 3.1 0 0 0 6.8 13.4z" />
        <path fill="currentColor" d="M13 13.2h-3.2l.6 3.2H8.2L12.4 22l-.5-3.6H14.6L13 13.2z" />
      </>
    ),
    snow: (
      <>
        <path fill="currentColor" d="M7 14h9.2a3.4 3.4 0 0 0 .3-6.8 4.8 4.8 0 0 0-9.2-1.1A3.1 3.1 0 0 0 7 14z" />
        <path stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" d="M8 17.2v2.4M7 18.4h2.2M12 17.2v2.4M11 18.4h2.2M16 17.2v2.4M15 18.4h2.2" />
      </>
    ),
  };
  return (
    <svg className="weather-icon" viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}
