import { useState } from 'react';
import { downloadText } from '../lib/download.ts';
import { heightPinFromFix } from '../lib/heightpin.ts';
import { trimbleCsv } from '../lib/rover.ts';
import type { HeightPin, LogRecord } from '../lib/state.ts';
import { useRover } from '../rover-context.tsx';

export function HeightCapture({
  record,
  onChange,
}: {
  record: LogRecord;
  onChange: (next: LogRecord) => void;
}) {
  const { fix, poleHeight, openWizard } = useRover();
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const pins = record.heights ?? [];

  function capture() {
    if (fix.latitude == null || fix.longitude == null) {
      setMessage('No live position yet. Open the rover setup and run the check.');
      return;
    }
    const pin = heightPinFromFix({
      id: `ht-${Date.now().toString(36)}`,
      at: new Date().toISOString(),
      latitude: fix.latitude,
      longitude: fix.longitude,
      altitude: fix.rl == null ? null : fix.rl + poleHeight,
      accuracy: fix.accuracy,
      verticalAccuracy: fix.verticalAccuracy,
      poleHeight,
      note,
    });
    onChange({ ...record, heights: [pin, ...pins] });
    setNote('');
    setMessage(`Saved ${pin.rl == null ? 'a position' : `RL ${pin.rl.toFixed(3)} m`} on this diary.`);
  }

  function exportPins() {
    const csv = trimbleCsv(
      pins.map((pin, index) => ({
        point: pin.note || `HP${index + 1}`,
        n: pin.northing,
        e: pin.easting,
        rl: pin.rl,
        code: 'RL',
      })),
    );
    downloadText(`diary-${record.date}-mga2020.csv`, csv, 'text/csv');
  }

  return (
    <section className="card stack height-card">
      <div className="row spread">
        <div>
          <p className="kicker">Daily log</p>
          <h2>Record height and location</h2>
        </div>
        <button type="button" className="btn primary" onClick={capture}>
          Record height & location
        </button>
      </div>
      <p className="fine">
        One tap stores WGS84, MGA2020 zone 56 easting and northing, the GNSS height with the {poleHeight.toFixed(2)} m pole removed, the accuracy, and the time.
      </p>
      <label className="field">
        <span>Label or note, optional</span>
        <input value={note} placeholder="Pad RL, pit 5/1F, kerb" onChange={(event) => setNote(event.target.value)} />
      </label>
      {message ? <p className="callout">{message}</p> : null}
      {fix.kind === 'off' ? (
        <button type="button" className="btn small" onClick={openWizard}>
          Rover is off — open setup
        </button>
      ) : (
        <p className="fine">
          Live {fix.mgaE?.toFixed(3)} E, {fix.mgaN?.toFixed(3)} N
          {fix.rl == null ? '' : `, RL ${fix.rl.toFixed(3)}`}
          {fix.accuracy == null ? '' : `, ±${fix.accuracy.toFixed(2)} m`}.
        </p>
      )}
      {pins.length > 0 ? (
        <div className="stack">
          <div className="row spread">
            <h3>{pins.length === 1 ? '1 pin on this day' : `${pins.length} pins on this day`}</h3>
            <button type="button" className="btn small" onClick={exportPins}>
              Trimble CSV
            </button>
          </div>
          {pins.map((pin) => (
            <HeightRow key={pin.id} pin={pin} />
          ))}
        </div>
      ) : null}
    </section>
  );
}

function HeightRow({ pin }: { pin: HeightPin }) {
  const when = new Date(pin.at);
  const time = Number.isNaN(when.getTime()) ? pin.at : when.toLocaleString('en-AU', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' });
  return (
    <p className="fine">
      <strong>{pin.note || 'Height pin'}</strong> · RL {pin.rl == null ? '—' : `${pin.rl.toFixed(3)} m`} · E {pin.easting.toFixed(3)} · N {pin.northing.toFixed(3)} ·{' '}
      {pin.accuracy == null ? 'accuracy —' : `±${pin.accuracy.toFixed(2)} m`} · {time}
    </p>
  );
}
