import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { publishPosition, startDeviceWatch, subscribePosition, type PositionSample } from './lib/gpssource.ts';
import { applyNmeaSentence, EMPTY_NMEA, sampleFromNmea } from './lib/nmea.ts';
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
  const [position, setPosition] = useState<PositionSample | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);

  useEffect(() => {
    const stopWatch = startDeviceWatch();
    const stopListen = subscribePosition(setPosition);
    let nmea = EMPTY_NMEA;
    const onNmea = (event: Event) => {
      const line = (event as CustomEvent<string>).detail;
      if (typeof line !== 'string' || !line.trim()) return;
      const parsed = applyNmeaSentence(nmea, line);
      nmea = parsed.state;
      const sample = parsed.fix ? sampleFromNmea(parsed.fix) : null;
      if (sample) publishPosition(sample);
    };
    window.addEventListener('ffh-nmea', onNmea);
    return () => {
      stopWatch();
      stopListen();
      window.removeEventListener('ffh-nmea', onNmea);
    };
  }, []);

  const fix = useMemo<RoverFix>(() => {
    if (!position) return EMPTY;
    const shot = shotFromWgs(position.latitude, position.longitude, position.altitude, poleHeight);
    const accuracy = position.accuracy != null && Number.isFinite(position.accuracy) ? position.accuracy : null;
    return {
      kind: classifyFix(accuracy),
      accuracy,
      verticalAccuracy: null,
      latitude: position.latitude,
      longitude: position.longitude,
      mgaE: shot.mgaE,
      mgaN: shot.mgaN,
      localE: shot.localE,
      localN: shot.localN,
      rl: shot.rl,
      at: position.at,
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
