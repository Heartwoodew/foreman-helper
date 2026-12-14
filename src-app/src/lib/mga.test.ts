import { describe, expect, it } from 'vitest';
import { LOT_9006_LOCAL_RING, LOT_9006_WGS84 } from './cadastre.ts';
import { horizontalMetres, localToWgs, mgaToWgs, wgsToLocal, wgsToMga } from './mga.ts';

describe('MGA2020 zone 56', () => {
  it('round-trips a site coordinate to a few millimetres', () => {
    const wgs = localToWgs(8642.352593231662, 32336.87635620036);
    const back = wgsToLocal(wgs.latitude, wgs.longitude);
    expect(back.e).toBeCloseTo(8642.352593231662, 3);
    expect(back.n).toBeCloseTo(32336.87635620036, 3);
    const mga = wgsToMga(wgs.latitude, wgs.longitude);
    const again = mgaToWgs(mga.e, mga.n);
    expect(horizontalMetres(wgs.latitude, wgs.longitude, again.latitude, again.longitude)).toBeLessThan(0.01);
  });

  it('puts the published lot corner on the DCDB longitude and latitude', () => {
    const [e, n] = LOT_9006_LOCAL_RING[0];
    const [lon, lat] = LOT_9006_WGS84[0];
    const wgs = localToWgs(e, n);
    expect(horizontalMetres(wgs.latitude, wgs.longitude, lat, lon)).toBeLessThan(0.05);
  });

  it('keeps every lot 9006 corner within 0.2 m of the DCDB ring', () => {
    for (let index = 0; index < LOT_9006_LOCAL_RING.length; index += 1) {
      const [e, n] = LOT_9006_LOCAL_RING[index];
      const wgs = localToWgs(e, n);
      const [lon, lat] = LOT_9006_WGS84[index];
      expect(horizontalMetres(wgs.latitude, wgs.longitude, lat, lon)).toBeLessThan(0.2);
    }
  });
});
