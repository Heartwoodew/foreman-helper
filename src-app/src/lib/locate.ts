import { currentPosition, subscribePosition, type PositionSample } from './gpssource.ts';

export type DeviceFix = {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  altitude: number | null;
  heading: number | null;
};

function fromSample(sample: PositionSample | null): DeviceFix | null {
  if (!sample || !Number.isFinite(sample.latitude) || !Number.isFinite(sample.longitude)) return null;
  return {
    latitude: sample.latitude,
    longitude: sample.longitude,
    accuracy: sample.accuracy,
    altitude: sample.altitude,
    heading: null,
  };
}

/**
 * The latest sample from the shared high-accuracy watch, or the Trimble feed.
 * A photo or a plan fit does not take a separate cached coarse fix.
 */
export function readDevicePosition(timeoutMs = 8000): Promise<DeviceFix | null> {
  const live = currentPosition();
  if (live && Date.now() - live.at < 2_000) return Promise.resolve(fromSample(live));
  return new Promise((resolve) => {
    let stop: () => void = () => undefined;
    const timer = setTimeout(() => {
      stop();
      resolve(fromSample(currentPosition()));
    }, timeoutMs);
    stop = subscribePosition((fix) => {
      if (!fix || fix === live) return;
      clearTimeout(timer);
      stop();
      resolve(fromSample(fix));
    });
  });
}
