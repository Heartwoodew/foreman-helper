import { useMemo } from 'react';
import { useHeading } from '../heading-context.tsx';
import { depthToInvert } from '../lib/rover.ts';
import { formatSiteRl } from '../lib/sitecal.ts';
import { locatedStructures } from '../lib/corrections.ts';
import { surveyBook } from '../lib/survey.ts';
import { useRover } from '../rover-context.tsx';

export function PoseChrome() {
  const pose = useHeading();
  const { fix } = useRover();
  const depth = useMemo(() => {
    if (fix.localE == null || fix.localN == null || fix.rl == null) return null;
    return depthToInvert(fix.localE, fix.localN, fix.rl, locatedStructures(surveyBook().structures));
  }, [fix.localE, fix.localN, fix.rl]);
  return (
    <div className="pose-bar">
      <p className={`heading-badge q-${pose.quality}`} role="status">
        {pose.label}
      </p>
      <p className="heading-badge" role="status">{formatSiteRl(fix.rl)}</p>
      {depth ? <p className="heading-badge">{depth.depth.toFixed(2)} m to invert {depth.id}</p> : null}
      <button type="button" className={`hud-chip${pose.headingUp ? ' on' : ''}`} aria-pressed={pose.headingUp} onClick={() => pose.setHeadingUp(!pose.headingUp)}>
        {pose.headingUp ? 'Heading up' : 'North up'}
      </button>
      <button type="button" className="hud-chip" onClick={pose.openWizard}>
        Calibrate
      </button>
      {pose.stale.reason === 'age' ? (
        <button type="button" className="hud-chip warn" onClick={pose.openWizard}>
          Heading is old
        </button>
      ) : null}
      {pose.stale.reason === 'site' ? (
        <button type="button" className="hud-chip warn" onClick={pose.openWizard}>
          New site
        </button>
      ) : null}
    </div>
  );
}
