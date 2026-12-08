import { describe, expect, it } from 'vitest';
import { groundVertexToScene, pipeModelScale, pipeRadiusMetres, planToScene } from './scene.ts';
import { surveyBook } from './survey.ts';

describe('plan and 3D orientation', () => {
  it('puts east to +x and north to −z, matching the 2D map', () => {
    const origin = planToScene(100, 200, 100, 200);
    expect(origin.x).toBeCloseTo(0);
    expect(origin.z).toBeCloseTo(0);
    const east = planToScene(110, 200, 100, 200);
    const north = planToScene(100, 210, 100, 200);
    expect(east.x).toBeGreaterThan(origin.x);
    expect(east.z).toBe(origin.z);
    expect(north.z).toBeLessThan(origin.z);
    expect(north.x).toBe(origin.x);
  });

  it('keeps a southern pit in front of a northern one, and a western pit left of an eastern one', () => {
    const rows = surveyBook().structures.filter((row) => row.e != null && row.n != null);
    const south = rows.find((row) => row.id === '1/1A');
    const north = rows.find((row) => row.id === '14/1A');
    expect(south?.e).toBeTruthy();
    expect(north?.n).toBeGreaterThan(south?.n ?? 0);
    const originE = ((south?.e ?? 0) + (north?.e ?? 0)) / 2;
    const originN = ((south?.n ?? 0) + (north?.n ?? 0)) / 2;
    const southScene = planToScene(south!.e as number, south!.n as number, originE, originN);
    const northScene = planToScene(north!.e as number, north!.n as number, originE, originN);
    expect(northScene.z).toBeLessThan(southScene.z);
    const west = rows.reduce((best, row) => ((row.e as number) < (best.e as number) ? row : best));
    const east = rows.reduce((best, row) => ((row.e as number) > (best.e as number) ? row : best));
    const westScene = planToScene(west.e as number, west.n as number, originE, originN);
    const eastScene = planToScene(east.e as number, east.n as number, originE, originN);
    expect(westScene.x).toBeLessThan(eastScene.x);
  });

  it('uses the sheet diameter, so a 375 mm pipe is 187.5 mm in radius', () => {
    expect(pipeRadiusMetres(375)).toBeCloseTo(0.1875);
    expect(pipeRadiusMetres(null)).toBeCloseTo(0.15);
  });

  it('scales a Blender pipe by diameter along X and Z and by length along Y', () => {
    expect(pipeModelScale(375, 12)).toEqual({ x: 0.375, y: 12, z: 0.375 });
  });

  it('yaws the true-north ground so north stays up in the sheet frame', () => {
    const north = groundVertexToScene(0, -10);
    expect(north.z).toBeLessThan(-9.9);
    expect(Math.abs(north.x)).toBeLessThan(0.5);
    const east = groundVertexToScene(10, 0);
    expect(east.x).toBeGreaterThan(9.9);
  });
});
