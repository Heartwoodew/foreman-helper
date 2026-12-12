import { useState } from 'react';

const SITE_VISUALS = [
  {
    id: 'hero',
    title: 'Aerial',
    href: './visuals/teviot-hero.webp',
    caption: 'Oblique aerial of the Greenbank pad. This is the preview render. Replace the file with the full GPU pass and the gallery picks it up.',
  },
  {
    id: 'xray',
    title: 'Pipes',
    href: './visuals/teviot-xray.webp',
    caption: 'Terrain faded so the stormwater pipes, pits and labels read through.',
  },
  {
    id: 'teviot',
    title: 'Teviot Road',
    href: './visuals/teviot-road.webp',
    caption: 'Low view looking north along Teviot Road.',
  },
] as const;

export function SiteVisuals({ open, onClose, onOpenLive }: { open: boolean; onClose: () => void; onOpenLive?: () => void }) {
  const [active, setActive] = useState<(typeof SITE_VISUALS)[number] | null>(null);
  const [zoom, setZoom] = useState(1);
  if (!open) return null;
  return (
    <div className="modal-back" role="presentation" onClick={onClose}>
      <div className="modal visuals" role="dialog" aria-label="3D site visuals" onClick={(event) => event.stopPropagation()}>
        <div className="row spread">
          <div>
            <p className="kicker">Blender</p>
            <h2>3D site visuals</h2>
          </div>
          <button type="button" className="btn small" onClick={onClose}>
            Close
          </button>
        </div>
        <p className="fine">Preview renders of 142 Teviot Road. The live model is the 3D map, with the same pads, pits and pipes.</p>
        {onOpenLive ? (
          <button type="button" className="btn primary" onClick={onOpenLive}>
            Open live 3D map
          </button>
        ) : null}
        <div className="visual-grid">
          {SITE_VISUALS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="visual-card"
              onClick={() => {
                setActive(item);
                setZoom(1);
              }}
            >
              <img src={item.href} alt={item.title} />
              <strong>{item.title}</strong>
              <span>{item.caption}</span>
            </button>
          ))}
        </div>
        {active ? (
          <div className="inspect">
            <div className="row spread">
              <strong>{active.title}</strong>
              <div className="row">
                <button type="button" className="btn small" onClick={() => setZoom((value) => Math.max(1, value - 0.5))}>
                  −
                </button>
                <span className="fine">{zoom.toFixed(1)}×</span>
                <button type="button" className="btn small" onClick={() => setZoom((value) => Math.min(4, value + 0.5))}>
                  +
                </button>
                <button type="button" className="btn small" onClick={() => setActive(null)}>
                  Back
                </button>
              </div>
            </div>
            <div className="inspect-stage">
              <img src={active.href} alt={active.title} style={{ transform: `scale(${zoom})` }} />
            </div>
            <p className="fine">{active.caption}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
