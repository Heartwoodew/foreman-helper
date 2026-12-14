import { useHeading } from '../heading-context.tsx';

export function PoseChrome() {
  const pose = useHeading();
  return (
    <div className="pose-bar">
      <p className={`heading-badge q-${pose.quality}`} role="status">
        {pose.label}
      </p>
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
