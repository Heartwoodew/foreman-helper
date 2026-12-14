import { describe, expect, it } from 'vitest';
import { choosePosition, gpsPillText, trustReceiverPosition, type PositionSample } from './gpssource.ts';

function sample(accuracy: number, source: PositionSample['source'], at: number): PositionSample {
  return { latitude: -27.73, longitude: 152.98, accuracy, altitude: 50, at, source };
}

describe('which position is used', () => {
  it('keeps a fresh RTK fix when a coarse phone sample arrives', () => {
    const rtk = sample(0.02, 'trimble', 1_000);
    const phone = sample(6, 'device', 1_400);
    expect(choosePosition(rtk, phone, 1_400)?.accuracy).toBe(0.02);
  });

  it('accepts a newer RTK fix and falls back once the receiver has gone quiet', () => {
    const first = sample(0.02, 'trimble', 1_000);
    const second = sample(0.018, 'trimble', 1_200);
    expect(choosePosition(first, second, 1_200)?.accuracy).toBe(0.018);
    const phone = sample(5, 'device', 5_000);
    expect(choosePosition(first, phone, 5_000)?.source).toBe('device');
  });

  it('names the pill from the accuracy', () => {
    expect(gpsPillText(0.02)).toBe('GPS ±0.02 m RTK');
    expect(gpsPillText(0.3)).toBe('GPS ±0.30 m Float');
    expect(gpsPillText(4.2)).toBe('GPS ±4.2 m');
    expect(trustReceiverPosition(0.02)).toBe(true);
    expect(trustReceiverPosition(0.06)).toBe(false);
  });
});
