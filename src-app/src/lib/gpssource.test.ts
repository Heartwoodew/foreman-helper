import { describe, expect, it } from 'vitest';
import { choosePosition, gpsPillText, trustReceiverPosition, type PositionSample } from './gpssource.ts';
import { accuracyForQuality, applyNmeaSentence, EMPTY_NMEA, nmeaAngle, sampleFromNmea } from './nmea.ts';

function sentence(body: string): string {
  const checksum = body.split('').reduce((sum, char) => sum ^ char.charCodeAt(0), 0);
  return `$${body}*${checksum.toString(16).toUpperCase().padStart(2, '0')}`;
}

function sample(accuracy: number, source: PositionSample['source'], at: number): PositionSample {
  return { latitude: -27.73, longitude: 152.98, accuracy, altitude: 50, at, source };
}

describe('NMEA from an SPS985', () => {
  it('reads a GGA RTK fixed fix as quality 4 and about 2 cm', () => {
    const parsed = applyNmeaSentence(EMPTY_NMEA, sentence('GNGGA,123519.00,2727.0380,S,15259.1600,E,4,12,0.6,48.2,M,0.0,M,1.0,0000'));
    expect(parsed.fix?.quality).toBe(4);
    expect(parsed.fix?.valid).toBe(true);
    expect(parsed.fix?.latitude).toBeCloseTo(-(27 + 27.038 / 60), 6);
    expect(parsed.fix?.longitude).toBeCloseTo(152 + 59.16 / 60, 6);
    expect(parsed.fix?.altitude).toBeCloseTo(48.2, 3);
    expect(parsed.fix?.accuracy).toBe(accuracyForQuality(4));
    expect(sampleFromNmea(parsed.fix!, 10)?.source).toBe('trimble');
  });

  it('reads GGA quality 5 as float', () => {
    const parsed = applyNmeaSentence(EMPTY_NMEA, sentence('GPGGA,123519.00,2727.0000,S,15259.0000,E,5,10,1.2,40.0,M,0.0,M,,'));
    expect(parsed.fix?.quality).toBe(5);
    expect(parsed.fix?.accuracy).toBe(0.3);
    expect(gpsPillText(parsed.fix?.accuracy)).toMatch(/Float/);
  });

  it('lets GST replace the quality default with the reported horizontal error', () => {
    const gga = applyNmeaSentence(EMPTY_NMEA, sentence('GNGGA,123519.00,2727.0000,S,15259.0000,E,4,12,0.6,48.2,M,0.0,M,1.0,0000'));
    const gst = applyNmeaSentence(gga.state, sentence('GNGST,123519.00,0.02,0.01,0.01,0.0,0.008,0.006,0.015'));
    expect(gst.fix?.accuracy).toBeCloseTo(Math.hypot(0.008, 0.006), 4);
    expect(gst.fix?.quality).toBe(4);
    expect(gpsPillText(gst.fix?.accuracy)).toMatch(/RTK/);
  });

  it('rejects a bad checksum and an invalid GGA quality', () => {
    expect(applyNmeaSentence(EMPTY_NMEA, '$GNGGA,123519.00,2727.0000,S,15259.0000,E,4,12,0.6,48.2,M,0.0,M,1.0,0000*00').fix).toBeNull();
    const invalid = applyNmeaSentence(EMPTY_NMEA, sentence('GNGGA,123519.00,2727.0000,S,15259.0000,E,0,00,99.9,,,,,,'));
    expect(invalid.fix?.valid).toBe(false);
    expect(sampleFromNmea({ latitude: 0, longitude: 0, altitude: null, accuracy: null, quality: 0, valid: false })).toBeNull();
  });

  it('reads an RMC valid position and a hemisphere', () => {
    const parsed = applyNmeaSentence(EMPTY_NMEA, sentence('GNRMC,123519.00,A,2727.0000,S,15259.0000,E,0.1,90.0,141226,,,A'));
    expect(parsed.fix?.valid).toBe(true);
    expect(parsed.fix?.latitude).toBeLessThan(0);
    expect(nmeaAngle('15259.0000', 'W', 3)).toBeCloseTo(-(152 + 59 / 60), 6);
  });
});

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
