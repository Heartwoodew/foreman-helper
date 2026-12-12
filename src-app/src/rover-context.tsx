import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { classifyFix, readPoleHeight, shotFromWgs, writePoleHeight, type FixKind } from './lib/rover.ts';

export type RoverFix = {
  kind: FixKind;
  accuracy: number | null;
  verticalAccuracy: number | null;
  latitude: number | null;
  longitude: number | null;
  mgaE: number | null;
  mgaN: number | null;
  localE: number | null;
  localN: number | null;
  rl: number | null;
  at: number | null;
};

type Api = {
  fix: RoverFix;
  poleHeight: number;
  setPoleHeight: (metres: number) => void;
  wizardOpen: boolean;
  openWizard: () => void;
  closeWizard: () => void;
};

const EMPTY: RoverFix = {
  kind: 'off',
  accuracy: null,
  verticalAccuracy: null,
  latitude: null,
  longitude: null,
  mgaE: null,
  mgaN: null,
  localE: null,
  localN: null,
  rl: null,
  at: null,
};

const Ctx = createContext<Api | null>(null);

export function RoverProvider({ children }: { children: ReactNode }) {
  const [poleHeight, setPole] = useState(readPoleHeight);
  const [position, setPosition] = useState<GeolocationPosition | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);

  useEffect(() => {
    if (!navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      (next) => setPosition(next),
      () => setPosition(null),
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, []);

  const fix = useMemo<RoverFix>(() => {
    if (!position) return EMPTY;
    const { latitude, longitude, altitude, accuracy, altitudeAccuracy } = position.coords;
    const shot = shotFromWgs(latitude, longitude, altitude, poleHeight);
    return {
      kind: classifyFix(Number.isFinite(accuracy) ? accuracy : null),
      accuracy: Number.isFinite(accuracy) ? accuracy : null,
      verticalAccuracy: altitudeAccuracy != null && Number.isFinite(altitudeAccuracy) ? altitudeAccuracy : null,
      latitude,
      longitude,
      mgaE: shot.mgaE,
      mgaN: shot.mgaN,
      localE: shot.localE,
      localN: shot.localN,
      rl: shot.rl,
      at: position.timestamp,
    };
  }, [position, poleHeight]);

  function setPoleHeight(metres: number) {
    const next = Number.isFinite(metres) && metres >= 0 ? metres : 2;
    setPole(next);
    writePoleHeight(next);
  }

  return (
    <Ctx.Provider value={{ fix, poleHeight, setPoleHeight, wizardOpen, openWizard: () => setWizardOpen(true), closeWizard: () => setWizardOpen(false) }}>
      {children}
    </Ctx.Provider>
  );
}

export function useRover(): Api {
  const value = useContext(Ctx);
  if (!value) throw new Error('Rover status is only available inside the field shell.');
  return value;
}
