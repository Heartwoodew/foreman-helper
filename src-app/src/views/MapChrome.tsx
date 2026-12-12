import type { BackdropId } from '../lib/mapprefs.ts';
import { RoverPill } from './RoverPill.tsx';

export const MAP_ATTRIBUTION =
  'Imagery © Esri — Sources: Esri, Maxar, Earthstar Geographics, and the GIS User Community. Elevation: QLD Spatial / Logan LiDAR © State of Queensland (CC-BY 4.0).';

const BACKDROPS: { id: BackdropId; label: string }[] = [
  { id: 'satellite', label: 'Imagery' },
  { id: 'topdown', label: 'Top-down' },
  { id: 'cutfill', label: 'Cut/fill' },
  { id: 'none', label: 'Grid' },
];

export function MapViewSwitch({ mode, onMode }: { mode: '2d' | '3d'; onMode: (mode: '2d' | '3d') => void }) {
  return (
    <div className="hud-switch mode-switch" role="group" aria-label="Map view">
      <button type="button" className={mode === '2d' ? 'on' : ''} aria-pressed={mode === '2d'} onClick={() => onMode('2d')}>
        2D
      </button>
      <button type="button" className={mode === '3d' ? 'on' : ''} aria-pressed={mode === '3d'} onClick={() => onMode('3d')}>
        3D
      </button>
    </div>
  );
}

export function MapChrome({
  backdrop,
  onBackdrop,
  onImport,
  onVisuals,
  viewMode,
  onViewMode,
}: {
  backdrop: BackdropId;
  onBackdrop: (id: BackdropId) => void;
  onImport: () => void;
  onVisuals: () => void;
  viewMode?: '2d' | '3d';
  onViewMode?: (mode: '2d' | '3d') => void;
}) {
  return (
    <>
      <div className="map-hud">
        <div className="hud-cluster">
          {viewMode && onViewMode ? <MapViewSwitch mode={viewMode} onMode={onViewMode} /> : null}
          <div className="hud-switch backdrop-switch" role="group" aria-label="Map backdrop">
            {BACKDROPS.map((item) => (
              <button key={item.id} type="button" className={backdrop === item.id ? 'on' : ''} aria-pressed={backdrop === item.id} onClick={() => onBackdrop(item.id)}>
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <RoverPill compact />
      </div>
      <div className="map-actions">
        <button type="button" className="btn small" onClick={onImport}>
          Import Trimble folder
        </button>
        <button type="button" className="btn small" onClick={onVisuals}>
          3D gallery
        </button>
      </div>
      <p className="map-attrib">{MAP_ATTRIBUTION}</p>
    </>
  );
}
