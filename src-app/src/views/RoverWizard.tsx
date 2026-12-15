import { useEffect, useState } from 'react';
import { ModalFrame } from '../components/ui.tsx';
import { DEFAULT_POLE_M, LEFEBURE_PLAY, SPS_PAGE, SPS_PASSWORD, SPS_USER, SPS_WIFI_KEY, SPS_WIFI_SSID, fixLabel } from '../lib/rover.ts';
import { useRover } from '../rover-context.tsx';

const STEPS = ['Connect', 'Pair', 'NTRIP', 'Check'] as const;

export function RoverWizard() {
  const { wizardOpen, closeWizard, fix, poleHeight, setPoleHeight } = useRover();
  const [step, setStep] = useState(0);
  const [copied, setCopied] = useState('');
  const [pole, setPole] = useState(String(poleHeight));
  const confirmed = fix.accuracy != null && fix.accuracy <= 5;

  useEffect(() => {
    if (wizardOpen) {
      setStep(0);
      setPole(String(poleHeight));
    }
  }, [wizardOpen, poleHeight]);

  if (!wizardOpen) return null;

  async function copy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
    } catch {
      setCopied('');
    }
  }

  function savePole() {
    const value = Number(pole);
    setPoleHeight(Number.isFinite(value) ? value : DEFAULT_POLE_M);
  }

  return (
    <ModalFrame className="sheet fill-sheet" label={STEPS[step]} labelledBy="rover-title" onClose={closeWizard}>
        <div className="modal-head row spread">
          <div>
            <p className="kicker">Trimble SPS985</p>
            <h2 id="rover-title">Rover setup</h2>
          </div>
          <button type="button" className="btn small" onClick={closeWizard}>
            Close
          </button>
        </div>
        <div className="modal-body">
        <ol className="stepper">
          {STEPS.map((label, index) => (
            <li key={label} className={index === step ? 'on' : index < step ? 'done' : ''}>
              <span>{index + 1}</span>
              {label}
            </li>
          ))}
        </ol>
        {step === 0 ? (
          <div className="stack">
            <p>Join the rover Wi-Fi. The network name starts with <strong>{SPS_WIFI_SSID}</strong>.</p>
            <CopyRow label="Wi-Fi key" value={SPS_WIFI_KEY} copied={copied} onCopy={copy} />
            <p>Open the receiver page and turn on NMEA sentences GGA, GSA, GST and RMC over Bluetooth.</p>
            <CopyRow label="Receiver page" value={SPS_PAGE} copied={copied} onCopy={copy} />
            <CopyRow label="User" value={SPS_USER} copied={copied} onCopy={copy} />
            <CopyRow label="Password" value={SPS_PASSWORD} copied={copied} onCopy={copy} />
          </div>
        ) : null}
        {step === 1 ? (
          <div className="stack">
            <p>On the Android tablet or phone, open Settings, then Bluetooth, and pair the SPS985.</p>
            <p className="fine">The receiver shows up under the same Trimble GNSS name as the Wi-Fi network. Accept the pairing prompt on the screen.</p>
          </div>
        ) : null}
        {step === 2 ? (
          <div className="stack">
            <p>Install Lefebure NTRIP Client. Point it at your caster, then set the output to the paired SPS985 Bluetooth port.</p>
            <a className="btn primary" href={LEFEBURE_PLAY} target="_blank" rel="noreferrer">
              Lefebure on Google Play
            </a>
            <p>In Android Developer options, choose Lefebure as the mock location app so this page can read the corrected position.</p>
          </div>
        ) : null}
        {step === 3 ? (
          <div className="stack">
            <label className="field">
              <span>Pole height (m)</span>
              <input value={pole} inputMode="decimal" onChange={(event) => setPole(event.target.value)} onBlur={savePole} />
            </label>
            <p className="fine">Default {DEFAULT_POLE_M.toFixed(2)} m. The RL on the map is the GNSS ellipsoidal height with this pole taken off.</p>
            <div className={`live-fix${confirmed ? ' ok' : ''}`}>
              <strong>{fix.kind === 'off' ? 'Waiting for a position' : fixLabel(fix.kind)}</strong>
              <span>{fix.mgaE == null ? 'No coordinates yet' : `E ${fix.mgaE.toFixed(3)}   N ${fix.mgaN?.toFixed(3)}`}</span>
              <span>{fix.accuracy == null ? 'Accuracy —' : `Accuracy ±${fix.accuracy.toFixed(2)} m`}</span>
              {confirmed ? <em>High-accuracy GPS is streaming</em> : <em>The badge turns green when accuracy is 5 m or better.</em>}
            </div>
          </div>
        ) : null}
        <div className="row spread wizard-actions">
          <button type="button" className="btn" onClick={() => setStep((value) => Math.max(0, value - 1))} disabled={step === 0}>
            Back
          </button>
          {step < STEPS.length - 1 ? (
            <button type="button" className="btn primary" onClick={() => setStep((value) => value + 1)}>
              Next
            </button>
          ) : (
            <button type="button" className="btn primary" onClick={closeWizard}>
              Done
            </button>
          )}
        </div>
        </div>
    </ModalFrame>
  );
}

function CopyRow({
  label,
  value,
  copied,
  onCopy,
}: {
  label: string;
  value: string;
  copied: string;
  onCopy: (label: string, value: string) => void;
}) {
  return (
    <div className="copy-row">
      <div>
        <span className="fine">{label}</span>
        <strong>{value}</strong>
      </div>
      <button type="button" className="btn small" onClick={() => onCopy(label, value)}>
        {copied === label ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}
