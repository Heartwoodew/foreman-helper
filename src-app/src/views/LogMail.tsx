import { useState } from 'react';
import { addDaysIso, brisbaneIso, formatLogDate, weekEndIso, weekStartIso } from '../lib/dates.ts';
import { downloadText } from '../lib/download.ts';
import {
  composeComplete,
  composeDaily,
  composeWeekly,
  emailOrBlank,
  isIosClient,
  mailtoHref,
  outgoingPlan,
  type ComposedMail,
  type MailFile,
  type Outgoing,
} from '../lib/logmail.ts';
import { useAppState } from '../state-context.tsx';
import { useCurrentProject } from '../use-project.ts';

export function LogEmailPanel() {
  const { state } = useAppState();
  const { project } = useCurrentProject();
  const today = brisbaneIso();
  const [weekStart, setWeekStart] = useState(() => weekStartIso(today));
  const [complete, setComplete] = useState(false);
  const [draft, setDraft] = useState<ComposedMail | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const thisWeek = weekStartIso(today);
  const to = emailOrBlank(project.reportTo);

  async function send(composed: ComposedMail) {
    setDraft(composed);
    setMessage('');
    setBusy(true);
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    try {
      const note = await deliver(composed);
      const addressNote =
        project.reportTo.trim() && !composed.to ? ' The saved address is not a full email, so To was left blank.' : '';
      setMessage(`${note}${addressNote}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card stack email-panel" aria-label="Email the log">
      <div>
        <h2>Email the log</h2>
        <p className="fine">Opens a draft for you to check and send yourself.</p>
        {to ? <p className="fine">To: {to}</p> : <p className="fine">To is left blank. Add one on the project, or type it in the mail app.</p>}
      </div>
      <button type="button" className="btn primary" disabled={busy} onClick={() => void send(composeDaily(state.logs, project, today, state.photoMeta))}>
        Send log email
      </button>
      <div className="field">
        <label htmlFor="log-week">Week</label>
        <input
          id="log-week"
          type="date"
          value={weekStart}
          disabled={complete}
          onChange={(event) => {
            if (!event.target.value) return;
            const picked = weekStartIso(event.target.value);
            setWeekStart(picked > thisWeek ? thisWeek : picked);
          }}
        />
        <div className="row">
          <button type="button" className="btn small" disabled={complete} onClick={() => setWeekStart(addDaysIso(weekStart, -7))}>
            Previous week
          </button>
          <button
            type="button"
            className="btn small"
            disabled={complete || weekStart >= thisWeek}
            onClick={() => setWeekStart(addDaysIso(weekStart, 7))}
          >
            Next week
          </button>
        </div>
        <p className="fine">
          {formatLogDate(weekStart)} – {formatLogDate(weekEndIso(weekStart))}. Monday to Sunday.
        </p>
      </div>
      <label className="check">
        <input type="checkbox" checked={complete} onChange={(event) => setComplete(event.target.checked)} />
        <span>Complete job log. Every log on this project, from the first entry to today.</span>
      </label>
      <button
        type="button"
        className="btn"
        disabled={busy}
        onClick={() => void send(complete ? composeComplete(state.logs, project, today, state.photoMeta) : composeWeekly(state.logs, project, weekStart, state.photoMeta))}
      >
        {complete ? 'Email complete job log' : 'Weekly email'}
      </button>
      {draft ? (
        <div className="stack">
          <p className="kicker">Draft</p>
          <p>
            <strong>{draft.subject}</strong>
          </p>
          {draft.to ? <p className="fine">To: {draft.to}</p> : null}
          <pre className="email-draft">{draft.preview}</pre>
          {draft.attachCsv && draft.files.length > 0 ? (
            <p className="fine">CSV for the mail attachment: {draft.files.map((file) => file.name).join(', ')}</p>
          ) : null}
        </div>
      ) : null}
      {message ? <p className="callout">{message}</p> : null}
    </section>
  );
}

async function deliver(composed: ComposedMail): Promise<string> {
  const ios = isIosClient({
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints,
  });
  const shareText = typeof navigator.share === 'function';
  let shareFiles = false;
  if (shareText && composed.files.length > 0 && typeof navigator.canShare === 'function') {
    try {
      shareFiles = navigator.canShare({ files: composed.files.map(asFile) });
    } catch {
      shareFiles = false;
    }
  }
  const base = {
    to: composed.to,
    subject: composed.subject,
    preview: composed.preview,
    files: composed.files,
    attachCsv: composed.attachCsv,
    ios,
    textName: composed.textName,
  };
  let plan = outgoingPlan({ ...base, shareText, shareFiles });
  if (plan.action === 'share') {
    const shared = await shareDraft(plan);
    if (shared === 'shared') return 'Share sheet opened. Choose Mail, check the draft, and send it yourself.';
    if (shared === 'cancelled') return 'Closed before a draft was opened. The text stays on this screen.';
    plan = outgoingPlan({ ...base, shareText: false, shareFiles: false });
  }
  if (plan.action === 'share') {
    downloadFiles(plan.download.length > 0 ? plan.download : plan.files);
    openMailto(mailtoHref(composed.to, composed.subject, plan.text));
    return 'A short draft is open. The full log is on this screen. Copy it into the mail, then send it yourself.';
  }
  if (plan.action === 'copy-mailto') {
    const copied = await copyText(plan.copyText);
    downloadFiles(plan.download);
    openMailto(plan.url);
    return copied
      ? 'The full log is copied. A short draft is open. Paste it in, then send it yourself.'
      : 'A short draft is open. The full log is on this screen. Copy it into the mail, then send it yourself.';
  }
  downloadFiles(plan.download);
  openMailto(plan.url);
  if (plan.download.length > 0) return 'Draft opened in your mail app. The CSV is saved on this phone. Attach it, then send it yourself.';
  return 'Draft opened in your mail app. You send it yourself.';
}

function asFile(file: MailFile): File {
  return new File([file.text], file.name, { type: file.type });
}

async function shareDraft(plan: Extract<Outgoing, { action: 'share' }>): Promise<'shared' | 'cancelled' | 'failed'> {
  if (typeof navigator.share !== 'function') return 'failed';
  const data: ShareData = { title: plan.title, text: plan.text };
  if (plan.files.length > 0) data.files = plan.files.map(asFile);
  try {
    await navigator.share(data);
    return 'shared';
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    return 'failed';
  }
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function downloadFiles(files: MailFile[]): void {
  for (const file of files) downloadText(file.name, file.text, file.type);
}

function openMailto(url: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
}
