export type DeviceFix = {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  altitude: number | null;
  heading: number | null;
};

/** The browser asks. A refusal, a timeout, or no GPS just means the stamp has no coordinates. */
export function readDevicePosition(timeoutMs = 8000): Promise<DeviceFix | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
          resolve(null);
          return;
        }
        resolve({
          latitude,
          longitude,
          accuracy: finiteCoord(position.coords.accuracy),
          altitude: finiteCoord(position.coords.altitude),
          heading: finiteCoord(position.coords.heading),
        });
      },
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 60_000 },
    );
  });
}

function finiteCoord(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
