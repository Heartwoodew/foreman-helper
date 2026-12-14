import type { ReactNode } from 'react';
import { ModalFrame } from '../components/ui.tsx';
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
  return (
    <>
      <div className="map-hud">
        <div className="hud-pill">
          {mode && onMode ? <MapViewSwitch mode={mode} onMode={onMode} /> : null}
          {onSearch ? (
            <button type="button" className="hud-icon" aria-label="Search layers" onClick={onSearch}>
              <SearchGlyph />
            </button>
          ) : null}
        </div>
        <button type="button" className="hud-options" aria-expanded={optionsOpen} onClick={onOptions}>
          <LayersGlyph />
          <span>Options</span>
          <span className="hud-badge">{layerCount}</span>
        </button>
      </div>
      <div className="map-fab">
        {openAr ? (
          <button type="button" className="hud-chip" onClick={openAr}>
            AR view
          </button>
        ) : null}
        {views ? <ViewsControl views={views} /> : null}
        <button type="button" className="hud-chip" aria-label={locateName} onClick={onLocate}>
          <LocateGlyph />
          <span>{locateLabel}</span>
        </button>
        <div className="fab-zoom" role="group" aria-label="Zoom">
          <button type="button" aria-label="Zoom in" onClick={onZoomIn}>
            +
          </button>
          <button type="button" aria-label="Reset view" onClick={onReset}>
            Fit
          </button>
          <button type="button" aria-label="Zoom out" onClick={onZoomOut}>
            −
          </button>
        </div>
        <button type="button" className="hud-chip hud-pin" onClick={onRecord ?? recordPin}>
          + Pin
        </button>
      </div>
      {attribution ? <p className="map-attrib">{attribution}</p> : null}
    </>
  );
}

export function MapOptionsSheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  if (!open) return null;
  return (
    <ModalFrame className="map-sheet" labelledBy="map-options-title" onClose={onClose}>
      <div className="modal-head row spread">
        <h2 id="map-options-title">Map options</h2>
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

function SearchGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="6.25" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M15.2 15.2 L20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function LayersGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" d="M12 3.5 L21 8 L12 12.5 L3 8 Z" />
      <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" d="M3 12 L12 16.5 L21 12" />
      <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" d="M3 16 L12 20.5 L21 16" />
    </svg>
  );
}

function LocateGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="2" />
      <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="M12 2.5 V6 M12 18 V21.5 M2.5 12 H6 M18 12 H21.5" />
    </svg>
  );
}
