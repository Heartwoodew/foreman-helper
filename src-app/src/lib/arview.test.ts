import { describe, expect, it } from 'vitest';
import { localToWgs, wgsToLocal } from './mga.ts';
import { surveyBook } from './survey.ts';
import {
  aimHeadingOffset,
  averageGps,
  badgeText,
  buildArNetwork,
  cameraAxes,
  collectOverlay,
  designDepth,
  emptyCalibration,
  horizontalDistance,
  makeStand,
  nudgeFromDrag,
  pairHeadingOffset,
  parseCalibration,
  parseMarkCoordinates,
  pipeColour,
  placeUser,
  poseFromOrientation,
  projectEnu,
  referenceAge,
  rotateClockwise,
  runCallout,
  serialiseCalibration,
  smoothHeading,
  threeCameraBasis,
  viewHeading,
  type ArCalibration,
  type KnownPoint,
} from './arview.ts';

const pit: KnownPoint = { id: '1/1J', label: 'Pit 1/1J', detail: '', e: 100, n: 200, kind: 'pit' };

describe('AR projection', () => {
  it('puts a point due north on the crosshair when the phone faces north', () => {
    const screen = projectEnu({ e: 0, n: 10, u: 1.5 }, { heading: 0, pitch: 0, roll: 0 }, 1.5, 400, 800, 65);
    expect(screen).not.toBeNull();
    expect(screen?.x).toBeCloseTo(200, 4);
    expect(screen?.y).toBeCloseTo(400, 4);
  });

  it('puts an eastern point on the right of a north-facing phone', () => {
    const screen = projectEnu({ e: 4, n: 20, u: 1.5 }, { heading: 0, pitch: 0, roll: 0 }, 1.5, 400, 800, 65);
    expect(screen).not.toBeNull();
    expect(screen!.x).toBeGreaterThan(200);
    expect(screen!.y).toBeCloseTo(400, 3);
  });

  it('centres that eastern point once the heading turns east', () => {
    const screen = projectEnu({ e: 20, n: 0, u: 1.5 }, { heading: 90, pitch: 0, roll: 0 }, 1.5, 400, 800, 65);
    expect(screen?.x).toBeCloseTo(200, 3);
    expect(screen?.y).toBeCloseTo(400, 3);
  });

  it('drops the horizon when the phone looks up', () => {
    const level = projectEnu({ e: 0, n: 10, u: 1.5 }, { heading: 0, pitch: 0, roll: 0 }, 1.5, 400, 800, 65);
    const raised = projectEnu({ e: 0, n: 10, u: 1.5 }, { heading: 0, pitch: 20, roll: 0 }, 1.5, 400, 800, 65);
    expect(raised!.y).toBeGreaterThan(level!.y);
  });

  it('hides a point behind the phone', () => {
    expect(projectEnu({ e: 0, n: -5, u: 1.5 }, { heading: 0, pitch: 0, roll: 0 }, 1.5, 400, 800, 65)).toBeNull();
  });

  it('matches a level north-facing camera to three.js identity', () => {
    const basis = threeCameraBasis({ heading: 0, pitch: 0, roll: 0 });
    expect(basis.right.x).toBeCloseTo(1, 6);
    expect(basis.right.y).toBeCloseTo(0, 6);
    expect(basis.right.z).toBeCloseTo(0, 6);
    expect(basis.up.x).toBeCloseTo(0, 6);
    expect(basis.up.y).toBeCloseTo(1, 6);
    expect(basis.up.z).toBeCloseTo(0, 6);
    expect(basis.back.x).toBeCloseTo(0, 6);
    expect(basis.back.y).toBeCloseTo(0, 6);
    expect(basis.back.z).toBeCloseTo(1, 6);
    const axes = cameraAxes({ heading: 0, pitch: 0, roll: 0 });
    expect(axes.forward.y).toBeCloseTo(1, 6);
    expect(axes.forward.z).toBeCloseTo(0, 6);
  });
});

describe('AR calibration', () => {
  it('snaps a stand-on point by storing design minus GPS', () => {
    const stand = makeStand(pit, 103, 198, 4, 8, 1_000);
    expect(stand.offsetE).toBeCloseTo(-3, 6);
    expect(stand.offsetN).toBeCloseTo(2, 6);
    const cal = { ...emptyCalibration(), stand };
    expect(placeUser(110, 210, cal)).toEqual({ e: 107, n: 212 });
    expect(placeUser(103, 198, cal)).toEqual({ e: 100, n: 200 });
  });

  it('aims the crosshair by the difference between the design bearing and the compass', () => {
    const offset = aimHeadingOffset(0, 0, 0, 20, 10);
    expect(offset).toBeCloseTo(-10, 6);
    const cal: ArCalibration = {
      ...emptyCalibration(),
      aim: { pointId: '2/1J', label: 'Pit 2/1J', headingOffset: offset ?? 0, at: 1 },
    };
    expect(viewHeading(10, cal)).toBeCloseTo(0, 6);
    const screen = projectEnu({ e: 0, n: 20, u: 1.5 }, { heading: viewHeading(10, cal), pitch: 0, roll: 0 }, 1.5, 400, 800, 65);
    expect(screen?.x).toBeCloseTo(200, 3);
  });

  it('uses a second stand to rotate the GPS frame onto the design', () => {
    const anchor = { e: 0, n: 0 };
    const designB = { e: 0, n: 20 };
    const gpsA = { e: 5, n: 1 };
    const stand = makeStand({ ...pit, e: anchor.e, n: anchor.n }, gpsA.e, gpsA.n, 1, 10, 1);
    const gpsVector = rotateClockwise(designB.e, designB.n, 10);
    const gpsB = { e: gpsA.e + gpsVector.e, n: gpsA.n + gpsVector.n };
    const pair = pairHeadingOffset(anchor.e, anchor.n, gpsB.e, gpsB.n, stand, designB.e, designB.n);
    expect(pair).not.toBeNull();
    expect(pair!.headingOffset).toBeCloseTo(-10, 4);
    const cal: ArCalibration = {
      ...emptyCalibration(),
      stand,
      pair: {
        pointId: 'B',
        label: 'Pit B',
        headingOffset: pair!.headingOffset,
        at: 2,
        samples: 10,
        designMetres: pair!.designMetres,
        gpsMetres: pair!.gpsMetres,
      },
    };
    const atA = placeUser(gpsA.e, gpsA.n, cal);
    const atB = placeUser(gpsB.e, gpsB.n, cal);
    expect(atA.e).toBeCloseTo(0, 3);
    expect(atA.n).toBeCloseTo(0, 3);
    expect(atB.e).toBeCloseTo(0, 3);
    expect(atB.n).toBeCloseTo(20, 3);
    expect(viewHeading(10, cal)).toBeCloseTo(0, 4);
  });

  it('keeps the finger nudge as a fine tune on top of the stand', () => {
    const stand = makeStand(pit, 100, 200, 3, 5, 1);
    const cal = { ...emptyCalibration(), stand, nudgeE: 1.5, nudgeN: -0.5 };
    expect(placeUser(100, 200, cal)).toEqual({ e: 101.5, n: 199.5 });
  });

  it('moves the drawing with the finger, in the facing direction', () => {
    const right = nudgeFromDrag(10, 0, 0, 65, 400, 20);
    expect(right.e).toBeLessThan(0);
    expect(right.n).toBeCloseTo(0, 6);
    const up = nudgeFromDrag(0, -10, 0, 65, 400, 20);
    expect(up.n).toBeLessThan(0);
    expect(up.e).toBeCloseTo(0, 6);
  });

  it('smooths heading across north without spinning the long way', () => {
    expect(smoothHeading(359, 1, 0.5)).toBeCloseTo(0, 4);
  });

  it('reads iOS compass heading and Android absolute alpha', () => {
    const ios = poseFromOrientation({
      alpha: 20,
      beta: 70,
      gamma: 0,
      absolute: false,
      webkitCompassHeading: 42,
      webkitCompassAccuracy: 10,
    });
    expect(ios.heading).toBe(42);
    expect(ios.compass).toBe(true);
    expect(ios.pitch).toBeCloseTo(20, 6);
    const android = poseFromOrientation({ alpha: 90, beta: 90, gamma: 0, absolute: true });
    expect(android.heading).toBe(270);
    expect(android.pitch).toBeCloseTo(0, 6);
    const blind = poseFromOrientation({ alpha: 10, beta: 90, gamma: 0, absolute: false });
    expect(blind.heading).toBeNull();
    expect(blind.compass).toBe(false);
  });

  it('weights a tight GPS sample over a loose one', () => {
    const mean = averageGps([
      { latitude: -27.73, longitude: 152.98, accuracy: 20, at: 1 },
      { latitude: -27.74, longitude: 152.99, accuracy: 2, at: 2 },
    ]);
    expect(mean).not.toBeNull();
    expect(mean!.latitude).toBeCloseTo(-27.74, 3);
    expect(mean!.longitude).toBeCloseTo(152.99, 3);
    expect(mean!.accuracy).toBe(2);
  });

  it('names the active reference and its age', () => {
    const cal = { ...emptyCalibration(), stand: makeStand(pit, 0, 0, 4, 6, 1_000) };
    expect(badgeText(cal, 1_000)).toBe('Calibrated on Pit 1/1J · just now');
    expect(referenceAge(1_000, 121_000)).toBe('2 min ago');
  });

  it('round-trips a calibration and drops a broken save', () => {
    const cal: ArCalibration = {
      ...emptyCalibration(),
      stand: makeStand(pit, 1, 2, 3.5, 9, 50),
      fovH: 70,
      marks: [{ id: 'peg-1', name: 'Peg A', e: 10, n: 12 }],
      headingNudge: 4,
    };
    const store = new Map<string, string>();
    const memory = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };
    memory.setItem('ffh-ar-cal:job', serialiseCalibration(cal));
    const loaded = parseCalibration(memory.getItem('ffh-ar-cal:job'));
    expect(loaded.stand?.offsetE).toBeCloseTo(cal.stand!.offsetE, 6);
    expect(loaded.marks[0]?.name).toBe('Peg A');
    expect(loaded.fovH).toBe(70);
    expect(parseCalibration('not json').stand).toBeNull();
    expect(memory.getItem('missing')).toBeNull();
  });

  it('accepts a local grid or an MGA zone 56 pair for a mark', () => {
    expect(parseMarkCoordinates('8706.186', '32247.782')).toEqual({ e: 8706.186, n: 32247.782 });
    const mga = parseMarkCoordinates('498706.186', '6932247.782');
    expect(Math.hypot((mga?.e ?? 0) - 8706.186, (mga?.n ?? 0) - 32247.782)).toBeGreaterThan(0.5);
    expect(Math.hypot((mga?.e ?? 0) - 8706.186, (mga?.n ?? 0) - 32247.782)).toBeLessThan(1.5);
    expect(parseMarkCoordinates('peg', '1')).toBeNull();
  });
});

describe('design network for the camera', () => {
  it('builds labelled stormwater runs from the Teviot book and colours a sewer green', () => {
    const book = surveyBook();
    const network = buildArNetwork(book.structures, book.pipes, book.lines, []);
    const run = network.runs.find((item) => item.id === '1J-1');
    expect(run).toBeTruthy();
    expect(run?.css).toBe(pipeColour('stormwater').css);
    expect(run?.label).toContain('300');
    expect(run?.label).toContain('PP SN8');
    expect(run?.label).toContain('IL 69.980');
    expect(run?.label).toContain('m deep');
    expect(run?.label).not.toMatch(/\$|price/i);
    const pitRow = book.structures.find((row) => row.id === '1/1J');
    expect(designDepth(pitRow!)).toBeCloseTo(70.939 - 69.98, 3);
    expect(pipeColour('sewer').css).toBe('#1fad5a');
    const bare = runCallout({ diameter: null, material: '' }, null, null);
    expect(bare).toBe('');
  });

  it('drops pits past 150 m and keeps a near pit pin', () => {
    const book = surveyBook();
    const network = buildArNetwork(book.structures, book.pipes, book.lines, []);
    const home = network.pits.find((item) => item.id === '1/1J');
    expect(home).toBeTruthy();
    const far = { e: home!.e + 400, n: home!.n };
    expect(horizontalDistance(home!, far)).toBeGreaterThan(150);
    const items = collectOverlay(
      network,
      { e: home!.e, n: home!.n - 8 },
      (e, n) => {
        if (horizontalDistance({ e, n }, far) < 1) return null;
        return { x: 200 + (e - home!.e) * 4, y: 500 - (n - (home!.n - 8)) * 4, depth: 10 };
      },
      400,
      800,
      '1/1J',
    );
    const pin = items.find((item) => item.kind === 'pin' && item.text.startsWith('Pit 1/1J'));
    expect(pin?.kind).toBe('pin');
    if (pin?.kind === 'pin') expect(pin.tone).toBe('near');
    const wgs = localToWgs(home!.e, home!.n - 8);
    const back = wgsToLocal(wgs.latitude, wgs.longitude);
    expect(back.e).toBeCloseTo(home!.e, 2);
    expect(back.n).toBeCloseTo(home!.n - 8, 2);
  });
});
