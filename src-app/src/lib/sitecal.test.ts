import { describe, expect, it } from 'vitest';
import log from './fixtures/sps985-task-log-20261215.txt?raw';
import { LOCAL_OFFSET_E, LOCAL_OFFSET_N, wgsToMga } from './mga.ts';
import { TEVIOT_CALIBRATION, TEVIOT_CONTROL, siteRl, siteToWgs, wgsToSite } from './sitecal.ts';
import { parseTaskLog } from './tasklog.ts';

describe('Trimble site calibration', () => {
  it('reproduces the three control points within a centimetre', () => {
    for (const point of TEVIOT_CONTROL) {
      const grid = wgsToSite(point.latitude, point.longitude, TEVIOT_CALIBRATION);
      const rl = siteRl(point.ellipsoid, grid.e, grid.n, TEVIOT_CALIBRATION);
      expect(Math.hypot(grid.e - point.e, grid.n - point.n), point.id).toBeLessThan(0.01);
      expect(Math.abs(rl - point.rl), point.id).toBeLessThan(0.01);
    }
  });

  it('round-trips a site coordinate through lat/lon', () => {
    const back = siteToWgs(8706.8, 32282.6, TEVIOT_CALIBRATION);
    const again = wgsToSite(back.latitude, back.longitude, TEVIOT_CALIBRATION);
    expect(again.e).toBeCloseTo(8706.8, 3);
    expect(again.n).toBeCloseTo(32282.6, 3);
  });

  it('shows the old MGA offset is about a metre off this grid', () => {
    const point = TEVIOT_CONTROL[0];
    if (!point) throw new Error('missing C305');
    const mga = wgsToMga(point.latitude, point.longitude);
    const oldE = mga.e - LOCAL_OFFSET_E;
    const oldN = mga.n - LOCAL_OFFSET_N;
    const site = wgsToSite(point.latitude, point.longitude, TEVIOT_CALIBRATION);
    const miss = Math.hypot(oldE - site.e, oldN - site.n);
    expect(oldE - site.e).toBeGreaterThan(0.6);
    expect(oldN - site.n).toBeGreaterThan(0.6);
    expect(miss).toBeGreaterThan(0.95);
    expect(miss).toBeLessThan(1.1);
  });

  it('reads the same calibration out of the task log', () => {
    const parsed = parseTaskLog(log);
    expect(parsed.base?.name).toBe('COLESEVERLEIGH');
    expect(parsed.base?.radioChannel).toBe('2:467.0750');
    expect(parsed.base?.radioMode).toBe('TRIMTALK v1 at 4800 bps');
    expect(parsed.base?.antennaHeight).toBeCloseTo(2, 3);
    expect(parsed.horizontalResidual).toBeCloseTo(0.007, 3);
    expect(parsed.verticalResidual).toBeCloseTo(0.003, 3);
    expect(parsed.sourceFile).toContain('Coles Everleigh');
    expect(parsed.gnss).toBe('RTK Fixed');
    expect(parsed.calibration?.k0).toBeCloseTo(TEVIOT_CALIBRATION.k0, 12);
    expect(parsed.calibration?.hScale).toBeCloseTo(TEVIOT_CALIBRATION.hScale, 12);
    expect(parsed.calibration?.rotationRad).toBeCloseTo(TEVIOT_CALIBRATION.rotationRad, 12);
    expect(parsed.calibration?.vConst).toBeCloseTo(-41.581, 3);
    expect(parsed.calibration?.falseE).toBeCloseTo(8723.575, 3);
    expect(parsed.calibration?.falseN).toBeCloseTo(32264.03, 3);
    expect(parsed.control.map((point) => point.id)).toEqual(['C305', 'C304', 'C302']);
    const c305 = parsed.control[0];
    expect(c305?.e).toBeCloseTo(8723.575, 3);
    expect(c305?.rl).toBeCloseTo(71.436, 3);
  });
});
