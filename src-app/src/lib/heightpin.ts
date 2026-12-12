import { wgsToLocal, wgsToMga } from './mga.ts';
import { reducedHeight } from './rover.ts';
import type { HeightPin } from './state.ts';

export function heightPinFromFix(input: {
  id: string;
  at: string;
  latitude: number;
  longitude: number;
  altitude: number | null;
  accuracy: number | null;
  verticalAccuracy: number | null;
  poleHeight: number;
  note: string;
}): HeightPin {
  const mga = wgsToMga(input.latitude, input.longitude);
  const local = wgsToLocal(input.latitude, input.longitude);
  return {
    id: input.id,
    at: input.at,
    latitude: input.latitude,
    longitude: input.longitude,
    easting: mga.e,
    northing: mga.n,
    localE: local.e,
    localN: local.n,
    rl: reducedHeight(input.altitude, input.poleHeight),
    poleHeight: input.poleHeight,
    accuracy: input.accuracy,
    verticalAccuracy: input.verticalAccuracy,
    note: input.note.trim(),
  };
}
