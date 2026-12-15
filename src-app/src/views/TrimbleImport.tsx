import { useEffect, useState } from 'react';
import { ModalFrame } from '../components/ui.tsx';
import { buildDataset, dropImport, loadLocalImports, publishImport, pullSharedImports, type SiteDataset } from '../lib/import-store.ts';
import { useAppState } from '../state-context.tsx';
import { useCurrentProject } from '../use-project.ts';

const ACCEPT = '.csv,.txt,.dxf,.xml,.jxl,.cal';

type Picked = { name: string; text: string };

export function TrimbleImport({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useAppState();
  const { project } = useCurrentProject();
  const [files, setFiles] = useState<Picked[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<SiteDataset[]>(() => loadLocalImports());

  useEffect(() => {
    if (!open || !user) return;
    let cancelled = false;
    void pullSharedImports(user.uid).then((rows) => {
      if (!cancelled) setSaved(rows.filter((row) => row.projectId === project.id || !row.projectId));
    });
    return () => {
      cancelled = true;
    };
  }, [open, user, project.id]);

  if (!open) return null;

  async function takeList(list: FileList | File[]) {
    const picked: Picked[] = [];
    const skipped: string[] = [];
    for (const file of Array.from(list)) {
      if (!wanted(file.name)) continue;
      if (file.size > 8_000_000) {
        skipped.push(file.name);
        continue;
      }
      picked.push({ name: file.name, text: await file.text() });
    }
    setFiles(picked);
    setNote(skipped.length ? `Skipped ${skipped.length} file${skipped.length === 1 ? '' : 's'} over 8 MB.` : '');
  }

  async function pickFolder() {
    const picker = (window as Window & { showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker;
    if (!picker) {
      document.getElementById('trimble-folder')?.click();
      return;
    }
    try {
      const handle = await picker();
      const found = await walk(handle);
      await takeList(found);
    } catch {
      setNote('Folder selection was cancelled.');
    }
  }

  const preview = files.length ? buildDataset('preview', project.id, files) : null;

  async function save() {
    if (!preview) return;
    setBusy(true);
    const dataset = { ...preview, name: folderName(files) || 'Trimble import', id: `imp-${Date.now().toString(36)}` };
    const where = await publishImport(user?.uid ?? null, dataset);
    setSaved(loadLocalImports().filter((row) => row.projectId === project.id));
    setFiles([]);
    setNote(where === 'account' ? 'Saved to the account. Other devices signed in here can load it.' : 'Saved on this device. Sign in to share it with the account.');
    setBusy(false);
  }

  return (
    <ModalFrame className="sheet fill-sheet" label="Import" labelledBy="import-title" onClose={onClose}>
        <div className="modal-head row spread">
          <div>
            <p className="kicker">Siteworks / SCS900</p>
            <h2 id="import-title">Import Trimble folder</h2>
          </div>
          <button type="button" className="btn small" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="modal-body">
        <p className="fine">Choose a project folder on this Samsung tablet or on a desktop. CSV, DXF, LandXML, JXL and CAL are read on the device. Nothing is uploaded until you save.</p>
        <div className="row">
          <button type="button" className="btn primary" onClick={() => void pickFolder()}>
            Choose folder
          </button>
          <label className="btn">
            Choose files
            <input
              className="sr"
              type="file"
              accept={ACCEPT}
              multiple
              onChange={(event) => {
                const list = event.target.files;
                if (list) void takeList(list);
              }}
            />
          </label>
          <input
            id="trimble-folder"
            className="sr"
            type="file"
            accept={ACCEPT}
            multiple
            {...{ webkitdirectory: '', directory: '' }}
            onChange={(event) => {
              const list = event.target.files;
              if (list) void takeList(list);
            }}
          />
        </div>
        {preview ? (
          <div className="card stack">
            <h3>Preview</h3>
            <ul className="stat-list">
              <li>{preview.summary.points} points</li>
              <li>{preview.summary.lines} lines</li>
              <li>{preview.summary.pipes} pipes</li>
              <li>{preview.summary.surfaces} surfaces</li>
              <li>{preview.summary.texts} text</li>
            </ul>
            {preview.files.map((file) => (
              <p key={file.name} className="fine">
                <strong>{file.name}</strong> · {file.note}
              </p>
            ))}
            <button type="button" className="btn primary" disabled={busy} onClick={() => void save()}>
              {busy ? 'Saving…' : 'Save to the site map'}
            </button>
          </div>
        ) : null}
        {note ? <p className="callout">{note}</p> : null}
        {saved.length > 0 ? (
          <div className="stack">
            <h3>On this project</h3>
            {saved.map((item) => (
              <div key={item.id} className="copy-row">
                <div>
                  <strong>{item.name}</strong>
                  <span className="fine">
                    {item.summary.points} points · {item.summary.lines} lines · {item.summary.pipes} pipes
                  </span>
                </div>
                <button
                  type="button"
                  className="btn small"
                  onClick={() => {
                    void dropImport(user?.uid ?? null, item.id).then(() => setSaved(loadLocalImports().filter((row) => row.projectId === project.id)));
                  }}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        ) : null}
        </div>
    </ModalFrame>
  );
}

function wanted(name: string): boolean {
  return /\.(csv|txt|dxf|xml|jxl|cal)$/i.test(name);
}

function folderName(files: Picked[]): string {
  const path = files[0]?.name ?? '';
  const parts = path.split('/');
  return parts.length > 1 ? parts[0] : 'Trimble import';
}

async function walk(dir: FileSystemDirectoryHandle, prefix = ''): Promise<File[]> {
  const found: File[] = [];
  for await (const [name, handle] of dir.entries()) {
    if (handle.kind === 'file') {
      const file = await handle.getFile();
      const named = new File([file], `${prefix}${name}`, { type: file.type });
      found.push(named);
    } else {
      found.push(...(await walk(handle, `${prefix}${name}/`)));
    }
  }
  return found;
}
