import { describe, expect, it } from 'vitest';
import { planMetres } from './planframe.ts';
import { pitOnRender, RENDER_BASE, renderBaseSvg, sheetToImagePixel, sheetToScenePixel } from './renderbase.ts';

describe('rendered site base', () => {
  it('puts the sheet corners on the image corners', () => {
    const nw = sheetToImagePixel(...RENDER_BASE.corners.NW);
    const ne = sheetToImagePixel(...RENDER_BASE.corners.NE);
    const sw = sheetToImagePixel(...RENDER_BASE.corners.SW);
    const se = sheetToImagePixel(...RENDER_BASE.corners.SE);
    expect(nw.x).toBeCloseTo(0, 4);
    expect(nw.y).toBeCloseTo(0, 4);
    expect(ne.x).toBeCloseTo(RENDER_BASE.widthPx, 3);
    expect(ne.y).toBeCloseTo(0, 3);
    expect(sw.x).toBeCloseTo(0, 3);
    expect(sw.y).toBeCloseTo(RENDER_BASE.heightPx, 3);
    expect(se.x).toBeCloseTo(RENDER_BASE.widthPx, 3);
    expect(se.y).toBeCloseTo(RENDER_BASE.heightPx, 3);
  });

  it('matches the true-north scene bounds used to render the image', () => {
    for (const corner of Object.values(RENDER_BASE.corners)) {
      const fromSheet = sheetToImagePixel(corner[0], corner[1]);
      const fromScene = sheetToScenePixel(corner[0], corner[1]);
      expect(fromSheet.x).toBeCloseTo(fromScene.x, 0);
      expect(fromSheet.y).toBeCloseTo(fromScene.y, 0);
    }
  });

  it('keeps several known pits inside the render, on the same pixel either way', () => {
    for (const id of ['14/1A', '8/1A', '2/1A', '5/1F', '1/EX17', '1/1C']) {
      const pixel = pitOnRender(id);
      const plan = planMetres(id);
      expect(pixel, id).not.toBeNull();
      expect(plan, id).not.toBeNull();
      expect(pixel!.x).toBeGreaterThan(0);
      expect(pixel!.x).toBeLessThan(RENDER_BASE.widthPx);
      expect(pixel!.y).toBeGreaterThan(0);
      expect(pixel!.y).toBeLessThan(RENDER_BASE.heightPx);
      const scene = sheetToScenePixel(plan!.e, plan!.n);
      expect(pixel!.x).toBeCloseTo(scene.x, 0);
      expect(pixel!.y).toBeCloseTo(scene.y, 0);
    }
  });

  it('places the SVG image north-up on the shared frame', () => {
    const placed = renderBaseSvg();
    expect(placed.width).toBeCloseTo(320, 2);
    expect(placed.height).toBeCloseTo(270, 2);
    expect(placed.angle).toBeCloseTo(0, 2);
    expect(placed.x).toBeCloseTo(RENDER_BASE.corners.NW[0], 2);
    expect(placed.y).toBeCloseTo(-RENDER_BASE.corners.NW[1], 2);
  });
});
