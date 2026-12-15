import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ModalFrame } from '../components/ui.tsx';
import { useHeading } from '../heading-context.tsx';
import { useArLaunch } from './ar-launch.tsx';

export const MAP_ATTRIBUTION =
  'Imagery © Esri — Sources: Esri, Maxar, Earthstar Geographics, and the GIS User Community. Elevation: QLD Spatial / Logan LiDAR © State of Queensland (CC-BY 4.0).';

export type MapMode = '2d' | '3d' | 'ground';

export function MapViewSwitch({ mode, onMode }: { mode: MapMode; onMode: (mode: MapMode) => void }) {
  return (
    <div className="hud-switch mode-switch" role="group" aria-label="Map view">
      <button type="button" className={mode === '2d' ? 'on' : ''} aria-pressed={mode === '2d'} onClick={() => onMode('2d')}>
        2D
      </button>
      <button type="button" className={mode === '3d' ? 'on' : ''} aria-pressed={mode === '3d'} onClick={() => onMode('3d')}>
        3D
      </button>
      <button type="button" className={mode === 'ground' ? 'on' : ''} aria-pressed={mode === 'ground'} onClick={() => onMode('ground')}>
        3D map
      </button>
    </div>
  );
}

export type MapViewPreset = {
  key: string;
  label: string;
  active: boolean;
  onSelect: () => void;
};

export type MapViews = {
  open: boolean;
  onToggle: () => void;
  presets: MapViewPreset[];
  tourOn?: boolean;
  tourDisabled?: boolean;
  onTour?: () => void;
};

export function MapHud({
  mode,
  onMode,
  onSearch,
  layerCount,
  optionsOpen,
  onOptions,
  onLocate,
  locateLabel = 'Locate',
  onZoomIn,
  onZoomOut,
  onReset,
  onRecord,
  views,
  attribution,
}: {
  mode?: MapMode;
  onMode?: (mode: MapMode) => void;
  onSearch?: () => void;
  layerCount: number;
  optionsOpen: boolean;
  onOptions: () => void;
  onLocate: () => void;
  locateLabel?: string;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
  onRecord?: () => void;
  views?: MapViews;
  attribution?: string;
}) {
  const locateName = locateLabel === 'Rover' ? 'Fly to Rover' : locateLabel === 'Pin' ? 'Fly to pin' : 'Locate';
  const openAr = useArLaunch();
  const pose = useHeading();
  const [tools, setTools] = useState(false);
  const [modes, setModes] = useState(false);
  const [credit, setCredit] = useState(false);
  const [dockSlot, setDockSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setDockSlot(document.getElementById('map-dock'));
  }, []);
  const modeLabel = mode === 'ground' ? '3D map' : mode === '3d' ? '3D' : '2D';
  const dock = (
    <div className="map-dock">
      {mode && onMode ? (
        <button type="button" onClick={() => setModes(true)}>
          {modeLabel}
          <small>View</small>
        </button>
      ) : null}
      <button type="button" aria-expanded={optionsOpen} onClick={onOptions}>
        Layers
        {layerCount > 0 ? <small>{layerCount}</small> : null}
      </button>
      <button type="button" onClick={() => setTools(true)}>Tools</button>
      <button type="button" className="primary" onClick={onRecord ?? recordPin}>Pin</button>
    </div>
  );
  return (
    <>
      {dockSlot ? createPortal(dock, dockSlot) : dock}
      {modes && mode && onMode ? (
        <ModalFrame className="sheet fill-sheet" label="View" onClose={() => setModes(false)}>
          <div className="modal-head row spread">
            <h2>View</h2>
            <button type="button" className="btn" onClick={() => setModes(false)}>Close</button>
          </div>
          <div className="modal-body view-choices">
            <MapViewSwitch mode={mode} onMode={(next) => { onMode(next); setModes(false); }} />
          </div>
        </ModalFrame>
      ) : null}
      {tools ? (
        <ModalFrame className="sheet fill-sheet" label="Tools" onClose={() => setTools(false)}>
          <div className="modal-head row spread">
            <h2>Tools</h2>
            <button type="button" className="btn" onClick={() => setTools(false)}>Close</button>
          </div>
          <div className="modal-body tool-grid">
            {onSearch ? <button type="button" className="btn" onClick={() => { setTools(false); onSearch(); }}>Search</button> : null}
            <button type="button" className={pose.headingUp ? 'btn primary' : 'btn'} onClick={() => pose.setHeadingUp(!pose.headingUp)}>
              {pose.headingUp ? 'Heading' : 'North'}
            </button>
            <button type="button" className="btn" onClick={() => { setTools(false); pose.openWizard(); }}>Calibrate</button>
            {openAr ? <button type="button" className="btn" onClick={() => { setTools(false); openAr(); }}>AR</button> : null}
            <button type="button" className="btn" aria-label={locateName} onClick={onLocate}>Rover</button>
            {views ? <ViewsControl views={views} /> : null}
            <button type="button" className="btn" aria-label="Zoom in" onClick={onZoomIn}>Zoom in</button>
            <button type="button" className="btn" aria-label="Zoom out" onClick={onZoomOut}>Zoom out</button>
            <button type="button" className="btn" aria-label="Reset view" onClick={onReset}>Fit</button>
            <button type="button" className="btn" onClick={() => window.dispatchEvent(new Event('ffh-details'))}>Details</button>
            {attribution ? <button type="button" className="btn" onClick={() => setCredit(true)}>Credit</button> : null}
          </div>
        </ModalFrame>
      ) : null}
      {credit && attribution ? (
        <ModalFrame className="sheet fill-sheet" label="Credit" onClose={() => setCredit(false)}>
          <div className="modal-head row spread">
            <h2>Credit</h2>
            <button type="button" className="btn" onClick={() => setCredit(false)}>Close</button>
          </div>
          <div className="modal-body"><p>{attribution}</p></div>
        </ModalFrame>
      ) : null}
    </>
  );
}

export function MapOptionsSheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  if (!open) return null;
  return (
    <ModalFrame className="map-sheet fill-sheet" label="Layers" labelledBy="map-options-title" onClose={onClose}>
      <div className="modal-head row spread">
        <h2 id="map-options-title">Layers</h2>
        <button type="button" className="btn small" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="modal-body stack">{children}</div>
    </ModalFrame>
  );
}

function recordPin() {
  window.location.hash = '#/logs/diary/today';
}

function ViewsControl({ views }: { views: MapViews }) {
  return (
    <div className="views-dock">
      {views.open ? (
        <div className="views-menu" role="group" aria-label="Camera presets">
          {views.presets.map((item) => (
            <button key={item.key} type="button" className={item.active ? 'on' : ''} aria-pressed={item.active} onClick={item.onSelect}>
              {item.label}
            </button>
          ))}
          {views.onTour ? (
            <button type="button" className={views.tourOn ? 'on' : ''} aria-pressed={Boolean(views.tourOn)} disabled={views.tourDisabled} onClick={views.onTour}>
              {views.tourOn ? 'Pause tour' : 'Orbit tour'}
            </button>
          ) : null}
        </div>
      ) : null}
      <button type="button" className={`hud-chip ${views.open ? 'on' : ''}`} aria-expanded={views.open} onClick={views.onToggle}>
        Views
      </button>
    </div>
  );
}

