import { useEffect, useState } from 'react';
import { isDesktopApp } from '../lib/desktop.ts';
import { applyTrimbleLink, loadTrimbleLink, saveTrimbleLink, type TrimbleLink } from '../lib/trimble-link.ts';

/** PC only. The phone uses Trimble Mobile Manager's mock location, so it has no extra screen. */
export function TrimbleLinkCard() {
  const [desktop, setDesktop] = useState(false);
  const [link, setLink] = useState<TrimbleLink>(loadTrimbleLink);

  useEffect(() => {
    const onDesktop = isDesktopApp();
    setDesktop(onDesktop);
    if (!onDesktop) return;
    const saved = loadTrimbleLink();
    setLink(saved);
    if (saved.enabled) applyTrimbleLink(saved);
  }, []);

  if (!desktop) return null;

  function commit(next: TrimbleLink) {
    setLink(next);
    saveTrimbleLink(next);
    applyTrimbleLink(next);
  }

  return (
    <form
      className="card stack"
      onSubmit={(event) => {
        event.preventDefault();
        commit(link);
      }}
    >
      <label className="check">
        <input
          type="checkbox"
          checked={link.enabled}
          onChange={(event) => commit({ ...link, enabled: event.target.checked })}
        />
        <span>Use Trimble receiver</span>
      </label>
      <p className="fine">SPS985 position for the map and the camera. If the receiver is not there, the PC uses its own location.</p>
      {link.enabled ? (
        <>
          <div className="seg" role="group" aria-label="Receiver connection">
            <button type="button" aria-checked={link.mode === 'tcp'} onClick={() => commit({ ...link, mode: 'tcp' })}>
              Wi-Fi
            </button>
            <button type="button" aria-checked={link.mode === 'serial'} onClick={() => commit({ ...link, mode: 'serial' })}>
              COM port
            </button>
          </div>
          {link.mode === 'tcp' ? (
            <div className="row">
              <label className="field">
                Host
                <input value={link.host} onChange={(event) => setLink({ ...link, host: event.target.value })} />
              </label>
              <label className="field">
                Port
                <input
                  inputMode="numeric"
                  value={String(link.port)}
                  onChange={(event) => setLink({ ...link, port: Number(event.target.value) || link.port })}
                />
              </label>
            </div>
          ) : (
            <div className="row">
              <label className="field">
                COM port
                <input value={link.com} onChange={(event) => setLink({ ...link, com: event.target.value })} placeholder="COM3" />
              </label>
              <label className="field">
                Baud
                <input
                  inputMode="numeric"
                  value={String(link.baud)}
                  onChange={(event) => setLink({ ...link, baud: Number(event.target.value) || link.baud })}
                />
              </label>
            </div>
          )}
          <button type="submit" className="btn">Save receiver</button>
        </>
      ) : null}
    </form>
  );
}
