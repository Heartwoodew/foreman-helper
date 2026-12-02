import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  formatRadarTime,
  initialFrameIndex,
  radarTileUrl,
  selectRadarFrames,
  zoomForSpanKm,
  type RadarFrame,
} from '../lib/radar.ts';
import { readCachedForecast, readSavedPlace, WEATHER_PLACE_EVENT, type SavedPlace } from '../lib/weather.ts';

const RADAR_INDEX = 'https://api.rainviewer.com/public/weather-maps.json';

function storageGet(key: string): string | null {
  return localStorage.getItem(key);
}

function currentPlace(): SavedPlace | null {
  try {
    return readSavedPlace(storageGet) ?? readCachedForecast(storageGet)?.place ?? null;
  } catch {
    return null;
  }
}

function markerStyle(dark: boolean): L.CircleMarkerOptions {
  return {
    radius: 9,
    weight: 3,
    color: dark ? '#f6f1e7' : '#1a1612',
    fillColor: dark ? '#f59e0b' : '#9a3412',
    fillOpacity: 1,
  };
}

export function RadarMap() {
  const [online, setOnline] = useState(() => navigator.onLine);
  const [place, setPlace] = useState<SavedPlace | null>(currentPlace);
  const [frames, setFrames] = useState<RadarFrame[]>([]);
  const [host, setHost] = useState('');
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [radarNote, setRadarNote] = useState<string | null>(null);
  const mapNode = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const radarRef = useRef<L.TileLayer | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);

  useEffect(() => {
    const onPlace = () => {
      const next = currentPlace();
      setPlace((previous) => {
        if (!next) return previous;
        if (
          previous &&
          previous.name === next.name &&
          previous.latitude === next.latitude &&
          previous.longitude === next.longitude
        ) {
          return previous;
        }
        return next;
      });
    };
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener(WEATHER_PLACE_EVENT, onPlace);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener(WEATHER_PLACE_EVENT, onPlace);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!online || !place) return;
    const node = mapNode.current;
    if (!node) return;
    const dark = document.documentElement.dataset.theme === 'dark';
    setFrames([]);
    setPlaying(false);
    setRadarNote(null);
    const map = L.map(node, {
      zoomSnap: 0.1,
      zoomDelta: 1,
      attributionControl: true,
      zoomControl: true,
    });
    const zoom = zoomForSpanKm(place.latitude, node.clientWidth || 340, 130);
    map.setView([place.latitude, place.longitude], zoom);
    map.setMinZoom(6);
    map.setMaxZoom(12);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
      updateWhenIdle: true,
    }).addTo(map);
    map.createPane('radar');
    const radarPane = map.getPane('radar');
    if (radarPane) radarPane.style.zIndex = '450';
    const marker = L.circleMarker([place.latitude, place.longitude], markerStyle(dark)).addTo(map);
    marker.bindTooltip(place.name, { permanent: false });
    mapRef.current = map;
    markerRef.current = marker;
    const observer = new MutationObserver(() => {
      marker.setStyle(markerStyle(document.documentElement.dataset.theme === 'dark'));
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const onResize = () => map.invalidateSize();
    window.addEventListener('resize', onResize);
    requestAnimationFrame(() => map.invalidateSize());

    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(RADAR_INDEX, { cache: 'no-store' });
        if (!response.ok) throw new Error('radar');
        const selected = selectRadarFrames(await response.json());
        if (cancelled) return;
        if (!selected) {
          setRadarNote('Rain radar did not load.');
          setFrames([]);
          return;
        }
        setHost(selected.host);
        setFrames(selected.frames);
        setIndex(initialFrameIndex(selected.frames));
        setRadarNote(null);
        const first = selected.frames[initialFrameIndex(selected.frames)] ?? selected.frames[0];
        if (!first) return;
        const layer = L.tileLayer(radarTileUrl(selected.host, first.path), {
          pane: 'radar',
          opacity: 0.72,
          maxNativeZoom: 7,
          maxZoom: 12,
          updateWhenIdle: true,
          attribution: '&copy; <a href="https://www.rainviewer.com/">RainViewer</a>',
        });
        layer.addTo(map);
        radarRef.current = layer;
      } catch {
        if (!cancelled) setRadarNote('Rain radar needs signal.');
      }
    })();

    return () => {
      cancelled = true;
      observer.disconnect();
      window.removeEventListener('resize', onResize);
      radarRef.current = null;
      markerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, [online, place]);

  useEffect(() => {
    const frame = frames[index];
    const layer = radarRef.current;
    if (!frame || !host || !layer) return;
    layer.setUrl(radarTileUrl(host, frame.path));
  }, [frames, host, index]);

  useEffect(() => {
    if (!playing || frames.length < 2) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % frames.length);
    }, 800);
    return () => window.clearInterval(timer);
  }, [playing, frames.length]);

  const frame = frames[index];
  const timeLabel = frame ? `${formatRadarTime(frame.time)} · ${frame.kind === 'nowcast' ? 'Nowcast' : 'Past'}` : 'Rain radar';

  return (
    <section className="card" aria-labelledby="radar-heading">
      <div className="weather-head">
        <h2 id="radar-heading">Rain radar</h2>
      </div>
      {place ? <p className="weather-place">{place.name}</p> : null}
      {!online ? (
        <p className="map-placeholder">Map needs signal.</p>
      ) : !place ? (
        <p className="map-placeholder">Waiting for a location…</p>
      ) : (
        <div ref={mapNode} className="radar-map" role="img" aria-label={`Rain radar centred on ${place.name}`} />
      )}
      {online && place ? (
        <>
          <p className="radar-time">{timeLabel}</p>
          {radarNote ? <p className="hint">{radarNote}</p> : null}
          <div className="radar-controls">
            <button
              type="button"
              className="btn"
              onClick={() => setIndex((current) => (current - 1 + frames.length) % frames.length)}
              disabled={frames.length < 2}
            >
              Previous
            </button>
            <button type="button" className="btn primary" onClick={() => setPlaying((value) => !value)} disabled={frames.length < 2}>
              {playing ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setIndex((current) => (current + 1) % frames.length)}
              disabled={frames.length < 2}
            >
              Next
            </button>
          </div>
        </>
      ) : null}
      <p className="fine">Map © OpenStreetMap contributors. Radar © RainViewer.</p>
    </section>
  );
}
