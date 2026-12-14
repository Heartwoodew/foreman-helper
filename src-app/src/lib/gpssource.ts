import { classifyFix, type FixKind } from './rover.ts';

/** One high-accuracy watch. maximumAge 0 so a cached coarse fix cannot come back as new. */
export const HIGH_ACCURACY_WATCH: PositionOptions = {
  enableHighAccuracy: true,
  maximumAge: 0,
  timeout: 20_000,
};

export const RTK_MAX_M = 0.05;
export const FLOAT_MAX_M = 0.5;

export type PositionSample = {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  altitude: number | null;
  at: number;
  source: 'trimble' | 'device';
};

const listeners = new Set<(fix: PositionSample | null) => void>();
let current: PositionSample | null = null;

export function trustReceiverPosition(accuracy: number | null | undefined): boolean {
  return typeof accuracy === 'number' && Number.isFinite(accuracy) && accuracy >= 0 && accuracy <= RTK_MAX_M;
}

export function gpsPillText(accuracy: number | null | undefined): string {
  if (accuracy == null || !Number.isFinite(accuracy) || accuracy < 0) return 'GPS off';
  if (accuracy <= RTK_MAX_M) return `GPS ±${accuracy.toFixed(2)} m RTK`;
  if (accuracy <= FLOAT_MAX_M) return `GPS ±${accuracy.toFixed(2)} m Float`;
  const shown = accuracy >= 10 ? accuracy.toFixed(0) : accuracy.toFixed(1);
  return `GPS ±${shown} m`;
}

export function fixKindOf(accuracy: number | null): FixKind {
  return classifyFix(accuracy);
}

/**
 * A fresh RTK or float fix is kept when a coarser sample arrives.
 * An old fix gives way, so a missing receiver falls back to the phone quietly.
 */
export function choosePosition(previous: PositionSample | null, next: PositionSample | null, now = Date.now()): PositionSample | null {
  if (!next) {
    if (previous && now - previous.at < 3_000) return previous;
    return null;
  }
  if (!Number.isFinite(next.latitude) || !Number.isFinite(next.longitude)) return previous;
  if (!previous) return next;
  const age = now - previous.at;
  const previousAccuracy = previous.accuracy ?? 99;
  const nextAccuracy = next.accuracy ?? 99;
  const previousIsTight = previousAccuracy <= FLOAT_MAX_M;
  const nextIsCoarser = nextAccuracy > previousAccuracy + 0.05 && nextAccuracy > FLOAT_MAX_M;
  if (previousIsTight && nextIsCoarser && age >= 0 && age < 2_500) return previous;
  return next;
}

export function currentPosition(): PositionSample | null {
  return current;
}

export function publishPosition(sample: PositionSample | null, now = Date.now()): PositionSample | null {
  current = choosePosition(current, sample, now);
  for (const listener of listeners) listener(current);
  return current;
}

export function subscribePosition(listener: (fix: PositionSample | null) => void): () => void {
  listeners.add(listener);
  listener(current);
  return () => {
    listeners.delete(listener);
  };
}

/** Test helper. Production code does not clear the phone's last fix. */
export function resetPositionStore(): void {
  current = null;
  listeners.clear();
}

export function startDeviceWatch(): () => void {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return () => undefined;
  const id = navigator.geolocation.watchPosition(
    (position) => {
      const { latitude, longitude, accuracy, altitude } = position.coords;
      publishPosition({
        latitude,
        longitude,
        accuracy: typeof accuracy === 'number' && Number.isFinite(accuracy) ? accuracy : null,
        altitude: typeof altitude === 'number' && Number.isFinite(altitude) ? altitude : null,
        at: position.timestamp || Date.now(),
        source: 'device',
      });
    },
    () => {
      // A denied phone watch leaves the Trimble fix, if one is still arriving.
    },
    HIGH_ACCURACY_WATCH,
  );
  return () => navigator.geolocation.clearWatch(id);
}
