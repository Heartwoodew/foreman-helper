import { useMemo, useState } from 'react';
import { locatedStructures } from '../lib/corrections.ts';
import { gpsPillText } from '../lib/gpssource.ts';
import { fixLabel, formatBearing, nearestWork, trimbleCsv } from '../lib/rover.ts';
import { downloadText } from '../lib/download.ts';
import { applySurvey } from '../lib/survey.ts';
import { useRover } from '../rover-context.tsx';
import { requestTrimbleImport } from '../lib/import-store.ts';

export function RoverPill({ compact = false }: { compact?: boolean }) {
  const { fix, poleHeight, openWizard } = useRover();
  const [open, setOpen] = useState(false);
  const near = useMemo(() => {
    if (fix.localE == null || fix.localN == null) return null;
    const rows = locatedStructures(applySurvey({ structures: {}, pipes: {} }).structures);
    return nearestWork(fix.localE, fix.localN, rows);
  }, [fix.localE, fix.localN]);

  function exportShot() {
    if (fix.mgaE == null || fix.mgaN == null) return;
    const csv = trimbleCsv([{ point: 'ROVER', n: fix.mgaN, e: fix.mgaE, rl: fix.rl, code: fixLabel(fix.kind) }]);
    downloadText('rover-mga2020.csv', csv, 'text/csv');
  }

  const accuracy = fix.accuracy == null ? '—' : `±${fix.accuracy < 1 ? fix.accuracy.toFixed(2) : fix.accuracy.toFixed(1)} m`;

  return (
    <div className={`rover-wrap${open ? ' open' : ''}`}>
      <button type="button" className={`rover-pill ${fix.kind}${compact ? ' compact' : ''}`} onClick={() => setOpen((value) => !value)} aria-expanded={open}>
        <i className="rover-dot" />
        <span>{fix.kind === 'off' ? 'GPS off' : gpsPillText(fix.accuracy)}</span>
      </button>
      {open ? (
        <div className="rover-panel" role="dialog" aria-label="Rover status">
          <p className="kicker">SPS985</p>
          <h2>{fixLabel(fix.kind)}</h2>
          <dl className="stat-grid">
            <div>
              <dt>Accuracy</dt>
              <dd>{accuracy}</dd>
            </div>
            <div>
              <dt>Easting</dt>
              <dd>{fix.mgaE == null ? '—' : fix.mgaE.toFixed(3)}</dd>
            </div>
            <div>
              <dt>Northing</dt>
              <dd>{fix.mgaN == null ? '—' : fix.mgaN.toFixed(3)}</dd>
            </div>
            <div>
              <dt>RL</dt>
              <dd>{fix.rl == null ? '—' : `${fix.rl.toFixed(3)} m`}</dd>
            </div>
          </dl>
          <p className="fine">MGA2020 zone 56. Height is GNSS ellipsoid minus the {poleHeight.toFixed(2)} m pole. It is not an AHD level.</p>
          {near ? (
            <p className="fine">
              {near.distance.toFixed(2)} m at {formatBearing(near.bearing)} to {near.kind === 'pit' ? `pit ${near.id}` : `string ${near.id}`}.
            </p>
          ) : (
            <p className="fine">Waiting for a position before the nearest pit or string can be measured.</p>
          )}
          <div className="row">
            <button type="button" className="btn small primary" onClick={openWizard}>
              Setup wizard
            </button>
            <button type="button" className="btn small" onClick={exportShot} disabled={fix.mgaE == null}>
              Export CSV
            </button>
            <button type="button" className="btn small" onClick={requestTrimbleImport}>
              Import folder
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
