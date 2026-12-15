import { useState } from 'react';
import { AuDate } from '../components/ui.tsx';
import { PhotoView } from './Logs.tsx';
import { brisbaneIso } from '../lib/dates.ts';
import { downloadText } from '../lib/download.ts';
import { shrinkImage } from '../lib/photos.ts';
import { deletePhoto, savePhoto } from '../lib/storage.ts';
import {
  CREW_ROLES,
  EMPLOYMENT_TYPES,
  TICKET_KINDS,
  crewCsv,
  emptyCrewMember,
  filterCrew,
  shiftHourId,
  ticketAlerts,
  type CrewMember,
  type CrewTicket,
} from '../lib/crew.ts';
import { useAppState } from '../state-context.tsx';

function dial(mobile: string): string {
  return mobile.replace(/[^\d+]/g, '');
}

export function Crew({ id }: { id: string | null }) {
  if (id) return <CrewForm id={id} />;
  return <CrewList />;
}

function CrewList() {
  const { state } = useAppState();
  const today = brisbaneIso();
  const [query, setQuery] = useState('');
  const shown = filterCrew(state.crew, query);
  return (
    <div className="stack">
      <a className="back" href="#/contractors">
        Contractors
      </a>
      <div>
        <p className="kicker">Your people</p>
        <h1>Crew</h1>
        <p>Names, tickets and the hours they book to a job.</p>
      </div>
      <div className="field">
        <label htmlFor="crew-search">Search</label>
        <input id="crew-search" value={query} placeholder="Name, role, ticket" onChange={(event) => setQuery(event.target.value)} />
      </div>
      <div className="row">
        <a className="btn primary" href="#/crew/new">
          Add crew
        </a>
        <button type="button" className="btn" onClick={() => downloadText('crew.csv', crewCsv(state.crew), 'text/csv')}>
          Export CSV
        </button>
      </div>
      {shown.length === 0 ? <p>No crew yet.</p> : null}
      {shown.map((member) => {
        const flags = ticketAlerts(member, today);
        return (
          <a key={member.id} className="list-link" href={`#/crew/${member.id}`}>
            <strong>{member.name || 'Unnamed'}</strong>
            <span className="fine">
              {member.role}
              {member.mobile ? ` · ${member.mobile}` : ''}
            </span>
            {flags.length > 0 ? (
              <span className={flags.some((flag) => flag.status === 'expired') ? 'pill bad' : 'pill due'}>
                {flags.map((flag) => `${flag.kind} ${flag.status === 'expired' ? 'expired' : 'due'}`).join(' · ')}
              </span>
            ) : null}
          </a>
        );
      })}
    </div>
  );
}

function CrewForm({ id }: { id: string }) {
  const { state, update } = useAppState();
  const existing = id !== 'new' ? state.crew.find((item) => item.id === id) : undefined;
  const [draft, setDraft] = useState<CrewMember>(existing ?? { ...emptyCrewMember(), id: crypto.randomUUID() });
  const [ticketKind, setTicketKind] = useState<string>(TICKET_KINDS[0]);
  const [ticketNumber, setTicketNumber] = useState('');
  const [ticketExpiry, setTicketExpiry] = useState('');
  const [note, setNote] = useState('');
  const today = brisbaneIso();
  const jobs = state.jobs.filter((job) => job.crewIds.includes(draft.id) || job.shifts.some((shift) => shift.crewId === draft.id));
  const phone = dial(draft.mobile);
  const emergency = dial(draft.emergencyPhone);

  function save() {
    update((prev) => ({
      ...prev,
      crew: [...prev.crew.filter((item) => item.id !== draft.id), draft].sort((a, b) => a.name.localeCompare(b.name)),
    }));
    window.location.hash = '#/crew';
  }

  function remove() {
    if (!window.confirm('Delete this person from the crew list on this phone?')) return;
    for (const photoId of draft.photoIds) void deletePhoto(photoId);
    update((prev) => {
      const dropped = new Set(
        prev.jobs.flatMap((job) => job.shifts.filter((shift) => shift.crewId === draft.id).map((shift) => shiftHourId(shift.id))),
      );
      return {
        ...prev,
        crew: prev.crew.filter((item) => item.id !== draft.id),
        hours: prev.hours.filter((entry) => !dropped.has(entry.id)),
        jobs: prev.jobs.map((job) => ({
          ...job,
          crewIds: job.crewIds.filter((item) => item !== draft.id),
          shifts: job.shifts.filter((shift) => shift.crewId !== draft.id),
        })),
      };
    });
    window.location.hash = '#/crew';
  }

  function addTicket() {
    const ticket: CrewTicket = { id: crypto.randomUUID(), kind: ticketKind, number: ticketNumber.trim(), expiry: ticketExpiry };
    setDraft((prev) => ({ ...prev, tickets: [...prev.tickets, ticket] }));
    setTicketNumber('');
    setTicketExpiry('');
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

  const roleChoice = (CREW_ROLES as readonly string[]).includes(draft.role) ? draft.role : 'Other';

  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <a className="back" href="#/crew">
        Crew
      </a>
      <h1>{existing ? draft.name || 'Crew' : 'New crew member'}</h1>
      {ticketAlerts(draft, today).length > 0 ? <p className="callout warn">A ticket is expired or due within 30 days.</p> : null}
      <Field label="Name" value={draft.name} onChange={(name) => setDraft({ ...draft, name })} />
      <div className="field">
        <label htmlFor="crew-role">Role</label>
        <select
          id="crew-role"
          value={roleChoice}
          onChange={(event) => setDraft({ ...draft, role: event.target.value })}
        >
          {CREW_ROLES.map((role) => (
            <option key={role} value={role}>
              {role}
            </option>
          ))}
        </select>
      </div>
      {roleChoice === 'Other' ? <Field label="Role name" value={draft.role === 'Other' ? '' : draft.role} onChange={(role) => setDraft({ ...draft, role })} /> : null}
      <Field label="Mobile" value={draft.mobile} onChange={(mobile) => setDraft({ ...draft, mobile })} inputMode="tel" />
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
      <Field label="Email" value={draft.email} onChange={(email) => setDraft({ ...draft, email })} inputMode="email" />
      <Field label="Emergency contact" value={draft.emergencyName} onChange={(emergencyName) => setDraft({ ...draft, emergencyName })} />
      <Field label="Emergency phone" value={draft.emergencyPhone} onChange={(emergencyPhone) => setDraft({ ...draft, emergencyPhone })} inputMode="tel" />
      {emergency ? (
        <a className="btn" href={`tel:${emergency}`}>
          Call emergency contact
        </a>
      ) : null}
      <Field label="Start date" value={draft.startDate} onChange={(startDate) => setDraft({ ...draft, startDate })} type="date" />
      <div className="field">
        <label htmlFor="employment">Employment</label>
        <select id="employment" value={draft.employment} onChange={(event) => setDraft({ ...draft, employment: event.target.value })}>
          {EMPLOYMENT_TYPES.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </div>
      <Field label="Pay rate" value={draft.payRate} onChange={(payRate) => setDraft({ ...draft, payRate })} />
      <div className="field">
        <span>Tickets and licences</span>
        <select aria-label="Ticket" value={ticketKind} onChange={(event) => setTicketKind(event.target.value)}>
          {TICKET_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {kind}
            </option>
          ))}
        </select>
        <input aria-label="Ticket number" placeholder="Number" value={ticketNumber} onChange={(event) => setTicketNumber(event.target.value)} />
        <AuDate label="Ticket expiry" value={ticketExpiry} onChange={(iso) => setTicketExpiry(iso)} />
        <button type="button" className="btn" onClick={addTicket}>
          Add ticket
        </button>
        {draft.tickets.length > 0 ? (
          <ul>
            {draft.tickets.map((ticket) => {
              const flags = ticketAlerts({ ...draft, tickets: [ticket] }, today);
              return (
                <li key={ticket.id}>
                  {ticket.kind}
                  {ticket.number ? ` ${ticket.number}` : ''}
                  {ticket.expiry ? ` · ${ticket.expiry}` : ''}
                  {flags[0] ? <span className={flags[0].status === 'expired' ? 'pill bad' : 'pill due'}> {flags[0].status === 'expired' ? 'Expired' : 'Due'}</span> : null}
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => setDraft((prev) => ({ ...prev, tickets: prev.tickets.filter((item) => item.id !== ticket.id) }))}
                  >
                    Remove
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
      <div className="field">
        <label htmlFor="medical">Medical and notes</label>
        <textarea id="medical" value={draft.medical} onChange={(event) => setDraft({ ...draft, medical: event.target.value })} />
      </div>
      <div className="field">
        <label htmlFor="crew-photo">Photo</label>
        <input id="crew-photo" type="file" accept="image/*" onChange={(event) => void addPhotos(event.target.files)} />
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
              <strong>{job.name || 'Untitled job'}</strong>
              <span className="fine">
                {job.shifts.filter((shift) => shift.crewId === draft.id).reduce((total, shift) => total + shift.hours, 0)} h booked
              </span>
            </a>
          ))}
        </section>
      ) : null}
      <button type="submit" className="btn primary block">
        Save crew member
      </button>
      {existing ? (
        <button type="button" className="btn danger block" onClick={remove}>
          Delete from crew
        </button>
      ) : null}
    </form>
  );
}

function Field({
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
  inputMode?: 'tel' | 'email';
}) {
  const fieldId = `crew-${label.toLowerCase().replace(/[^a-z]+/g, '-')}`;
  return (
    <div className="field">
      <label htmlFor={fieldId}>{label}</label>
      {type === 'date' ? (
        <AuDate id={fieldId} label={label} value={value} onChange={onChange} />
      ) : (
        <input id={fieldId} type={type} inputMode={inputMode} value={value} onChange={(event) => onChange(event.target.value)} />
      )}
    </div>
  );
}
