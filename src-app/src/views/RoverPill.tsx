import { useMemo, useState } from 'react';
import { locatedStructures } from '../lib/corrections.ts';
import { gpsPillText } from '../lib/gpssource.ts';
import { depthToInvert, fixLabel, formatBearing, nearestWork, trimbleCsv } from '../lib/rover.ts';
import { downloadText } from '../lib/download.ts';
import { applySurvey } from '../lib/survey.ts';
import { useRover } from '../rover-context.tsx';
import { requestTrimbleImport } from '../lib/import-store.ts';
import { ModalFrame } from '../components/ui.tsx';

export function RoverPill({ compact = false }: { compact?: boolean }) {
  const { fix, poleHeight, openWizard } = useRover();
  const [open, setOpen] = useState(false);
  const rows = useMemo(() => locatedStructures(applySurvey({ structures: {}, pipes: {} }).structures), []);
  const near = useMemo(() => {
    if (fix.localE == null || fix.localN == null) return null;
    return nearestWork(fix.localE, fix.localN, rows);
  }, [fix.localE, fix.localN, rows]);
  const depth = fix.localE != null && fix.localN != null && fix.rl != null ? depthToInvert(fix.localE, fix.localN, fix.rl, rows) : null;

  function exportShot() {
    if (fix.localE == null || fix.localN == null) return;
    const csv = trimbleCsv([{ point: 'ROVER', n: fix.localN, e: fix.localE, rl: fix.rl, code: fixLabel(fix.kind) }]);
    downloadText('rover-mga2020.csv', csv, 'text/csv');
  }

  const accuracy = fix.accuracy == null ? '—' : `±${fix.accuracy < 1 ? fix.accuracy.toFixed(2) : fix.accuracy.toFixed(1)} m`;

  return (
    <div className={`rover-wrap${open ? ' open' : ''}`}>
      <button type="button" className={`rover-pill ${fix.kind}${compact ? ' compact' : ''}`} onClick={() => setOpen((value) => !value)} aria-expanded={open}>
        <i className="rover-dot" />
        <span>{compact ? (fix.kind === 'fixed' ? 'RTK' : fix.kind === 'float' ? 'Float' : 'GPS') : fix.kind === 'off' ? 'GPS off' : gpsPillText(fix.accuracy)}</span>
      </button>
      {open ? (
        <ModalFrame className="sheet fill-sheet" label="GPS" onClose={() => setOpen(false)}>
        <div className="modal-head row spread">
          <h2>GPS</h2>
          <button type="button" className="btn" onClick={() => setOpen(false)}>Close</button>
        </div>
        <div className="modal-body stack">
          <p className="kicker">{fixLabel(fix.kind)}</p>
          <dl className="stat-grid">
            <div>
              <dt>Accuracy</dt>
              <dd>{accuracy}</dd>
            </div>
            <div>
              <dt>Easting</dt>
              <dd>{fix.localE == null ? '—' : fix.localE.toFixed(3)}</dd>
            </div>
            <div>
              <dt>Northing</dt>
              <dd>{fix.localN == null ? '—' : fix.localN.toFixed(3)}</dd>
            </div>
            <div>
              <dt>Site RL</dt>
              <dd>{fix.rl == null ? '—' : `${fix.rl.toFixed(3)} m`}</dd>
            </div>
          </dl>
          <details>
            <summary>Info</summary>
            <p>Site grid from the Trimble calibration. RL is the ellipsoid height, the {poleHeight.toFixed(2)} m pole off, then the inclined plane.</p>
            {depth ? <p>{depth.depth.toFixed(2)} m to invert at pit {depth.id}.</p> : null}
            {near ? (
              <p>
                {near.distance.toFixed(2)} m at {formatBearing(near.bearing)} to {near.kind === 'pit' ? `pit ${near.id}` : `string ${near.id}`}.
              </p>
            ) : (
              <p>Waiting for a position.</p>
            )}
          </details>
          <div className="row wizard-actions">
            <button type="button" className="btn primary" onClick={openWizard}>Rover</button>
            <button type="button" className="btn" onClick={exportShot} disabled={fix.localE == null}>Export</button>
            <button type="button" className="btn" onClick={requestTrimbleImport}>Import</button>
          </div>
        </div>
        </ModalFrame>
      ) : null}
    </div>
  );
}
