import { describe, expect, it } from 'vitest';
import { formatRadarTime, initialFrameIndex, radarTileUrl, selectRadarFrames, spanKmAtZoom, zoomForSpanKm } from './radar.ts';

const latest = 1_700_000_000;

function frame(offsetMinutes: number, path = `/v2/radar/${offsetMinutes}`) {
  return { time: latest - offsetMinutes * 60, path };
}

describe('rain radar frames', () => {
  it('keeps the last two hours of past frames and then the nowcast', () => {
    const selected = selectRadarFrames({
      host: 'https://tilecache.rainviewer.com/',
      radar: {
        past: [frame(180), frame(120), frame(60), frame(0)],
        nowcast: [{ time: latest + 600, path: '/v2/radar/nowcast-1' }],
      },
    });
    expect(selected?.host).toBe('https://tilecache.rainviewer.com');
    expect(selected?.frames.map((item) => item.kind)).toEqual(['past', 'past', 'past', 'nowcast']);
    expect(selected?.frames[0]?.time).toBe(latest - 120 * 60);
    expect(initialFrameIndex(selected?.frames ?? [])).toBe(2);
    expect(radarTileUrl(selected?.host ?? '', selected?.frames[0]?.path ?? '')).toBe(
      'https://tilecache.rainviewer.com/v2/radar/120/256/{z}/{x}/{y}/2/1_1.png',
    );
  });

  it('rejects a payload without an https host or any frames', () => {
    expect(selectRadarFrames(null)).toBeNull();
    expect(selectRadarFrames({ host: 'http://tilecache.rainviewer.com', radar: { past: [frame(0)] } })).toBeNull();
    expect(selectRadarFrames({ host: 'https://tilecache.rainviewer.com', radar: { past: [] } })).toBeNull();
  });
});

describe('map span', () => {
  it('chooses a zoom that shows about 100 to 150 km across a phone', () => {
    const zoom = zoomForSpanKm(-27.75, 340, 130);
    const span = spanKmAtZoom(-27.75, 340, zoom);
    expect(span).toBeGreaterThan(100);
    expect(span).toBeLessThan(150);
    expect(zoom).toBeGreaterThan(8);
    expect(zoom).toBeLessThan(9);
  });
});

describe('brisbane radar time', () => {
  it('labels a frame in Brisbane time', () => {
    const label = formatRadarTime(Date.parse('2026-12-02T05:20:00.000Z') / 1000);
    expect(label).toMatch(/Wed/i);
    expect(label).toMatch(/2/);
    expect(label).toMatch(/Dec/i);
    expect(label).toMatch(/3:20/);
  });
});
