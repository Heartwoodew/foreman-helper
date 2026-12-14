import { useState } from 'react';
import { Segmented } from '../components/ui.tsx';
import { addDaysIso, brisbaneIso, formatLogDate, weekEndIso, weekStartIso } from '../lib/dates.ts';
import { compressForPdf } from '../lib/logfiles.ts';
import {
  buildLogExport,
  canSeeCosting,
  nameExportFiles,
  readExportRole,
  sniffKind,
  type ExportMode,
  type LogExportDoc,
} from '../lib/logexport.ts';
import type { PdfAsset } from '../lib/logpdf.ts';
import type { ShareOutcome, ZipEntry } from '../lib/logpack.ts';
import { getPhoto } from '../lib/storage.ts';
import { useAppState } from '../state-context.tsx';
import { useCurrentProject } from '../use-project.ts';

export function LogExportPanel() {
  const { state, user } = useAppState();
  const { project } = useCurrentProject();
  const today = brisbaneIso();
  const thisWeek = weekStartIso(today);
  const [mode, setMode] = useState<ExportMode>('day');
  const [day, setDay] = useState(today);
  const [weekStart, setWeekStart] = useState(thisWeek);
  const [withZip, setWithZip] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const role = readExportRole({
    settings: state.settings,
    user,
  });
  const includeCosting = canSeeCosting(role);

  async function send() {
    setMessage('');
    setBusy(true);
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    try {
      const doc = buildLogExport({
        mode,
        date: mode === 'day' ? day : weekStart,
        logs: state.logs,
        photoMeta: state.photoMeta,
        project,
        foreman: state.settings.name,
        includeCosting,
      });
      const packed = await loadFiles(doc);
      const { renderLogPdf } = await import('../lib/logpdf.ts');
      const pdfBytes = await renderLogPdf(doc, packed.pdf);
      const { deliverExport } = await import('../lib/logpack.ts');
      const files = [{ name: doc.pdfName, bytes: pdfBytes, type: 'application/pdf' }];
      if (withZip) {
        const { buildExportZip } = await import('../lib/logpack.ts');
        files.push({
          name: doc.zipName,
          bytes: buildExportZip(doc.pdfName, pdfBytes, packed.zip),
          type: 'application/zip',
        });
      }
      const title = `${doc.mode === 'week' ? 'Weekly log' : 'Daily log'} - ${doc.jobName} - ${doc.rangeLabel}`;
      const outcome = await deliverExport(files, title);
      setMessage(outcomeText(outcome));
    } catch {
      setMessage('The export did not finish. Nothing was sent.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card stack email-panel" aria-label="Export the log">
      <div>
        <h2>Export the log</h2>
        <p className="fine">
          Makes a PDF on this phone. Send opens the share sheet so you can pick Mail, WhatsApp or another app. You send it yourself.
        </p>
      </div>
      <Segmented
        label="Export"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'day', label: 'One day' },
          { value: 'week', label: 'Week' },
        ]}
      />
      {mode === 'day' ? (
        <div className="field">
          <label htmlFor="export-day">Day</label>
          <input id="export-day" type="date" value={day} onChange={(event) => event.target.value && setDay(event.target.value)} />
          <p className="fine">{formatLogDate(day)}</p>
        </div>
      ) : (
        <div className="field">
          <label htmlFor="export-week">Week</label>
          <input
            id="export-week"
            type="date"
            value={weekStart}
            onChange={(event) => {
              if (!event.target.value) return;
              const picked = weekStartIso(event.target.value);
              setWeekStart(picked > thisWeek ? thisWeek : picked);
            }}
          />
          <div className="row">
            <button type="button" className="btn small" disabled={busy} onClick={() => setWeekStart(addDaysIso(weekStart, -7))}>
              Previous week
            </button>
            <button type="button" className="btn small" disabled={busy || weekStart >= thisWeek} onClick={() => setWeekStart(addDaysIso(weekStart, 7))}>
              Next week
            </button>
          </div>
          <p className="fine">
            {formatLogDate(weekStart)} – {formatLogDate(weekEndIso(weekStart))}. Monday to Sunday.
          </p>
        </div>
      )}
      <label className="check">
        <input type="checkbox" checked={withZip} onChange={(event) => setWithZip(event.target.checked)} />
        <span>Also include a zip of the original photos and documents, in a folder for each day.</span>
      </label>
      <button type="button" className="btn primary" disabled={busy} onClick={() => void send()}>
        {busy ? 'Preparing the PDF…' : 'Send'}
      </button>
      {message ? <p className="callout">{message}</p> : null}
    </section>
  );
}

function outcomeText(outcome: ShareOutcome): string {
  if (outcome === 'shared') return 'Share sheet opened. Choose who gets it, then send it yourself.';
  if (outcome === 'cancelled') return 'Closed before it was shared. Nothing was sent.';
  return 'Saved on this phone. This browser cannot share files, so nothing was sent.';
}

async function loadFiles(doc: LogExportDoc): Promise<{ pdf: PdfAsset[]; zip: ZipEntry[] }> {
  const ids = [...new Set(doc.days.flatMap((day) => day.shots.map((shot) => shot.id)))];
  const raw = new Map<string, { bytes: Uint8Array; type: string }>();
  for (const id of ids) {
    const blob = await getPhoto(id);
    if (!blob) continue;
    raw.set(id, { bytes: new Uint8Array(await blob.arrayBuffer()), type: blob.type || '' });
  }
  const types: Record<string, string> = {};
  for (const [id, file] of raw) types[id] = file.type;
  const named = nameExportFiles(doc, types);
  const pdf: PdfAsset[] = [];
  const zip: ZipEntry[] = [];
  for (const file of named) {
    const source = raw.get(file.id);
    if (!source) continue;
    zip.push({ zipPath: file.zipPath, bytes: source.bytes });
    const kind = sniffKind(source.type, source.bytes);
    let bytes = source.bytes;
    let type = source.type || 'application/octet-stream';
    if (kind !== 'pdf') {
      const shrunk = await compressForPdf(new Blob([bytes.slice()], { type }));
      if (shrunk) {
        bytes = new Uint8Array(await shrunk.arrayBuffer());
        type = 'image/jpeg';
      }
    }
    pdf.push({ id: file.id, date: file.date, slot: file.slot, fileName: file.fileName, bytes, type });
  }
  return { pdf, zip };
}
