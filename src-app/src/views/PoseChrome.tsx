import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useHeading } from '../heading-context.tsx';
import { depthToInvert } from '../lib/rover.ts';
import { formatSiteRl } from '../lib/sitecal.ts';
import { locatedStructures } from '../lib/corrections.ts';
import { surveyBook } from '../lib/survey.ts';
import { useRover } from '../rover-context.tsx';

export function PoseChrome() {
  const pose = useHeading();
  const { fix } = useRover();
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const depth = useMemo(() => {
    if (fix.localE == null || fix.localN == null || fix.rl == null) return null;
    return depthToInvert(fix.localE, fix.localN, fix.rl, locatedStructures(surveyBook().structures));
  }, [fix.localE, fix.localN, fix.rl]);
  useEffect(() => {
    setSlot(document.getElementById('map-status'));
  }, []);
  const needsCal = pose.quality === 'none' || pose.stale.reason != null;
  const bar = (
    <div className="pose-bar" role="status">
      <span>
        {needsCal ? 'No calibration yet' : pose.label}
        {depth ? ` · ${depth.depth.toFixed(2)} m to ${depth.id}` : ''}
        {!needsCal && fix.rl != null ? ` · ${formatSiteRl(fix.rl)}` : ''}
      </span>
      <button type="button" onClick={pose.openWizard}>Calibrate</button>
    </div>
  );
  return slot ? createPortal(bar, slot) : bar;
}
