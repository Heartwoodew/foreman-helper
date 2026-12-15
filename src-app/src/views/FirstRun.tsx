import { useEffect, useState } from 'react';
import { useHeading } from '../heading-context.tsx';
import { requestTrimbleImport } from '../lib/import-store.ts';
import { useAppState } from '../state-context.tsx';
import { useCurrentProject } from '../use-project.ts';
import { useRover } from '../rover-context.tsx';

const KEY = 'ffh-setup-v1';
const STEPS = ['1 Job', '2 Rover', '3 Calibrate', '4 Map'] as const;

export function openSetup() {
  window.dispatchEvent(new Event('ffh-setup'));
}

export function FirstRun() {
  const { state } = useAppState();
  const { project, select } = useCurrentProject();
  const pose = useHeading();
  const { openWizard } = useRover();
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(KEY) !== 'done';
    } catch {
      return false;
    }
  });
  const [step, setStep] = useState(0);

  useEffect(() => {
    const show = () => {
      setStep(0);
      setOpen(true);
    };
    window.addEventListener('ffh-setup', show);
    return () => window.removeEventListener('ffh-setup', show);
  }, []);

  if (!open) return null;

  function done() {
    try {
      localStorage.setItem(KEY, 'done');
    } catch {
      // The walkthrough can still close for this visit.
    }
    setOpen(false);
    window.location.hash = '#/project';
  }

  function next() {
    if (step >= STEPS.length - 1) done();
    else setStep((value) => value + 1);
  }

  return (
    <div className="setup-screen" role="dialog" aria-label="Setup">
      <header className="topbar">
        <b>Setup</b>
        <button type="button" className="btn small" onClick={done}>Close</button>
      </header>
      <div className="setup-steps">
        {STEPS.map((label, index) => (
          <span key={label} className={index === step ? 'on' : ''}>{label}</span>
        ))}
      </div>
      {step === 0 ? (
        <>
          <p className="setup-line">Pick the job, or make a new one.</p>
          <div className="setup-fill">
            {state.projects.filter((item) => !item.archived).map((item) => (
              <button key={item.id} type="button" className="setup-row" onClick={() => select(item.id)}>
                {item.name}{item.id === project.id ? ' · On' : ''}
              </button>
            ))}
            <a className="setup-row" href="#/projects/new">New job</a>
          </div>
        </>
      ) : null}
      {step === 1 ? (
        <>
          <p className="setup-line">Connect the rover, or skip.</p>
          <div className="setup-fill">
            <button type="button" onClick={openWizard}>Connect</button>
          </div>
        </>
      ) : null}
      {step === 2 ? (
        <>
          <p className="setup-line">{pose.quality === 'none' ? 'No calibration yet.' : 'Calibration is saved.'}</p>
          <div className="setup-fill">
            <button type="button" onClick={pose.openWizard}>Calibrate</button>
            <button type="button" onClick={requestTrimbleImport}>Import</button>
          </div>
        </>
      ) : null}
      {step === 3 ? (
        <>
          <p className="setup-line">Open the map.</p>
          <div className="setup-fill">
            <button type="button" onClick={done}>Open map</button>
          </div>
        </>
      ) : null}
      <footer className="setup-foot">
        <button type="button" onClick={done}>Skip</button>
        <button type="button" className="primary" onClick={next}>{step === 3 ? 'Done' : 'Next'}</button>
      </footer>
    </div>
  );
}
