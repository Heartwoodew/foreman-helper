import { useState } from 'react';
import { AuDate } from '../components/ui.tsx';
import { PhotoView } from './Logs.tsx';
import { brisbaneIso } from '../lib/dates.ts';
import { downloadText } from '../lib/download.ts';
import { shrinkImage } from '../lib/photos.ts';
import { deletePhoto, savePhoto } from '../lib/storage.ts';
import { hoursWithJobShifts } from '../lib/crew.ts';
import {
  JOB_STATUSES,
  TRADES,
  contractorAlerts,
  contractorsCsv,
  emptyContractor,
  emptyJob,
  expiryAlertCount,
  filterContractors,
  filterJobs,
  jobsCsv,
  type Contractor,
  type Job,
  type JobStatus,
} from '../lib/contractors.ts';
import { useAppState } from '../state-context.tsx';

function dial(mobile: string): string {
  return mobile.replace(/[^\d+]/g, '');
}

export function Contractors({ mode, id }: { mode: 'people' | 'jobs' | 'person' | 'job'; id: string | null }) {
  const { state } = useAppState();
  const today = brisbaneIso();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<JobStatus | 'all'>('all');
  if (mode === 'person') return <ContractorForm id={id} />;
  if (mode === 'job') return <JobForm id={id} />;
  const people = mode !== 'jobs';
  const shownPeople = filterContractors(state.contractors, query);
  const shownJobs = filterJobs(state.jobs, state.contractors, query, status);
  const alerts = expiryAlertCount(state.contractors, today);

  return (
    <div className="stack">
      <div>
        <p className="kicker">Subcontractors</p>
        <h1>{people ? 'Contractors' : 'Jobs'}</h1>
        <p>
          {alerts > 0
            ? `${alerts} ${alerts === 1 ? 'contractor has' : 'contractors have'} a licence or insurance that is expired or due within 30 days.`
            : 'Companies, licences, insurance and the jobs they are on.'}
        </p>
      </div>
      <div className="seg" role="tablist" aria-label="Directory view">
        <a className="btn" href="#/contractors" aria-current={people ? 'page' : undefined}>
          By contractor
        </a>
        <a className="btn" href="#/contractors/jobs" aria-current={people ? undefined : 'page'}>
          By job
        </a>
      </div>
      <div className="field">
        <label htmlFor="contractor-search">Search</label>
        <input
          id="contractor-search"
          value={query}
          placeholder={people ? 'Company, trade, mobile' : 'Job, address, contractor'}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {people ? null : (
        <div className="field">
          <label htmlFor="job-status">Status</label>
          <select id="job-status" value={status} onChange={(event) => setStatus(event.target.value as JobStatus | 'all')}>
            <option value="all">All statuses</option>
            {JOB_STATUSES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="row">
        <a className="btn primary" href="#/contractors/new">
          Add contractor
        </a>
        <a className="btn" href="#/contractors/job/new">
          Add job
        </a>
        <a className="btn" href="#/crew">
          Crew
        </a>
      </div>
      <div className="row">
        <button
          type="button"
          className="btn small"
          onClick={() => downloadText('contractors.csv', contractorsCsv(state.contractors), 'text/csv')}
        >
          Export contractors
        </button>
        <button type="button" className="btn small" onClick={() => downloadText('jobs.csv', jobsCsv(state.jobs, state.contractors), 'text/csv')}>
          Export jobs
        </button>
      </div>
      {people ? (
        shownPeople.length === 0 ? (
          <p>No contractors yet.</p>
        ) : (
          shownPeople.map((contractor) => {
            const flags = contractorAlerts(contractor, today);
            return (
              <a key={contractor.id} className="list-link" href={`#/contractors/${contractor.id}`}>
                <strong>{contractor.company || 'Unnamed company'}</strong>
                <span className="fine">
                  {contractor.trade}
                  {contractor.contactName ? ` · ${contractor.contactName}` : ''}
                  {contractor.mobile ? ` · ${contractor.mobile}` : ''}
                </span>
                {flags.length > 0 ? (
                  <span className={flags.some((flag) => flag.status === 'expired') ? 'pill bad' : 'pill due'}>
                    {flags.map((flag) => `${flag.field} ${flag.status === 'expired' ? 'expired' : 'due'}`).join(' · ')}
                  </span>
                ) : null}
              </a>
            );
          })
        )
      ) : shownJobs.length === 0 ? (
        <p>No jobs match.</p>
      ) : (
        shownJobs.map((job) => (
          <a key={job.id} className="list-link" href={`#/contractors/job/${job.id}`}>
            <strong>{job.name || 'Untitled job'}</strong>
            <span className="fine">
              {job.status}
              {job.address ? ` · ${job.address}` : ''}
              {` · ${job.hours} h · $${job.cost.toLocaleString('en-AU')}`}
              {job.contractorIds.length ? ` · ${job.contractorIds.length} contractor${job.contractorIds.length === 1 ? '' : 's'}` : ''}
            </span>
          </a>
        ))
      )}
    </div>
  );
}

function ContractorForm({ id }: { id: string | null }) {
  const { state, update } = useAppState();
  const existing = id && id !== 'new' ? state.contractors.find((item) => item.id === id) : undefined;
  const [draft, setDraft] = useState<Contractor>(existing ?? { ...emptyContractor(), id: crypto.randomUUID() });
  const [note, setNote] = useState('');
  const today = brisbaneIso();
  const jobs = state.jobs.filter((job) => job.contractorIds.includes(draft.id));

  function save() {
    update((prev) => {
      const others = prev.contractors.filter((item) => item.id !== draft.id);
      return { ...prev, contractors: [...others, draft].sort((a, b) => a.company.localeCompare(b.company)) };
    });
    window.location.hash = '#/contractors';
  }

  function remove() {
    if (!window.confirm('Delete this contractor from this phone? Jobs stay, without this company.')) return;
    for (const photoId of draft.photoIds) void deletePhoto(photoId);
    update((prev) => ({
      ...prev,
      contractors: prev.contractors.filter((item) => item.id !== draft.id),
      jobs: prev.jobs.map((job) => ({ ...job, contractorIds: job.contractorIds.filter((item) => item !== draft.id) })),
    }));
    window.location.hash = '#/contractors';
  }

  async function addPhotos(list: FileList | null) {
    if (!list) return;
    const ids: string[] = [];
    let message = '';
    for (const file of list) {
      const blob = await shrinkImage(file);
      const photoId = crypto.randomUUID();
      const saved = await savePhoto(photoId, blob);
      if (saved) message = saved;
      ids.push(photoId);
    }
    setDraft((prev) => ({ ...prev, photoIds: [...prev.photoIds, ...ids] }));
    if (message) setNote(message);
  }

  const phone = dial(draft.mobile);

  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <a className="back" href="#/contractors">
        Contractors
      </a>
      <h1>{existing ? draft.company || 'Contractor' : 'New contractor'}</h1>
      {contractorAlerts(draft, today).length > 0 ? (
        <p className="callout warn">Licence or insurance is expired or due within 30 days.</p>
      ) : null}
      <Text label="Company" value={draft.company} onChange={(company) => setDraft({ ...draft, company })} />
      <Text label="Contact name" value={draft.contactName} onChange={(contactName) => setDraft({ ...draft, contactName })} />
      <Text label="Mobile" value={draft.mobile} onChange={(mobile) => setDraft({ ...draft, mobile })} inputMode="tel" />
      {phone ? (
        <div className="row">
          <a className="btn" href={`tel:${phone}`}>
            Call
          </a>
          <a className="btn" href={`sms:${phone}`}>
            Text
          </a>
        </div>
      ) : null}
      <Text label="Email" value={draft.email} onChange={(email) => setDraft({ ...draft, email })} inputMode="email" />
      <div className="field">
        <label htmlFor="trade">Trade</label>
        <select id="trade" value={TRADES.includes(draft.trade as (typeof TRADES)[number]) ? draft.trade : 'Other'} onChange={(event) => setDraft({ ...draft, trade: event.target.value })}>
          {TRADES.map((trade) => (
            <option key={trade} value={trade}>
              {trade}
            </option>
          ))}
        </select>
      </div>
      {!TRADES.includes(draft.trade as (typeof TRADES)[number]) || draft.trade === 'Other' ? (
        <Text label="Trade name" value={draft.trade === 'Other' ? '' : draft.trade} onChange={(trade) => setDraft({ ...draft, trade })} />
      ) : null}
      <Text label="ABN" value={draft.abn} onChange={(abn) => setDraft({ ...draft, abn })} />
      <Text label="QBCC licence" value={draft.qbccLicence} onChange={(qbccLicence) => setDraft({ ...draft, qbccLicence })} />
      <Text label="QBCC expiry" value={draft.qbccExpiry} onChange={(qbccExpiry) => setDraft({ ...draft, qbccExpiry })} type="date" />
      <Text label="Public liability expiry" value={draft.liabilityExpiry} onChange={(liabilityExpiry) => setDraft({ ...draft, liabilityExpiry })} type="date" />
      <Text label="WorkCover expiry" value={draft.workcoverExpiry} onChange={(workcoverExpiry) => setDraft({ ...draft, workcoverExpiry })} type="date" />
      <Area label="White card and tickets" value={draft.tickets} onChange={(tickets) => setDraft({ ...draft, tickets })} />
      <Text label="Hourly rate" value={draft.hourlyRate} onChange={(hourlyRate) => setDraft({ ...draft, hourlyRate })} />
      <Text label="Day rate" value={draft.dayRate} onChange={(dayRate) => setDraft({ ...draft, dayRate })} />
      <Text label="Plant rate" value={draft.plantRate} onChange={(plantRate) => setDraft({ ...draft, plantRate })} />
      <Area label="Plant and gear they bring" value={draft.plant} onChange={(plant) => setDraft({ ...draft, plant })} />
      <div className="field">
        <span>Rating</span>
        <div className="seg" role="radiogroup" aria-label="Rating">
          {[1, 2, 3, 4, 5].map((score) => (
            <button key={score} type="button" role="radio" aria-checked={draft.rating === score} onClick={() => setDraft({ ...draft, rating: score })}>
              {score}
            </button>
          ))}
        </div>
      </div>
      <Area label="Notes" value={draft.notes} onChange={(notes) => setDraft({ ...draft, notes })} />
      <div className="field">
        <label htmlFor="contractor-photos">Certificates and photos</label>
        <input id="contractor-photos" type="file" accept="image/*" multiple onChange={(event) => void addPhotos(event.target.files)} />
      </div>
      <div className="thumbs">
        {draft.photoIds.map((photoId) => (
          <PhotoView key={photoId} id={photoId} />
        ))}
      </div>
      {note ? <p className="hint">{note}</p> : null}
      {jobs.length > 0 ? (
        <section>
          <h2>Jobs</h2>
          {jobs.map((job) => (
            <a key={job.id} className="list-link" href={`#/contractors/job/${job.id}`}>
              <strong>{job.name}</strong>
              <span className="fine">{job.status}</span>
            </a>
          ))}
        </section>
      ) : null}
      <button type="submit" className="btn primary block">
        Save contractor
      </button>
      {existing ? (
        <button type="button" className="btn danger block" onClick={remove}>
          Delete contractor
        </button>
      ) : null}
    </form>
  );
}

function JobForm({ id }: { id: string | null }) {
  const { state, update } = useAppState();
  const existing = id && id !== 'new' ? state.jobs.find((item) => item.id === id) : undefined;
  const [draft, setDraft] = useState<Job>(existing ?? { ...emptyJob(), id: crypto.randomUUID() });
  const [progressText, setProgressText] = useState('');
  const [shiftCrewId, setShiftCrewId] = useState('');
  const [shiftDate, setShiftDate] = useState(brisbaneIso());
  const [shiftHours, setShiftHours] = useState('');
  const [note, setNote] = useState('');

  function save() {
    update((prev) => {
      const others = prev.jobs.filter((item) => item.id !== draft.id);
      const previous = prev.jobs.find((item) => item.id === draft.id);
      return {
        ...prev,
        jobs: [...others, draft].sort((a, b) => a.name.localeCompare(b.name)),
        hours: hoursWithJobShifts(prev.hours, draft, prev.crew, previous),
      };
    });
    window.location.hash = '#/contractors/jobs';
  }

  function remove() {
    if (!window.confirm('Delete this job and its photos from this phone?')) return;
    for (const photoId of draft.photoIds) void deletePhoto(photoId);
    update((prev) => ({
      ...prev,
      jobs: prev.jobs.filter((item) => item.id !== draft.id),
      hours: hoursWithJobShifts(prev.hours, { ...draft, shifts: [] }, prev.crew, draft),
    }));
    window.location.hash = '#/contractors/jobs';
  }

  function toggleContractor(contractorId: string) {
    setDraft((prev) => ({
      ...prev,
      contractorIds: prev.contractorIds.includes(contractorId)
        ? prev.contractorIds.filter((item) => item !== contractorId)
        : [...prev.contractorIds, contractorId],
    }));
  }

  function addProgress() {
    const text = progressText.trim();
    if (!text) return;
    setDraft((prev) => ({
      ...prev,
      progress: [...prev.progress, { id: crypto.randomUUID(), date: brisbaneIso(), text, photoIds: [] }],
    }));
    setProgressText('');
  }

  async function addPhotos(list: FileList | null) {
    if (!list) return;
    const ids: string[] = [];
    let message = '';
    for (const file of list) {
      const blob = await shrinkImage(file);
      const photoId = crypto.randomUUID();
      const saved = await savePhoto(photoId, blob);
      if (saved) message = saved;
      ids.push(photoId);
    }
    setDraft((prev) => ({ ...prev, photoIds: [...prev.photoIds, ...ids] }));
    if (message) setNote(message);
  }

  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <a className="back" href="#/contractors/jobs">
        Jobs
      </a>
      <h1>{existing ? draft.name || 'Job' : 'New job'}</h1>
      <Text label="Job or site" value={draft.name} onChange={(name) => setDraft({ ...draft, name })} />
      <Text label="Address" value={draft.address} onChange={(address) => setDraft({ ...draft, address })} />
      <Area label="Scope" value={draft.scope} onChange={(scope) => setDraft({ ...draft, scope })} />
      <div className="field">
        <label htmlFor="status">Status</label>
        <select id="status" value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as JobStatus })}>
          {JOB_STATUSES.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </div>
      <fieldset>
        <legend>Contractors on this job</legend>
        <div className="stack">
          {state.contractors.length === 0 ? <p>Add a contractor first.</p> : null}
          {state.contractors.map((contractor) => (
            <label key={contractor.id} className="check">
              <input
                type="checkbox"
                checked={draft.contractorIds.includes(contractor.id)}
                onChange={() => toggleContractor(contractor.id)}
              />
              <span>
                {contractor.company || 'Unnamed company'}
                <span className="fine"> {contractor.trade}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Crew on this job</legend>
        <div className="stack">
          {state.crew.length === 0 ? <p>Add crew from the Crew page.</p> : null}
          {state.crew.map((member) => (
            <label key={member.id} className="check">
              <input
                type="checkbox"
                checked={draft.crewIds.includes(member.id)}
                onChange={() =>
                  setDraft((prev) => ({
                    ...prev,
                    crewIds: prev.crewIds.includes(member.id) ? prev.crewIds.filter((item) => item !== member.id) : [...prev.crewIds, member.id],
                  }))
                }
              />
              <span>
                {member.name || 'Unnamed'}
                <span className="fine"> {member.role}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="field">
        <span>Hours on this job</span>
        <select value={shiftCrewId} onChange={(event) => setShiftCrewId(event.target.value)} aria-label="Crew member">
          <option value="">Choose a person</option>
          {state.crew.map((member) => (
            <option key={member.id} value={member.id}>
              {member.name || 'Unnamed'}
            </option>
          ))}
        </select>
        <AuDate label="Shift date" value={shiftDate} onChange={(iso) => iso && setShiftDate(iso)} />
        <input inputMode="decimal" aria-label="Shift hours" placeholder="Hours" value={shiftHours} onChange={(event) => setShiftHours(event.target.value)} />
        <button
          type="button"
          className="btn"
          onClick={() => {
            const hours = Number(shiftHours);
            if (!shiftCrewId || !shiftDate || !Number.isFinite(hours) || hours <= 0 || hours > 24) return;
            setDraft((prev) => ({
              ...prev,
              crewIds: prev.crewIds.includes(shiftCrewId) ? prev.crewIds : [...prev.crewIds, shiftCrewId],
              shifts: [{ id: crypto.randomUUID(), crewId: shiftCrewId, date: shiftDate, hours }, ...prev.shifts],
            }));
            setShiftHours('');
          }}
        >
          Add hours
        </button>
        <p className="fine">Saving the job also adds these hours to Plant and crew hours.</p>
        {draft.shifts.length > 0 ? (
          <ul>
            {draft.shifts.map((shift) => (
              <li key={shift.id}>
                {shift.date} · {state.crew.find((member) => member.id === shift.crewId)?.name || 'Crew'} · {shift.hours} h
                <button
                  type="button"
                  className="btn small"
                  onClick={() => setDraft((prev) => ({ ...prev, shifts: prev.shifts.filter((item) => item.id !== shift.id) }))}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <Text label="Start" value={draft.startDate} onChange={(startDate) => setDraft({ ...draft, startDate })} type="date" />
      <Text label="Due" value={draft.dueDate} onChange={(dueDate) => setDraft({ ...draft, dueDate })} type="date" />
      <Text
        label="Hours"
        value={String(draft.hours || '')}
        onChange={(value) => setDraft({ ...draft, hours: Number(value) || 0 })}
        inputMode="decimal"
      />
      <Text
        label="Cost"
        value={String(draft.cost || '')}
        onChange={(value) => setDraft({ ...draft, cost: Number(value) || 0 })}
        inputMode="decimal"
      />
      <p className="fine">
        Tally: {draft.hours} h · ${draft.cost.toLocaleString('en-AU')}
      </p>
      <Area label="Notes" value={draft.notes} onChange={(notes) => setDraft({ ...draft, notes })} />
      <div className="field">
        <label htmlFor="progress-note">Progress note</label>
        <textarea id="progress-note" value={progressText} onChange={(event) => setProgressText(event.target.value)} />
        <button type="button" className="btn" onClick={addProgress}>
          Add note for today
        </button>
      </div>
      {draft.progress.length > 0 ? (
        <ul>
          {draft.progress.map((item) => (
            <li key={item.id}>
              <strong>{item.date}</strong> {item.text}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="field">
        <label htmlFor="job-photos">Photos</label>
        <input id="job-photos" type="file" accept="image/*" multiple onChange={(event) => void addPhotos(event.target.files)} />
      </div>
      <div className="thumbs">
        {draft.photoIds.map((photoId) => (
          <PhotoView key={photoId} id={photoId} />
        ))}
      </div>
      {note ? <p className="hint">{note}</p> : null}
      <button type="submit" className="btn primary block">
        Save job
      </button>
      {existing ? (
        <button type="button" className="btn danger block" onClick={remove}>
          Delete job
        </button>
      ) : null}
    </form>
  );
}

function Text({
  label,
  value,
  onChange,
  type = 'text',
  inputMode,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: 'text' | 'date';
  inputMode?: 'tel' | 'email' | 'decimal';
}) {
  const id = label.toLowerCase().replace(/[^a-z]+/g, '-');
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {type === 'date' ? (
        <AuDate id={id} label={label} value={value} onChange={onChange} />
      ) : (
        <input id={id} type={type} inputMode={inputMode} value={value} onChange={(event) => onChange(event.target.value)} />
      )}
    </div>
  );
}

function Area({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = label.toLowerCase().replace(/[^a-z]+/g, '-');
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <textarea id={id} value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}
