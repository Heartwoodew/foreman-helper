import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { startDeviceWatch, subscribePosition, type PositionSample } from './lib/gpssource.ts';
import { classifyFix, readPoleHeight, shotFromWgs, writePoleHeight, type FixKind } from './lib/rover.ts';
import { useCalibration, type SiteJob } from './lib/sitecal.ts';
import { jobForProject, jobFromLog, writeStoredJob } from './lib/tasklog.ts';
import { useCurrentProject } from './use-project.ts';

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
  siteJob: SiteJob;
  importTaskLog: (text: string) => string | null;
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
  const { project } = useCurrentProject();
  const [poleHeight, setPole] = useState(readPoleHeight);
  const [position, setPosition] = useState<PositionSample | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [siteJob, setSiteJob] = useState<SiteJob>(() => jobForProject(project.id));
  useCalibration(siteJob.calibration);

  useEffect(() => {
    const job = jobForProject(project.id);
    setSiteJob(job);
    useCalibration(job.calibration);
  }, [project.id]);

  useEffect(() => {
    const stopWatch = startDeviceWatch();
    const stopListen = subscribePosition(setPosition);
    return () => {
      stopWatch();
      stopListen();
    };
  }, []);

  const fix = useMemo<RoverFix>(() => {
    if (!position) return EMPTY;
    const shot = shotFromWgs(position.latitude, position.longitude, position.altitude, poleHeight, siteJob.calibration);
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
  }, [position, poleHeight, siteJob]);

  function importTaskLog(text: string): string | null {
    const job = jobFromLog(text, project.id);
    if (!job) return 'That task log has no site calibration.';
    writeStoredJob(job);
    useCalibration(job.calibration);
    setSiteJob(job);
    if (job.base.antennaHeight > 0) setPoleHeight(job.base.antennaHeight);
    return null;
  }

  function setPoleHeight(metres: number) {
    const next = Number.isFinite(metres) && metres >= 0 ? metres : 2;
    setPole(next);
    writePoleHeight(next);
  }

  return (
    <Ctx.Provider value={{ fix, poleHeight, setPoleHeight, wizardOpen, openWizard: () => setWizardOpen(true), closeWizard: () => setWizardOpen(false), siteJob, importTaskLog }}>
      {children}
    </Ctx.Provider>
  );
}

export function useRover(): Api {
  const value = useContext(Ctx);
  if (!value) throw new Error('Rover status is only available inside the field shell.');
  return value;
}
