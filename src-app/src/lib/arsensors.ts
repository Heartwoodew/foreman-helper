import { poseFromOrientation, smoothHeading, type GpsSample } from './arview.ts';

export type LiveGps = {
  latitude: number;
  longitude: number;
  accuracy: number | null;
};

export type LivePose = {
  heading: number | null;
  pitch: number;
  roll: number;
  compass: boolean;
};

type CompassEvent = DeviceOrientationEvent & {
  webkitCompassHeading?: number;
  webkitCompassAccuracy?: number;
};

/** iOS only shows the compass prompt from a tap. Other phones resolve immediately. */
export function requestCompassPermission(): Promise<boolean> {
  const ctor = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
  if (typeof ctor.requestPermission !== 'function') return Promise.resolve(true);
  return ctor.requestPermission().then((result) => result === 'granted').catch(() => false);
}

/** Rear camera. Rejects when this device has no camera the page can use. */
export function openEnvironmentCamera(): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return Promise.reject(new Error('no-camera'));
  }
  return navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
}

export function watchGps(onFix: (fix: LiveGps) => void, onError: () => void): () => void {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    onError();
    return () => undefined;
  }
  const id = navigator.geolocation.watchPosition(
    (position) => {
      onFix({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: Number.isFinite(position.coords.accuracy) ? position.coords.accuracy : null,
      });
    },
    () => onError(),
    { enableHighAccuracy: true, maximumAge: 1000, timeout: 15_000 },
  );
  return () => navigator.geolocation.clearWatch(id);
}

/** Absolute compass on Android, webkitCompassHeading on iOS. Heading is smoothed. */
export function watchOrientation(onPose: (pose: LivePose) => void): () => void {
  let heading: number | null = null;
  let sawAbsolute = false;
  let last = 0;
  const handle = (event: CompassEvent, absolute: boolean) => {
    const now = performance.now();
    const dt = last === 0 ? 0.05 : Math.min(0.25, (now - last) / 1000);
    last = now;
    const gain = 1 - Math.exp(-dt / 0.28);
    const pose = poseFromOrientation({
      alpha: event.alpha,
      beta: event.beta,
      gamma: event.gamma,
      absolute: absolute || event.absolute === true,
      webkitCompassHeading: event.webkitCompassHeading,
      webkitCompassAccuracy: event.webkitCompassAccuracy,
      screenAngle: window.screen?.orientation?.angle ?? 0,
    });
    if (pose.heading != null) heading = smoothHeading(heading, pose.heading, gain);
    onPose({ heading, pitch: pose.pitch, roll: pose.roll, compass: pose.compass && heading != null });
  };
  const onAbsolute = (event: Event) => {
    sawAbsolute = true;
    handle(event as CompassEvent, true);
  };
  const onRelative = (event: Event) => {
    if (sawAbsolute) return;
    handle(event as CompassEvent, false);
  };
  window.addEventListener('deviceorientationabsolute', onAbsolute);
  window.addEventListener('deviceorientation', onRelative);
  return () => {
    window.removeEventListener('deviceorientationabsolute', onAbsolute);
    window.removeEventListener('deviceorientation', onRelative);
  };
}

export function rememberSample(samples: GpsSample[], fix: LiveGps): void {
  samples.push({ ...fix, at: Date.now() });
  if (samples.length > 80) samples.splice(0, samples.length - 80);
}
