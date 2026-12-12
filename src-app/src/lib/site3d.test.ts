import { describe, expect, it } from 'vitest';
import manifestJson from '../../public/models/site_3d_manifest.json' with { type: 'json' };
import {
  CAMERA_PRESET_ORDER,
  easeInOutQuint,
  FLY_MS,
  isTap,
  markerOnSite,
  mgaToThree,
  originFromManifest,
  padAtPoint,
  padShortName,
  parseManifest,
  presetForNode,
  presetShortLabel,
  presetUp,
  siteAssetUrls,
  threeToMga,
} from './site3d.ts';

const manifest = parseManifest(manifestJson);

describe('Teviot 3D site register', () => {
  it('serves the model and the register on relative paths', () => {
    expect(siteAssetUrls('./')).toEqual({
      manifest: './models/site_3d_manifest.json',
      model: './models/teviot_site_3d.glb',
    });
  });

  it('round-trips MGA2020 through the manifest origin with no error', () => {
    const origin = originFromManifest(manifest);
    expect(origin.zBase).toBe(60);
    const samples = [
      { E: 498655.79, N: 6932255.974, RL: 69.74 },
      { E: 498542.714, N: 6932356.367, RL: 68.2 },
      { E: origin.mgaE, N: origin.mgaN, RL: origin.zBase },
      { E: 498600.91, N: 6932365.55, RL: 69.74 },
    ];
    for (const sample of samples) {
      const scene = mgaToThree(sample.E, sample.N, sample.RL, origin);
      const back = threeToMga(scene, origin);
      expect(Math.abs(back.E - sample.E)).toBeLessThan(1e-6);
      expect(Math.abs(back.N - sample.N)).toBeLessThan(1e-6);
      expect(Math.abs(back.RL - sample.RL)).toBeLessThan(1e-6);
    }
    const pit = mgaToThree(498655.79, 6932255.974, 60, origin);
    expect(pit.y).toBe(0);
    expect(markerOnSite(pit)).toBe(true);
    expect(markerOnSite({ x: 9000, y: 10, z: 0 })).toBe(false);
  });

  it('lists the seven camera presets and the top-down up vector', () => {
    expect(Object.keys(manifest.camera_presets)).toEqual([...CAMERA_PRESET_ORDER]);
    expect(presetUp('Top-Down')).toEqual({ x: 0, y: 0, z: -1 });
    expect(presetUp('Overview')).toEqual({ x: 0, y: 1, z: 0 });
    expect(presetShortLabel('Supermarket (Coles)')).toBe('Supermarket');
    expect(presetShortLabel('Stormwater Network')).toBe('Stormwater');
    expect(presetForNode(manifest, 'Pad_FastFood')?.key).toBe('Fast Food');
    expect(padShortName('T05-T15 Tenancies')).toBe('T05–T15');
    const supermarket = manifest.pads.find((pad) => pad.node === 'Pad_Supermarket');
    const centre = supermarket?.centre.threejs_at_ffl;
    expect(centre && padAtPoint(manifest, centre[0], centre[2])?.node).toBe('Pad_Supermarket');
    expect(padAtPoint(manifest, 400, 400)).toBeNull();
    expect(FLY_MS).toBeGreaterThanOrEqual(900);
    expect(FLY_MS).toBeLessThanOrEqual(1200);
  });

  it('eases in and out and tells a tap from a drag', () => {
    expect(easeInOutQuint(0)).toBe(0);
    expect(easeInOutQuint(1)).toBe(1);
    expect(easeInOutQuint(0.5)).toBeCloseTo(0.5, 5);
    expect(easeInOutQuint(0.2)).toBeLessThan(0.2);
    expect(easeInOutQuint(0.8)).toBeGreaterThan(0.8);
    expect(isTap(2, 3, 180)).toBe(true);
    expect(isTap(12, 0, 100)).toBe(false);
    expect(isTap(1, 1, 800)).toBe(false);
  });
});
